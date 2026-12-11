# Infra · Bedrock AgentCore Runtime

Deploys the recommendation stage (`decide(packet)` LangGraph workflow) to
Amazon Bedrock AgentCore Runtime with Terraform.

The dashboard, workbook replay and Live Watch are **not** deployed here. They
depend on local Excel files and SQLite. AgentCore runs stateless,
session-isolated microVMs, so only the packet → decision agent is packaged.

```
infra/
├── docker/                     ARM64 image: FastAPI on :8080 with /ping and /invocations
├── scripts/
│   ├── deploy.sh               build → push to ECR → terraform apply
│   └── invoke.sh               call the deployed runtime with a packet
└── terraform/
    ├── modules/agentcore-runtime/   reusable: IAM execution role, runtime, endpoint
    └── envs/dev/                    ECR repository + module wiring
```

## How it fits together

```mermaid
flowchart LR
    caller["Team's Decide stage<br/>(SigV4 or JWT)"] -->|"InvokeAgentRuntime<br/>packet JSON"| ep["Endpoint 'live'"]
    ep --> rt["AgentCore Runtime<br/>recommendation.agentcore"]
    rt -->|"pull"| ecr[("ECR<br/>nxt24/recommendation-agent-dev")]
    rt -.->|"optional, BEDROCK_MODEL_ID"| br["Bedrock model"]
    rt --> cw["CloudWatch Logs / X-Ray"]
```

- **Entrypoint:** [`recommendation/agentcore.py`](../recommendation/agentcore.py).
  `POST /invocations` takes the same packet as `POST /api/recommendations/evaluate`,
  either bare or wrapped as `{"recommendation_input": {...}}`, and returns the
  decision. A malformed packet returns 422. No review record is stored.
- **Model selection:** set `bedrock_model_id` to a model or inference profile
  your account can invoke. The role then gets `bedrock:InvokeModel`, and the
  container builds a `ChatBedrockConverse` selector. Leave it unset for
  deterministic selection. The engine falls back to deterministic choice if
  the model fails.
- **Versions:** every new image tag or config change creates a new runtime
  version. The `live` endpoint is moved to it in the same apply.

## Prerequisites

- Terraform ≥ 1.6. AWS provider ≥ 6.75 (validated with 6.75.0).
- Docker with `buildx`. Apple Silicon builds ARM64 natively. On x86 hosts
  you need QEMU emulation.
- AWS CLI v2, credentials for the target account, and a region where
  AgentCore Runtime is available (default `us-east-1`).
- For AI selection: Bedrock model access enabled for the chosen model.

## Deploy

```bash
cp infra/terraform/envs/dev/terraform.tfvars.example infra/terraform/envs/dev/terraform.tfvars
# edit region / bedrock_model_id if needed
infra/scripts/deploy.sh dev
```

The script:

1. runs `terraform init`. If `backend.hcl` exists next to the env, it uses it
   for remote state.
2. creates the ECR repository first (a targeted apply). The runtime can't be
   created until its image exists.
3. builds `linux/arm64` and pushes it, tagged with the git SHA. An
   uncommitted tree gets a `-dirty-<timestamp>` suffix, because tags are
   immutable.
4. applies the rest and prints the runtime ARN.

The final `apply` is interactive. Review the plan before you type `yes`.

## Invoke

```bash
infra/scripts/invoke.sh dev examples/ccd-weekend.json
```

Or from code, e.g. from the team's Decide stage:

```python
import boto3, json, uuid

client = boto3.client("bedrock-agentcore", region_name="us-east-1")
resp = client.invoke_agent_runtime(
    agentRuntimeArn=RUNTIME_ARN,
    qualifier="live",
    runtimeSessionId=f"nxt24-{uuid.uuid4()}",   # ≥ 33 characters
    contentType="application/json",
    payload=json.dumps(packet),
)
decision = json.loads(resp["response"].read())
```

