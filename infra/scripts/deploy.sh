#!/usr/bin/env bash
# Build the ARM64 image, push it to ECR and roll the AgentCore runtime forward.
#
#   infra/scripts/deploy.sh [env]        # env defaults to dev
#   AUTO_APPROVE=1 infra/scripts/deploy.sh dev   # skip the final confirmation (CI)
#
# Uses the AWS credentials and region already configured in your shell.
# Extra Terraform variables go in infra/terraform/envs/<env>/terraform.tfvars.
set -euo pipefail

ENV_NAME="${1:-dev}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TF_DIR="$ROOT/infra/terraform/envs/$ENV_NAME"
[[ -d "$TF_DIR" ]] || { echo "No Terraform environment at $TF_DIR" >&2; exit 1; }

# Tags are immutable, so an uncommitted tree gets a unique suffix.
TAG="$(git -C "$ROOT" rev-parse --short=12 HEAD)"
if [[ -n "$(git -C "$ROOT" status --porcelain -- recommendation infra/docker)" ]]; then
  TAG="$TAG-dirty-$(date +%Y%m%d%H%M%S)"
fi

tf() { terraform -chdir="$TF_DIR" "$@"; }

echo "==> terraform init ($ENV_NAME)"
if [[ -f "$TF_DIR/backend.hcl" ]]; then
  tf init -input=false -backend-config=backend.hcl
else
  tf init -input=false
fi

echo "==> Ensure the ECR repository exists"
tf apply -input=false -auto-approve -var "image_tag=$TAG" \
  -target=aws_ecr_repository.agent -target=aws_ecr_lifecycle_policy.agent

REPO_URL="$(tf output -raw ecr_repository_url)"
REGISTRY="${REPO_URL%%/*}"
REGION="$(echo "$REGISTRY" | cut -d. -f4)"

echo "==> Build and push $REPO_URL:$TAG (linux/arm64)"
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$REGISTRY"
docker buildx build --platform linux/arm64 \
  -f "$ROOT/infra/docker/Dockerfile" -t "$REPO_URL:$TAG" --push "$ROOT"

echo "==> Apply the AgentCore runtime"
APPROVE=()
[[ "${AUTO_APPROVE:-0}" == "1" ]] && APPROVE=(-auto-approve)
tf apply -input=false "${APPROVE[@]}" -var "image_tag=$TAG"

echo
echo "Runtime ARN: $(tf output -raw agent_runtime_arn)"
echo "Qualifier:   $(tf output -raw endpoint_name)"
echo "Try it:      infra/scripts/invoke.sh $ENV_NAME examples/ccd-weekend.json"
