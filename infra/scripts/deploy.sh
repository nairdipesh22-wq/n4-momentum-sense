#!/usr/bin/env bash
# Deploy the whole dev stack:
#   1. AgentCore recommendation agent image (linux/arm64)
#   2. FastAPI image for ECS Fargate (linux/arm64)
#   3. Dataset workbooks/posters to the private S3 prefix the API reads at startup
#   4. terraform apply (AgentCore, DynamoDB, S3, ECS, load balancer, CloudFront)
#   5. React frontend to S3 + CloudFront invalidation
#
#   infra/scripts/deploy.sh [env]                       # env defaults to dev
#   AUTO_APPROVE=1 infra/scripts/deploy.sh dev           # no confirmation prompt (CI)
#   AGENT_IMAGE_TAG=<tag> infra/scripts/deploy.sh dev    # keep the running agent image, skip its build
#   DATASET_DIR=/path/to/dataset infra/scripts/deploy.sh # default: $NXT24_DATASET_DIR or ~/Downloads/OneDrive_1_12-10-2026
#
# Uses the AWS credentials and region already configured in your shell.
# Extra Terraform variables go in infra/terraform/envs/<env>/terraform.tfvars.
set -euo pipefail

ENV_NAME="${1:-dev}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TF_DIR="$ROOT/infra/terraform/envs/$ENV_NAME"
[[ -d "$TF_DIR" ]] || { echo "No Terraform environment at $TF_DIR" >&2; exit 1; }
DATASET_DIR="${DATASET_DIR:-${NXT24_DATASET_DIR:-$HOME/Downloads/OneDrive_1_12-10-2026}}"

# Tags are immutable, so an uncommitted tree gets a unique suffix.
TAG="$(git -C "$ROOT" rev-parse --short=12 HEAD)"
if [[ -n "$(git -C "$ROOT" status --porcelain -- recommendation web requirements.txt infra/docker)" ]]; then
  TAG="$TAG-dirty-$(date +%Y%m%d%H%M%S)"
fi
AGENT_TAG="${AGENT_IMAGE_TAG:-$TAG}"
TF_VARS=(-var "image_tag=$AGENT_TAG" -var "api_image_tag=$TAG")

tf() { terraform -chdir="$TF_DIR" "$@"; }

echo "==> terraform init ($ENV_NAME)"
if [[ -f "$TF_DIR/backend.hcl" ]]; then
  tf init -input=false -backend-config=backend.hcl
else
  tf init -input=false
fi

echo "==> Ensure ECR repositories and the data bucket exist"
tf apply -input=false -auto-approve "${TF_VARS[@]}" \
  -target=aws_ecr_repository.agent -target=aws_ecr_lifecycle_policy.agent \
  -target=aws_ecr_repository.api -target=aws_ecr_lifecycle_policy.api \
  -target=aws_s3_bucket.runs

AGENT_REPO="$(tf output -raw ecr_repository_url)"
API_REPO="$(tf output -raw api_ecr_repository_url)"
REGISTRY="${AGENT_REPO%%/*}"
REGION="$(echo "$REGISTRY" | cut -d. -f4)"
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$REGISTRY"

if [[ -z "${AGENT_IMAGE_TAG:-}" ]]; then
  echo "==> Build and push $AGENT_REPO:$TAG (linux/arm64)"
  docker buildx build --platform linux/arm64 \
    -f "$ROOT/infra/docker/Dockerfile" -t "$AGENT_REPO:$TAG" --push "$ROOT"
else
  echo "==> Keeping agent image $AGENT_REPO:$AGENT_IMAGE_TAG"
fi

echo "==> Build and push $API_REPO:$TAG (linux/arm64)"
docker buildx build --platform linux/arm64 \
  -f "$ROOT/infra/docker/Dockerfile.api" -t "$API_REPO:$TAG" --push "$ROOT"

RUNS_BUCKET="$(tf output -raw runs_bucket_name)"
if [[ -d "$DATASET_DIR" ]]; then
  echo "==> Upload dataset $DATASET_DIR -> s3://$RUNS_BUCKET/dataset/"
  aws s3 sync "$DATASET_DIR" "s3://$RUNS_BUCKET/dataset/" --delete --exclude "*.DS_Store" --exclude "~\$*"
else
  echo "!! Dataset folder $DATASET_DIR not found; replay will return 503 until it is uploaded" >&2
fi

echo "==> Apply the stack"
APPROVE=()
[[ "${AUTO_APPROVE:-0}" == "1" ]] && APPROVE=(-auto-approve)
tf apply -input=false "${APPROVE[@]}" "${TF_VARS[@]}"

"$ROOT/infra/scripts/deploy-frontend.sh" "$ENV_NAME"

echo "==> Wait for the API service to be stable"
aws ecs wait services-stable --region "$REGION" \
  --cluster "$(tf output -raw ecs_cluster_name)" --services "$(tf output -raw ecs_service_name)"

echo
echo "Runtime ARN: $(tf output -raw agent_runtime_arn)"
echo "Site:        $(tf output -raw site_url)"
echo "Login:       $(tf output -raw site_username) / run: terraform -chdir=$TF_DIR output -raw site_password"