The caller needs `bedrock-agentcore:InvokeAgentRuntime` on the runtime ARN
and its endpoint.

## Run the dashboard against the deployed runtime

The app runs on your machine as usual. It reads the workbooks, stores runs
and reviews in DynamoDB + S3 and serves the dashboard. **By default, every
recommendation decision is sent to the deployed AgentCore runtime**: workbook
replay, manual signals and `POST /api/recommendations/evaluate`. Use the
`--engine local` flag to compute decisions in-process instead.

```bash
python3 -m pip install -r requirements.txt   # includes boto3
python3 -m recommendation.serve                # AgentCore (default)
python3 -m recommendation.serve --engine local # in-process
# open http://127.0.0.1:8088/dashboard
```

The launcher also accepts `--port`, `--host` and `--reload`. With plain
uvicorn, set the engine through the environment instead:
`RECOMMENDATION_ENGINE=local python3 -m uvicorn recommendation.api:app --port 8088`.

| Setting | Default | Purpose |
|---|---|---|
| `RECOMMENDATION_ENGINE` / `--engine` | `agentcore` | `agentcore` or `local`. |
| `AGENTCORE_RUNTIME_ARN` | the `dev` runtime in us-west-2 (`DEFAULT_AGENTCORE_RUNTIME_ARN` in `recommendation/workflow.py`) | Point at another runtime. |
| `AGENTCORE_QUALIFIER` | `live` | Endpoint name; `DEFAULT` if `endpoint_name = null`. |

The server log shows `Recommendation stage runs on AgentCore ...` or
`... runs locally` at startup. Update `DEFAULT_AGENTCORE_RUNTIME_ARN` if the
runtime is destroyed and recreated, because the ARN suffix changes.
The test suite forces `local` mode, so it never calls AWS.

- **Credentials:** boto3 uses your normal AWS credentials. The identity needs
  `bedrock-agentcore:InvokeAgentRuntime` on the runtime and its endpoint. The
  region is taken from the ARN.
- **Model selection:** in remote mode the runtime's `bedrock_model_id`
  decides the selection mode. A selector passed to `create_app()` is ignored.
- **Sessions:** calls reuse one runtime session, which keeps the container
  warm. The session is replaced after 10 idle minutes or 1 hour.
- **Latency:** a replay makes one call per offer, in sequence. With the
  supplied pack (31 offers) that took about 14 s against `us-west-2`,
  compared with under 1 s locally.
- **Errors:** if the runtime rejects a packet, the app returns 422, as it does
  locally. If AgentCore is throttled or unreachable, the request fails. It
  does not silently fall back to local decisions.

## Reasoning step (AI analyst note)

After the policy engine decides, a second LangGraph node, `explain_recommendation`, asks Claude
for a short analyst note on each offer. It runs wherever the engine runs, locally or in the
runtime. The note contains:

- **summary**: about 40 words on what the competitor is offering, to whom, where and when.
- **reasoning**: about 40 words explaining the engine's decision, naming the rule IDs behind it.
- **watch_next**: up to three items that would change the decision.
- **return_summary**: about 45 words on return on investment, quoting only the figures the code
  computed (see "Return on investment" below): expected ROI, net return, revenue per rupee and
  how many past plays it rests on, and whether that beats break-even.
- **suggested trigger**: for `UNMATCHED` offers only. Claude splits a catalog trigger's
  `condition_text` into its conditions and marks each one met or not met. The suggestion is kept
  only if it names a catalog trigger and every condition is met. It is labelled unverified and
  never feeds the decision.

The note never changes the action, its cost, its rule checks or the review ID. If the model
fails, times out or refuses, the decision is returned without a note.

| Setting | Where | Default |
|---|---|---|
| `reasoning_model_id` | Terraform (`envs/dev`) | `us.anthropic.claude-sonnet-5-5` |
| `reasoning_effort` | Terraform module | `medium` |
| `REASONING_MODEL_ID` / `--reasoning on\|off` | local engine | on, Sonnet 5.5 |
| `NXT24_REASONING_CACHE=off` | local app | cache on |
| `NXT24_REPLAY_WORKERS` | local app | 8 concurrent offers |

