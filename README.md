# Nxt24 recommendation agent

The recommendation stage consumes **already-costed, rule-checked candidates** from the Decide pipeline. It chooses one allowed action or A00 to monitor and returns a justification, the original cost, evidence IDs, rule trace, and approval handoff.

## Run locally

Install the workflow dependencies before running the example.

```bash
python3 -m pip install -r requirements.txt
python3 -m recommendation examples/ccd-weekend.json
```

The example uses illustrative costs and capacity results. The expected outcome is A00 with the R29 and R30 reasons in the output.

## Team handoff

Pass a packet containing `event_id`, `trigger_id`, `signal_summary`, `evidence_ids`, and `candidates`. Each candidate has a unique `candidate_id`, workbook `action_id`, `role` (default, alternative, monitor), `status` (allowed, blocked, needs_data), and `total_cost_inr` as a nonnegative whole-rupee integer. Include `checks` as a list of `rule_id` and `reason` records, plus `summary`, `required_approver`, or `next_review_at` when available. Supply one allowed zero-cost A00 monitor option. Status is the upstream rules engine’s final candidate decision.

Call `decide(packet)` directly or add `recommendation_node` as one node in the team's graph. The node reads `recommendation_input` and writes `recommendation`. Use a model by passing `decide(packet, selector=my_selector)`. The selector accepts the signal context and eligible options and returns a structured object with `candidate_id` and `justification`. Normalize provider timeouts or transient API errors to an OSError in that adapter. On an invalid selection or timeout, the engine prefers the eligible default, then alternative, then A00. If A00 is the only eligible candidate, the engine explains the blocked choices directly.

## LangGraph workflow

The CLI and HTTP endpoint both invoke the compiled recommendation graph. Add it to the team graph after the node that builds the pre-costed recommendation packet:

```python
from recommendation.model import build_model_selector
from recommendation.workflow import build_recommendation_graph

selector = build_model_selector(team_chat_model)
parent_builder.add_node("recommendation_stage", build_recommendation_graph(selector))
parent_builder.add_edge("cost_and_rules", "recommendation_stage")
```

The parent state must contain `recommendation_input` and `recommendation`. Pass the team's configured chat model to enable structured AI selection. Calling `build_recommendation_graph()` without a selector uses deterministic selection and still runs through LangGraph.

## Frontend integration

Install the HTTP dependencies and start the local service:

```bash
python3 -m pip install -r requirements.txt
python3 -m uvicorn recommendation.api:app --host 127.0.0.1 --port 8088
```

Open Swagger at http://127.0.0.1:8088/docs or use the schema at
http://127.0.0.1:8088/openapi.json. Send the upstream packet as JSON to
`POST /api/recommendations/evaluate`. A malformed packet returns HTTP 422.

```bash
curl -H 'Content-Type: application/json' \
  --data-binary @examples/ccd-weekend.json \
  http://127.0.0.1:8088/api/recommendations/evaluate
```

- Render a Monitor or Recommend badge from `status`. A monitored event can still have a rejected candidate with `status: needs_data`, so render the reason and checks for each rejected candidate.
- Show `total_cost_inr`, `approval_status`, `evidence_ids`, and `next_review_at` from the response. Show the model explanation in `justification` alongside the structured policy trace.
- For local browser calls from a different origin, set `RECOMMENDATION_FRONTEND_ORIGINS=http://localhost:5173` before starting the backend. Use the actual frontend origin. To wire the shared model on the backend, call `create_app(selector=my_selector)`, or pass the selector into `recommendation_node`.
- The evaluator trusts the upstream eligibility and cost packet. In a deployed integration, keep those inputs server-side or behind a trusted team service and send only the resulting decision to the browser.

To run the complete unit and HTTP test suite in a fresh environment:

```bash
python3 -m pip install -r requirements-dev.txt
python3 -m unittest discover -s tests -v
```

## Run the dashboard

```bash
python3 -m pip install -r requirements.txt
python3 -m recommendation.serve                # decisions on Bedrock AgentCore (default)
python3 -m recommendation.serve --engine local # decisions in-process
python3 -m recommendation.serve --engine local --reasoning off  # no AI analyst note
python3 -m recommendation.serve --store sqlite                  # keep state in a local file
```

