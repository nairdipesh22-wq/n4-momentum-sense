#!/usr/bin/env bash
# Send a recommendation packet to the deployed runtime and print the decision.
#
#   infra/scripts/invoke.sh [env] [packet.json]
set -euo pipefail

ENV_NAME="${1:-dev}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PACKET="${2:-$ROOT/examples/ccd-weekend.json}"
TF_DIR="$ROOT/infra/terraform/envs/$ENV_NAME"

ARN="$(terraform -chdir="$TF_DIR" output -raw agent_runtime_arn)"
QUALIFIER="$(terraform -chdir="$TF_DIR" output -raw endpoint_name)"
REGION="$(echo "$ARN" | cut -d: -f4)"
# AgentCore session IDs must be at least 33 characters.
SESSION_ID="nxt24-$(uuidgen | tr 'A-Z' 'a-z')"
OUT="$(mktemp)"
trap 'rm -f "$OUT"' EXIT

aws bedrock-agentcore invoke-agent-runtime \
  --region "$REGION" \
  --agent-runtime-arn "$ARN" \
  --qualifier "$QUALIFIER" \
  --runtime-session-id "$SESSION_ID" \
  --content-type application/json \
  --payload "fileb://$PACKET" \
  "$OUT" >/dev/null

python3 -m json.tool "$OUT"