- **Model:** Claude Sonnet 5.5 is the strongest Claude model this AWS account can invoke. Its
  policy explicitly denies the Opus models. If that changes, set `reasoning_model_id` to
  `us.anthropic.claude-opus-5-5`. Refusals fall back to Claude Sonnet 5 through the Anthropic
  SDK's client-side fallback middleware.
- **Cost and speed:** a full 31-offer replay took about 19 s and cost roughly $0.20 at Sonnet 5.5
  prices. Notes are cached in the run database by packet, engine and prompt version, so
  repeating a replay is instant and free. Bump `PROMPT_VERSION` in `reasoning.py` whenever
  the prompt changes.

## Return on investment

Every action option carries a `return_estimate` next to its cost estimate
(`recommendation/playbook.py`, `estimate_return`). It is computed in code from the workbook:

- **Revenue per ₹1 spent**: the 25th, 50th and 75th percentile of `revenue_per_cost_rupee` over the
  action's past reactive plays in `3.3 Campaign_History`.
- **Incremental revenue** = estimated spend x revenue per ₹1; **incremental margin** = revenue x the
  ROI margin from `2.6 Economics` (30%); **net return** = margin - spend; **ROI %** = net / spend.
- At a 30% margin an action breaks even at ₹3.33 of revenue per ₹1, so many defensive plays show a
  negative direct return; that is reported, not hidden.
- No estimate (with the reason) when the action has no spend (A00, A17), no past plays (A16), or
  past plays measured on a non-revenue KPI (A13).

The figures go to the reasoning step as `action_returns`, and Claude writes `return_summary` from them
automatically after each analysis (replay, manual signals, the eligible demo). Review History keeps
each option's expected ROI. Changing the prompt bumps `PROMPT_VERSION`, so cached notes regenerate.

## App state: DynamoDB + S3

The dashboard's state is shared through AWS instead of a local SQLite file:

| Data | Where |
|---|---|
| Reviews, feedback, decision history | DynamoDB `nxt24-momentum-sense-dev` |
| Manual signals and their analyses | DynamoDB |
| Latest Live Watch scan | DynamoDB |
| Reasoning-note cache (30-day TTL) | DynamoDB |
| Full replay runs (gzip JSON) | S3 `nxt24-momentum-sense-dev-881904536864-us-west-2`, indexed in DynamoDB |

Runs go to S3 because one run is about 5 KB per offer, and a DynamoDB item stops at 400 KB.
The item layout is documented at the top of
[`recommendation/store.py`](../recommendation/store.py). Both resources are in
`envs/dev/main.tf`.

```bash
python3 -m recommendation.serve                  # DynamoDB + S3 (default)
python3 -m recommendation.serve --store sqlite   # local file runtime/nxt24.sqlite3
```

AWS is the default everywhere: `recommendation.serve`, plain uvicorn and `python -m recommendation.replay`
all use DynamoDB + S3 and the AgentCore runtime. Set `NXT24_STORE=sqlite` (or `--store sqlite`,
`replay --database <file>`) to keep state in a local file. The tests always use SQLite and the local engine.
Override the resource names with `NXT24_DYNAMODB_TABLE`, `NXT24_RUNS_BUCKET` and
`NXT24_AWS_REGION`.

- **Review rules hold in DynamoDB.** A decision can be reviewed only once (a conditional
  write; the concurrent-review test lets exactly one of five reviewers win). Re-registering a
  replayed decision never resets its review.
- **Latency is mostly distance.** From India each DynamoDB call takes about 270 ms to
  us-west-2. A cached replay takes about 3 s and opening the dashboard about 0.6 s. Running the
  app in AWS, or moving the table and bucket to `ap-south-1`, would bring calls to about 10–30 ms.