Reviews, feedback, manual signals and replay runs are stored in DynamoDB and S3 by default, so
everyone using the same AWS account sees the same history. See
[infra/README.md](infra/README.md#app-state-dynamodb--s3).

Each decision carries a short **AI analyst note** from Claude Sonnet 5.5 on Bedrock: a summary
of the competitor's messages, why the rules chose this action, and what would change it. It is
advisory and never changes the decision. See
[infra/README.md](infra/README.md#reasoning-step-ai-analyst-note).

Open http://127.0.0.1:8088/dashboard. AgentCore mode uses your AWS
credentials. See [infra/README.md](infra/README.md#run-the-dashboard-against-the-deployed-runtime).

## Deploy to Bedrock AgentCore Runtime

The recommendation stage can run as a managed agent on Amazon Bedrock AgentCore
Runtime. See [infra/README.md](infra/README.md) for the Terraform module, ARM64
image and the `infra/scripts/deploy.sh` workflow.

## Workbook replay and presentation dashboard

The dashboard uses the challenge data and runs ingestion, text extraction,
offer grouping, trigger evaluation, cost estimation and LangGraph recommendation.
Open **http://127.0.0.1:8088/dashboard** when the API is running. The default
dataset path is `~/Downloads/OneDrive_1_12-10-2026`. Set `NXT24_DATASET_DIR`
if the three workbooks and poster directory live elsewhere.

- Open Starbucks offer **SB04** on **10 Dec 2026** to show why the 21-day
  trigger window holds the recommendation. Replay **14 Dec 2026** to show
  the action estimates, calendar overlap and missing live consent inputs.
- Use the run trace to show how many sheets, messages, posters and offer
  decisions were processed. Successful runs are stored in SQLite under
  `runtime/` by default and exposed at `GET /api/runs/latest`.
- The planning audience is a cost estimate input. The supplied fixture does
  not establish actual recipient consent, send history, or usable audience
  intersections. Candidates that need those inputs stay in `needs_data`.
- The integrated replay supports the text pathways T11, T21 and T28 and logs
  date conflicts for monitoring. It imports the other policies for reference.
  Poster assets are linked through existing IDs and shown with their source
  records. Automated image extraction and the broader trigger library are
  future integrations.

For a scheduled server-side replay, invoke:

```bash
python3 -m recommendation.replay --as-of 2026-12-10T07:00:00+05:30
```

Omit `--as-of` to use the current time. Each stage logs to the server console
with a run ID and counts. The dashboard uses the same replay function.

### Live Watch

The dashboard's **Live Watch → Scan public sources** button calls
`POST /api/live-watch`. The backend checks configured storefronts, deal
listings, and social feeds in parallel. Each result contains a public evidence
URL, capture time, stable signal ID, source type, and a visible Watch status.
Product summaries are labeled separately from source excerpts. Source failures
are logged individually and do not prevent results from other sources.

Live Watch findings remain separate from workbook replay decisions. Offer
dates and market eligibility are unverified, so the collector does not pass
its findings to the costing or recommendation stages.

The dashboard restores the latest scan from SQLite via `GET /api/live-watch/latest`. A scan started through the dashboard or API is visible on the next dashboard refresh.

On a live finding, **Compare with Roast Republic** reads the source finding
and the company's trigger, action and guardrail worksheets. The API is
`GET /api/live-watch/{signal_id}/comparison?audience=1000`. It returns a
possible match, conditional action estimates and the remaining checks.
The selected live decision stays at A00 Watch until evidence and policy
eligibility are established.

### Workbook signal-to-trigger mapping

Replay uses `Link_Trigger (1).xlsx` when the default Desktop copy is available.
On other machines set `NXT24_TRIGGER_MAP` to the workbook's absolute path.
The importer checks all four sheets, validates the trigger definitions against
the company playbook, and joins message rows by exact channel-specific ID and
normalized source text. Explicit NA stays unmapped. Mismatched rows are shown
on the source evidence card and recorded in the replay mapping report.
Verified IDs drive replay trigger selection; existing date, budget and
guardrail checks still control the campaign decision. Public Live Watch has
no entries in this workbook and continues to show provisional comparisons.

Opening the dashboard runs the workbook replay and restores the latest Live Watch scan with its action items. If no scan has been saved, the dashboard starts one automatically. Use **Scan public sources** to refresh a saved scan.

### Dashboard pages

- `/dashboard` opens the featured Decision Brief and replay controls.
- `/dashboard/analytics` shows replay charts, trigger rankings, and source evidence.
- `/dashboard/live` shows public findings and the live action comparison.

The brief links carry the selected offer, replay date, and planning audience to
analytics. Live Watch loads independently from the workbook replay.

### Review and feedback

The Decision Brief and Replay Analytics use the same recommendation review.
Approve, Reject, or Request changes once per decision snapshot. Rejection and
requested changes require a reason. Approving a monitoring decision records
agreement to monitor. Approvals do not publish or launch campaigns.

Replaying the same scenario preserves its review. A new decision snapshot gets
its own review record. Simulated feedback can be recorded with a comment or
metric; measured feedback requires an approved campaign action, a metric, and a
source note. The local UI records the name entered by the reviewer.

### Manual Signals

Open `/dashboard/signals` and choose **+ Add Signal**. Source-backed entries
require a source URL and evidence excerpt. **Save signal** stores the evidence
without running analysis. **Analyze signal** returns a provisional trigger,
workbook action alternatives, and a reviewable decision. A manually supplied
source stays unverified and cannot authorize a campaign. Manual reviews use
the existing review, feedback, and history endpoints.

The manual endpoints are `GET/POST /api/manual-signals`,
`GET /api/manual-signals/{id}`, and `POST /api/manual-signals/{id}/analyze`.

### Cultural Events

Open `/dashboard/cultural-events` to filter upcoming workbook calendar events
and supplied regional leads by scenario date, horizon and market. The backend
checks related terms in the saved Live Watch scan and exposes conditional
T08/T31 workbook options. A related mention needs date and market verification;
an empty scan is not evidence of a first-mover opportunity. Supplied event
references remain unverified. Calendar send freezes and remembrance days keep
the decision at A00 without promotional action options.

### Grounded insights

Replay decisions include a short signal summary. Trigger Ranking explains the
leading trigger counts and unique-offer coverage for the selected channel.
Summaries work without network access. To enable **Refine insight with AI**,
install the optional `openai` package and configure
`NXT24_INSIGHTS_API_KEY` and `NXT24_INSIGHTS_MODEL` before restarting.
Only aggregated ranking facts go to the model; it selects an explanation
emphasis. Code renders the counts, and a failed or invalid model response
falls back to the verified summary.
