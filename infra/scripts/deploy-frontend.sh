#!/usr/bin/env bash
# Build the React app, upload it to the site bucket and refresh CloudFront.
# Needs the stack applied first (infra/scripts/deploy.sh).
#
#   infra/scripts/deploy-frontend.sh [env]
set -euo pipefail

ENV_NAME="${1:-dev}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TF_DIR="$ROOT/infra/terraform/envs/$ENV_NAME"
tf() { terraform -chdir="$TF_DIR" "$@"; }

BUCKET="$(tf output -raw site_bucket_name)"
DISTRIBUTION="$(tf output -raw cloudfront_distribution_id)"
DIST="$ROOT/frontend/dist"

echo "==> Build frontend (connected mode)"
unset VITE_NXT24_MOCK VITE_NXT24_API_URL   # same-origin /api through CloudFront
npm --prefix "$ROOT/frontend" ci --no-audit --no-fund
npm --prefix "$ROOT/frontend" run build

echo "==> Upload to s3://$BUCKET"
# Hashed bundles never change; everything else is short-lived; index.html is always revalidated.
aws s3 sync "$DIST/assets" "s3://$BUCKET/assets" --delete \
  --cache-control "public,max-age=31536000,immutable"
aws s3 sync "$DIST" "s3://$BUCKET" --delete --exclude "assets/*" --exclude "index.html" \
  --cache-control "public,max-age=300"
aws s3 cp "$DIST/index.html" "s3://$BUCKET/index.html" --cache-control "no-cache"

echo "==> Invalidate CloudFront $DISTRIBUTION"
aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION" --paths "/*" \
  --query 'Invalidation.Id' --output text

echo
echo "Site: $(tf output -raw site_url)"