- **Tests** run the same storage contract against SQLite and against DynamoDB + S3 mocked by
  `moto` (`pip install -r requirements-dev.txt`). They never touch real AWS.

## Web app: React frontend + FastAPI on AWS

`infra/scripts/deploy.sh` also deploys the web app behind a single CloudFront URL:

```
Browser -> CloudFront (basic auth) -+- /*                                -> S3 (React build, private, OAC)
                                    +- /api/* /health /docs /openapi.json -> ALB -> ECS Fargate (FastAPI, ARM64)
                                                                              -> AgentCore runtime, DynamoDB, S3
```

- **Frontend** (`modules/frontend-site`): `frontend/dist` in a private bucket. A CloudFront Function checks the
  basic-auth password on every request and serves `index.html` for React routes. API paths are never cached.
- **API** (`modules/api-service`): `infra/docker/Dockerfile.api` on Fargate in the default VPC, one task
  (1 vCPU, 2 GB). The load balancer only accepts CloudFront's origin-facing addresses and a secret
  `X-Origin-Verify` header, so the API is not reachable around the password.
- **Dataset**: the Excel workbooks and posters are not in the image. `deploy.sh` syncs `DATASET_DIR`
  (default `$NXT24_DATASET_DIR` or `~/Downloads/OneDrive_1_12-10-2026`) to `s3://<runs bucket>/dataset/`, and the
  container copies it to `/tmp/dataset` at startup. After changing the workbooks, re-run the deploy or
  force a new ECS deployment.

```bash
infra/scripts/deploy.sh dev                                      # everything
AGENT_IMAGE_TAG=<running tag> infra/scripts/deploy.sh dev        # leave the AgentCore image as is
infra/scripts/deploy-frontend.sh dev                             # frontend only

terraform -chdir=infra/terraform/envs/dev output -raw site_url
terraform -chdir=infra/terraform/envs/dev output -raw site_password   # user: momentum
aws logs tail "$(terraform -chdir=infra/terraform/envs/dev output -raw api_log_group)" --follow
```

Cost while running is roughly $25-40/month (load balancer and one Fargate task); CloudFront and S3 are
pennies at demo traffic. The password lives in Terraform state and in the CloudFront Function code;
rotate it with `terraform apply -replace=random_password.site`. For anything beyond a demo, put Cognito
or another login in front instead.

## Test locally before deploying

```bash
docker buildx build --platform linux/arm64 -f infra/docker/Dockerfile -t nxt24-agentcore:local --load .
docker run --rm -p 8080:8080 nxt24-agentcore:local
curl localhost:8080/ping
curl -H 'Content-Type: application/json' --data-binary @examples/ccd-weekend.json localhost:8080/invocations
```

The contract is covered by `tests/test_agentcore.py`.

## Options in the module

| Variable | Default | Notes |
|---|---|---|
| `network_mode` | `PUBLIC` | `VPC` also needs `subnet_ids` and `security_group_ids`. |
| `jwt_authorizer` | `null` (IAM/SigV4) | `{ discovery_url, allowed_clients, allowed_audience }` for Cognito/Okta. |
| `endpoint_name` | `live` | `null` skips it; callers then use `DEFAULT`. |
| `idle_session_timeout_seconds` / `max_session_lifetime_seconds` | 900 / 28800 | Session lifecycle. |
| `environment_variables` | `{}` | Merged with `BEDROCK_MODEL_ID` when set. |

To add another environment, copy `envs/dev` to `envs/<name>` and change
`environment`. Each environment gets its own ECR repository and runtime.

## Tear down

```bash
terraform -chdir=infra/terraform/envs/dev destroy -var image_tag=unused
```

In `dev`, the ECR repository is force-deleted along with its images, and the S3 bucket
with its runs. The DynamoDB table has deletion protection off in `dev` only.
AgentCore's CloudWatch log groups are created by the service and are left
behind.
