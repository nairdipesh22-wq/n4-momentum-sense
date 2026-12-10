# Lovable prompt · Momentum Sense frontend for Nxt24

Written for: an AI app builder (Lovable). Paste everything between the two rules into Lovable as one prompt.

---

Build a production-quality React + TypeScript + Tailwind web app called **Momentum Sense** for **Roast Republic**, a coffee brand's loyalty marketing team in India. It is the frontend for an existing FastAPI backend (the "Nxt24 service"). The backend already holds all the business logic. Your job is to build the interface, the typed API client, and the state handling. **Do not re-implement or recalculate any cost, eligibility, trigger or decision logic in the browser.** Display what the API returns.

## 0. Setup and configuration

- Read the backend base URL from `VITE_NXT24_API_URL`. Default to `http://127.0.0.1:8088` for local development. All requests go to `${VITE_NXT24_API_URL}/api/...`.
- Create one typed API module (`src/api/nxt24.ts`) with a function per endpoint listed in section 6. Use `fetch`, JSON bodies, and an `AbortController` for any request that a user can cancel or that is superseded (replay, cultural events).
- On non-2xx responses, parse the body. FastAPI returns `{"detail": "string"}` or, for validation errors, `{"detail": [{"msg": "..."}]}`. Show the message to the user. Do not show raw JSON.
- Include a small **mock mode** (`VITE_NXT24_MOCK=true`) that serves the sample fixtures in section 8, so the UI can be reviewed without a running backend.
- Do not hard-code any secrets. The backend has no login in this version. Show the signed-in reviewer name as a text field the user types (see section 4.5).

## 1. Domain glossary (use these words in the UI)

- **Offer / event**: a competitor promotion observed across channels, identified by `brand` and `offer_id`. The API calls this an *event*.
- **Evidence**: each message (email, SMS, WhatsApp) or manual signal attached to an offer.
- **Trigger**: a workbook-defined pattern, such as `T28` (points or stars multiplier), `T11` (gift-card purchase bonus), `T08` (festival or holiday), `T31` (regional content). `UNMATCHED` means no verified trigger.
- **Action**: a playbook option, such as `A06` or `A11`. Each trigger has a **default** role and an **alternative** role.
- **A00 · Monitor**: the always-available zero-cost option. Monitoring is the safe default.
- **Decision status**: `monitor` (no campaign) or `recommend` (a campaign action is chosen for review).
- **Candidate status** (per action): `allowed` (passed upstream checks), `blocked` (a hard rule failed), `needs_data` (a required input such as consent or send history is missing).
- **Approval status**: `not_required` (monitor) or `pending` (a campaign awaiting a human decision).
- **Provenance**: `workbook_calendar`, `supplied_unverified`, `source_backed`, `simulated`, `measured`. Always show it next to the item.
- **Watch**: the status of any live public finding. Live findings are never costed and never authorize a campaign.

## 2. Non-negotiable product rules

1. A decision with `status: "monitor"` must never be labelled as a campaign. Use the label **Monitor** or **Monitor · needs data** (the latter when any rejected candidate has `status: "needs_data"`). Use **Recommend** only when `status === "recommend"`.
2. Show every rejected candidate with its `status` and each `checks[].rule_id` and `reason`. Do not hide them.
3. Show `total_cost_inr` in Indian rupee format (`Intl.NumberFormat('en-IN', {style:'currency', currency:'INR', maximumFractionDigits:0})`). Show the cost breakdown (`fixed`, `sends`, `rewards`, `media`) with the labels Fixed, Messaging, Rewards, Media.
4. Show an **estimate** label on every cost. The audience number is a planning input, not a measured reach.
5. Approving a decision records agreement to monitor or to review a recommendation. The UI must say clearly that **approval does not publish or launch any campaign**.
6. A manually added signal is **unverified** until its source is checked. Show "Source-backed · verification pending" or "Simulated" on it. A manual signal can never show Recommend without the reviewer's explicit approval.
7. A live Watch finding stays **Watch** (A00). Its comparison shows conditional options, not decisions. Say "Offer dates, markets and evidence tier need verification" whenever a live finding is shown.
8. Empty results are not evidence. If a live scan finds nothing, say "No related mention in the latest scan", not "No competitor activity".
9. Dates and times are IST. Replay and cultural views use scenario time **07:00 IST** on the chosen day. Send `as_of` as `YYYY-MM-DDT07:00:00+05:30`.

## 3. Information architecture and navigation

A top header with the product name, a navigation bar, and a footer with the backend status (`GET /health`).

Navigation (routes in React Router):

| Route | Page | Purpose |
|---|---|---|
| `/` | Decision Brief | Featured decision, replay controls, review actions |
| `/analytics` | Replay Analytics | Charts, trigger ranking, evidence explorer, decision history |
| `/live` | Live Watch | Public findings, source status, competitor comparison |
| `/signals` | Manual Signals | Add, save, and analyze manual evidence |
| `/cultural-events` | Cultural Events | Upcoming events with guardrails and action options |
| `/history` | Decision History | Paged log of reviews and feedback (also linked from Analytics) |

Keep a persistent **Replay context** bar at the top of Brief and Analytics: replay date (default `2026-12-10`), planning audience (default `1000`, range 1 to 1,200,000), and a **Run replay** button. Changing the context updates the links to other pages via query parameters (`?day=2026-12-10&audience=1000&offer=SB04`).

## 4. Pages

### 4.1 Decision Brief (`/`)

- On load, call `GET /api/runs/latest`. If it returns 404, call `POST /api/replay` with `{as_of, planning_audience}` to create one, then show the result. Show a skeleton while it runs. The replay can take several seconds.
- **Hero**: "From market signal to brand decision." with a one-line explanation and links to Live Watch and Replay Analytics.
- **Offer selector**: a list of `events` (from the replay), sorted as the API returns them. Each row shows brand, offer id, trigger id and name (from `trigger_labels`), evidence count, and the outcome badge. Support search by brand, offer id, or trigger, and deep links with `?offer=SB04`.
- **Decision card** for the selected event:
  - Outcome badge (Recommend or Monitor / Monitor · needs data).
  - **Signal to decision** stepper: Evidence (count and channels) → Trigger (`trigger_source` shown as "Workbook mapping", "Possible match" or "Text rules") → Options (action ids and roles) → Decision.
  - `insight.headline` and `insight.summary`, plus a small "rules" or "model-assisted" tag from `insight.mode`.
  - `decision.justification`: the engine's written explanation. Show it in full.
  - Cost and approval: `total_cost_inr`, `approval_status`, `required_approver` (if present), `next_review_at` (formatted in IST, with a "Compare with next review" action that reruns the replay for that date).
  - Action options table from `action_items`: role, action id, name, description, KPI (`kpi`), `min_lead_time_hours`, cost breakdown, `status`, and `checks`.
  - Rejected candidates list with their checks.
  - Evidence list (section 4.2 card component) with `received_at`, channel, title, text, and provenance. Show posters (from `poster_ids`) as thumbnails loaded from `GET /api/posters/{id}`.
- **Review panel** (uses `review_id` from the decision):
  - Load the record with `GET /api/reviews/{review_id}`.
  - If `status` is `pending`, show **Approve**, **Reject**, and **Request changes** (each one time only). Require a **reviewer name** and, for Reject or Request changes, a **reason**. Submit with `POST /api/reviews/{id}/decision`.
  - Once reviewed, show the status, reviewer, reason and timestamp. Disable the buttons.
  - If the decision has `status: "monitor"`, the approve button reads "Agree to monitor".
  - Feedback form (only after an approved `recommend` decision for measured feedback): provenance (simulated or measured), optional actual spend, engagement change %, clicks, conversions, and a comment. Measured feedback requires a metric and a comment naming the measurement source. Submit with `POST /api/reviews/{id}/feedback`. Show the feedback list, newest first.
- The API returns HTTP 409 if a review already exists. Show the message.

### 4.2 Replay Analytics (`/analytics`)

Use `GET /api/runs/latest` for data. Each section is a card.

1. **Dataset summary tiles**: `counts.sheets`, `counts.offers`, `counts.images`, `counts.messages`. Show the `as_of` date.
2. **Competitor activity** by brand: offer count per brand (bar chart).
3. **Message trend** by day (IST, from `evidence[].received_at`). Two series: messages per day, and unique offers per day. Filters: date range (observed, last 7, last 30 days) and channel (All, Email, SMS, WhatsApp). Hovering a point shows its values.
4. **Decision breakdown**: counts of Recommend, Monitor, and Monitor · needs data.
5. **Trigger ranking**: from the evidence where `trigger_mapping.status === "mapped"`. Count distinct signals and distinct offers per trigger id. Sort most-first or least-first. Filter by channel. Clicking a bar filters the evidence list.
   - Show the **Trigger insight** sentence by calling `POST /api/runs/{run_id}/trigger-insight?channel=...`. Show it as rules-generated or model-assisted based on `mode`. Show `GET /api/insights/config` (`model_available`) to label the mode honestly.
6. **Evidence explorer**: a paged table of offers (8 per page). Filters: search, active chart filter with a clear button. Selecting a row opens the Decision Brief for that offer.
7. **Trigger mapping report** (from `trigger_mapping`): workbook name, mapped count, no-trigger count, and an issues table (signal id, status, sheet, row). Statuses to explain: `unknown_signal`, `text_mismatch`, `unknown_trigger`, `missing_mapping`.
8. **Run trace** (collapsed by default): the `stages` list with timestamps and metrics.
9. **Decision history** (section 4.6) as a second tab or a link to `/history`.

### 4.3 Live Watch (`/live`)

- **Scan public sources** button calls `POST /api/live-watch`. While it runs, show progress text ("Checking 7 public sources…"). On page load, call `GET /api/live-watch/latest`. If it returns 404, show "Scan public sources to see live findings here".
- **Source status panel** (collapsed by default): one row per `sources[]` entry with source name, brand, status (`ok` or `unavailable`), and count. An unavailable source is normal. Show "Unavailable today" and do not treat it as an error.
- **Brand filter**: All, Starbucks, Blue Tokai.
- **Source type filter**: Brand sites, Deal sites (`aggregator`), Social (`social`).
- **Live ranking**: count findings per `trigger_mapping.id` (possible matches) and sort. Label it "Possible matches from public scan".
- **Finding cards**: brand, source, source type, `captured_at` (IST), evidence text (with `text_kind`: "Product summary" or "Source excerpt"), the link `evidence_url` (opens in a new tab with `rel="noopener noreferrer"`), `details.promo_code` if present, and the trigger basis (`trigger_mapping.basis`). Show a **Watch** badge.
- **Compare with Roast Republic**: calls `GET /api/live-watch/{signal_id}/comparison?audience=N`. Show:
  - The possible trigger (or "no supported pattern").
  - The **decision**: always A00 · Watch with 0 INR.
  - Options (`options`) with role, action, cost and the label **Conditional estimate**.
  - `requirements` as a checklist (offer dates, eligible markets, evidence tier, audience and budget checks).
  - `guardrails` (id and rule text).
- If the comparison returns 404 ("Refresh Live Watch"), show that message and a refresh button.

### 4.4 Manual Signals (`/signals`)

- **List**: `GET /api/manual-signals` (newest first, up to 100). Each row: title, type, brand, provenance badge, analyzed or not.
- **Add signal** form, with fields matching `ManualSignalInput`:
  - `title` (required, max 160), `signal_type` (select: competitor_offer, market_trend, scheduled_moment, other), `description` (required, max 2000), `source_name` (required, max 160), `source_url` (HTTP or HTTPS only), `evidence_excerpt` (required, max 3000), `provenance` (select: source_backed, simulated), `brand` (optional), `offer_start` and `offer_end` (dates, end must not be before start), `markets` (comma-separated metro names, optional).
  - Validation rules in the UI: source-backed signals need a source URL. Show the same message the backend uses: "Source-backed signals require a source URL."
- **Save signal** posts to `POST /api/manual-signals` and returns the saved record with a `signal_id` (prefix `MAN-`). It does not run analysis.
- **Analyze signal** form: analysis date (default: today, IST), planning audience. Calls `POST /api/manual-signals/{id}/analyze` with `{as_of, planning_audience}`. Show the result as a decision card (same component as 4.1), with:
  - Trigger source "Manual inference" and `trigger_basis` text.
  - A clear banner: "Provisional. Manually supplied evidence is unverified and cannot authorize a campaign."
  - Review panel (same as 4.1) using `review_id`.
- Show `GET /api/manual-signals/{id}` detail with the saved analysis if present.

### 4.5 Reviewer name

Store the reviewer name in `localStorage` under `nxt24.reviewer`. Pre-fill review forms from it. Never send it anywhere except the review endpoints.

### 4.6 Decision History (`/history` and a tab on Analytics)

- `GET /api/decision-history?kind=all|review|feedback&limit=20&offset=N`. Use a filter (All, Reviews, Feedback) and **Load more** while `has_more` is true.
- Each entry: time (IST), kind, status (for reviews) or provenance (for feedback), event id, trigger id, action id, cost, reviewer, reason, and feedback metrics if present.

### 4.7 Cultural Events (`/cultural-events`)

- Controls: scenario date (default `2026-12-10`), horizon in days (default 45, range 1 to 120), market (All or a market from the response's `markets` list), planning audience (default 1000).
- Call `GET /api/cultural-events?as_of=...&days=...&market=...&audience=...`. Cancel the previous request when a control changes.
- Header: "Scenario time 07:00 IST · scan at {scan_at or 'no live scan'}".
- Each event card:
  - Name, date range, days remaining, and "hours until event date" (`hours_until_event_date`).
  - Status: **Restricted** (`status: "restricted"`) or **Watch** (`status: "watch"`). Restricted events show no action options.
  - Trigger (id and name) and `action_items` as conditional estimates.
  - `guardrails` list with status (blocked, needs verification) and rule text. Blocked items are shown in red.
  - `overlap_status`: "Related mentions" with `related_findings` listed, "None observed in the latest scan", or "Scan unavailable".
  - `provenance`: "Workbook calendar" or "Supplied, unverified". Supplied events always show a verification note.
- Empty state: "No events in this window for the selected market."

## 5. Components to build once and reuse

- `DecisionBadge` (Recommend, Monitor, Monitor · needs data, Watch).
- `CandidateRow` (action, role, cost, status chip, checks).
- `CostBreakdown` (Fixed, Messaging, Rewards, Media with rupee values and an "Estimate" tag).
- `EvidenceCard` (channel, received time IST, title, text, provenance, poster thumbnail).
- `ReviewPanel` (loads, submits approve/reject/changes, shows the locked state).
- `FeedbackForm`.
- `RuleCheckList` (rule id chip, reason text).
- `ProvenanceTag`.
- `SourceStatusList`.
- `ProblemBanner` (renders API errors: 422, 404, 409, 503).
- `Skeleton` and `EmptyState` for every list and card.
- `ChartCard` wrapper. Use Recharts for the bar and line charts. Use a palette with high contrast, and never use colour alone to show status (add a text label or icon).

## 6. API reference (exact paths and bodies)

| Method | Path | Body or query | Returns |
|---|---|---|---|
| GET | `/health` | none | `{status:"ok"}` |
| POST | `/api/replay` | `{as_of:"2026-12-10T07:00:00+05:30", planning_audience:1000}` | Replay result (section 7.1) |
| GET | `/api/runs/latest` | none | Replay result, or 404 if none |
| POST | `/api/runs/{run_id}/trigger-insight` | `?channel=` (`""`, `Emails`, `SMS`, `WhatsApp`) | `{summary, mode}` |
| GET | `/api/insights/config` | none | `{model_available: boolean}` |
| GET | `/api/posters/{poster_id}` | poster id like `PST-0001` | JPEG |
| POST | `/api/recommendations/evaluate` | packet (section 7.6) | Decision (section 7.5) |
| GET | `/api/live-watch/latest` | none | Live scan, or 404 |
| POST | `/api/live-watch` | none | Live scan |
| GET | `/api/live-watch/{signal_id}/comparison` | `?audience=1000` | Comparison (section 7.4) |
| GET | `/api/manual-signals` | none | `{signals: [...]}` |
| POST | `/api/manual-signals` | ManualSignalInput | Saved signal (201) |
| GET | `/api/manual-signals/{signal_id}` | none | Saved signal with `analysis` |
| POST | `/api/manual-signals/{signal_id}/analyze` | `{as_of, planning_audience}` | Event analysis with `review_id` |
| GET | `/api/reviews/{review_id}` | none | Review record (section 7.7) |
| POST | `/api/reviews/{review_id}/decision` | `{status, reviewer, reason}` | Review record |
| POST | `/api/reviews/{review_id}/feedback` | feedback (section 7.7) | Review record |
| GET | `/api/decision-history` | `?kind&limit&offset` | `{entries, has_more}` |
| GET | `/api/cultural-events` | `?as_of&days&market&audience` | Cultural calendar (section 7.8) |

Error handling: 422 (validation; `detail` is a string or a list of `{msg}`), 404 (not found; show the message), 409 (already reviewed), 503 (the company workbook is missing on the server; show "The workbook is not available on the server").

## 7. Data shapes (TypeScript)

Write these types in `src/api/types.ts`. Field names are exact.

### 7.1 Replay result

```ts
type Replay = {
  run_id: string; as_of: string;
  events: ReplayEvent[];
  stages: {stage: string; timestamp: string; [metric: string]: unknown}[];
  trigger_mapping: null | {workbook: string; mapped: number; no_trigger: number; issues: MappingIssue[]};
  trigger_labels: Record<string, string>;   // trigger id -> name
  counts: {sheets: number; offers: number; images: number; messages: number};
};
type MappingIssue = {signal_id: string; status: string; sheet?: string; row?: number; trigger_id?: string | null};

type ReplayEvent = {
  brand: string; offer_id: string;
  window: string[];          // ISO dates, [] if none established
  metros: string[];
  trigger_source: "workbook" | "workbook_no_trigger" | "mapping_needs_review" | "conflicting_signal_mappings" | "heuristic" | "manual_inference";
  evidence: Evidence[];
  decision: Decision;
  estimates: ActionItem[];
  action_items: ActionItem[];
  insight: {headline: string; summary: string; mode: "rules" | "model_assisted" | "fallback"};
  poster_ids: string[];
  review_id: string;
};

type Evidence = {
  id: string; channel: "Emails" | "SMS" | "WhatsApp"; title: string | null; text: string;
  received_at: string; provenance: string; metros: string; poster_id: string | null;
  sheet: string; row: number; workbook: string;
  trigger_mapping?: {trigger_id: string | null; status: string; sheet?: string; row?: number};
};

type ActionItem = {
  action_id: string; role: "default" | "alternative" | "monitor"; name: string; description: string;
  restrictions: string; kpi: string; min_lead_time_hours: number;
  cost: {fixed: number; sends: number; rewards: number; media: number};
  total_cost_inr: number; estimated_audience: number;
  status: "monitor" | "needs_data" | "blocked" | "not_evaluated" | "conditional";
  checks: RuleCheck[];
};
```

### 7.2 Decision (also returned by manual analysis and the evaluate endpoint)

```ts
type Decision = {
  event_id: string; trigger_id: string;      // "UNMATCHED" when none
  candidate_id: string; action_id: string;   // "A00" for monitor
  status: "monitor" | "recommend";
  approval_status: "not_required" | "pending";
  required_approver: string | null;
  total_cost_inr: number;
  evidence_ids: string[];
  checks: RuleCheck[];
  rejected_candidates: {candidate_id: string; action_id: string; status: "blocked" | "needs_data"; checks: RuleCheck[]}[];
  next_review_at: string | null;             // ISO with +05:30
  justification: string;
  selection_mode: "rules" | "ai" | "fallback";
  review_id?: string | null;
};
type RuleCheck = {rule_id: string; reason: string};
```

### 7.3 Live scan

```ts
type LiveScan = {
  captured_at: string;
  sources: {source: string; brand: string; status: "ok" | "unavailable"; count: number}[];
  findings: LiveFinding[];
  trigger_mapping_status?: "workbook_unavailable";
};
type LiveFinding = {
  signal_id: string; brand: string; source: string;
  source_type: "brand_site" | "aggregator" | "social";
  evidence_url: string; evidence_text: string;
  text_kind: "source_excerpt" | "product_summary";
  captured_at: string; offer_start: string | null; offer_end: string | null;
  verified_markets: string[]; status: "watch";
  details: {promo_code?: string; variants?: unknown[]; [k: string]: unknown};
  trigger_mapping?: {id: string | null; name?: string; condition?: string; status: "possible_match" | "no_match"; basis: string; evidence_required?: string; default_action_id?: string; alternative_action_id?: string; verification_needed?: string[]};
  action_preview?: {role: string; action_id: string; name: string}[];
};
```

### 7.4 Live comparison

```ts
type LiveComparison = {
  signal_id: string; brand: string;
  trigger: null | object; trigger_mapping: object;
  decision: {action_id: "A00"; status: "watch"; total_inr: 0};
  planning_audience: number;
  options: (ActionItem & {id: string; cost_inr: ActionItem["cost"]; total_inr: number})[];
  action_items: ActionItem[];
  requirements: string[];
  guardrails: {id: string; rule: string}[];
};
```

### 7.5 Manual signal

```ts
type ManualSignal = {
  signal_id: string; title: string; signal_type: "competitor_offer" | "market_trend" | "scheduled_moment" | "other";
  description: string; source_name: string; source_url: string; evidence_excerpt: string;
  provenance: "source_backed" | "simulated"; brand: string;
  offer_start: string | null; offer_end: string | null; markets: string;
  captured_at: string; analysis: null | (ReplayEvent & {as_of: string; trigger_basis: string; review_id: string});
};
```

### 7.6 Evaluate packet (for the optional "Evaluate a packet" tool page)

```ts
type Packet = {
  event_id: string; trigger_id: string; signal_summary?: string; evidence_ids?: string[];
  candidates: {candidate_id: string; action_id: string; role: "default"|"alternative"|"monitor";
    status: "allowed"|"blocked"|"needs_data"; total_cost_inr: number; summary?: string;
    checks?: RuleCheck[]; required_approver?: string | null; next_review_at?: string | null}[];
};
```

Provide a page at `/evaluate` (optional, in the navigation under "Tools") that accepts this JSON in a textarea, validates that exactly one candidate is `allowed` with `action_id` `A00`, and shows the decision. Pre-fill it with the sample in section 8.

### 7.7 Reviews and feedback

```ts
type ReviewRecord = {
  review_id: string; decision: Decision; status: "pending" | "approved" | "rejected" | "changes_requested";
  reviewer: string | null; reason: string | null; reviewed_at: string | null;
  feedback: {id: number; recorded_at: string; provenance: "simulated" | "measured";
    actual_spend: number | null; engagement_change_pct: number | null; clicks: number | null;
    conversions: number | null; comments: string}[];
};
// POST /decision body: {status: "approved"|"rejected"|"changes_requested", reviewer: string, reason?: string}
// POST /feedback body: {provenance, actual_spend?, engagement_change_pct?, clicks?, conversions?, comments?}
//   Rules: at least one metric or a comment. Measured feedback needs a metric AND a comment.
```

### 7.8 Cultural calendar

```ts
type CulturalCalendar = {
  as_of: string; scenario_time_ist: string; days: number; audience: number;
  markets: string[]; scan_at: string | null;
  events: CulturalEvent[];
};
type CulturalEvent = {
  id: string; name: string; start: string; end: string; markets: string[];
  audience?: string; trigger_id: string | null; provenance: "workbook_calendar" | "supplied_unverified";
  calendar_status?: string; source: Record<string, unknown>;
  days_remaining: number; hours_until_event_date: number;
  status: "restricted" | "watch"; decision: "A00";
  trigger: null | {id: string; name: string};
  action_items: ActionItem[];
  checks: string[];                                  // scheduling notes
  guardrails: {id: string; status: "blocked" | "needs_verification"; reason: string; rule: string}[];
  overlap_status: "related_mentions" | "none_observed" | "scan_unavailable";
  related_findings: {signal_id: string; brand: string; evidence_text: string; evidence_url: string; status: "related_mention"}[];
};
```

## 8. Sample fixtures for mock mode

Put these in `src/mocks/`. Use them when `VITE_NXT24_MOCK=true`, or when the backend is unreachable and the user clicks "Use sample data".

Replay sample (one event, abbreviated; generate at least three events: one `recommend`-free monitor with `needs_data` alternatives, one `UNMATCHED` monitor, one manual-analysis example):

```json
{
  "run_id": "sample-run",
  "as_of": "2026-12-10T07:00:00+05:30",
  "counts": {"sheets": 12, "offers": 3, "images": 4, "messages": 7},
  "trigger_labels": {"T28": "Points or stars multiplier", "T11": "Gift-card purchase bonus"},
  "trigger_mapping": null,
  "stages": [
    {"stage": "ingest_complete", "timestamp": "2026-12-10T07:00:01+05:30", "sheets": 12, "images": 4, "observations": 7}
  ],
  "events": [{
    "brand": "CCD", "offer_id": "CCD-WEEKEND-DEMO", "window": ["2026-12-19", "2026-12-20"],
    "metros": ["Bengaluru", "Mumbai"], "trigger_source": "heuristic", "poster_ids": [],
    "review_id": "sample-review-1",
    "evidence": [{"id": "DEMO-CCD-SMS", "channel": "SMS", "title": null,
      "text": "CCD advertises 2X Beans on 19–20 December.", "received_at": "2026-12-10T08:15:00+05:30",
      "provenance": "sample", "metros": "Bengaluru, Mumbai", "poster_id": null, "sheet": "SMS", "row": 2, "workbook": "sample.xlsx"}],
    "insight": {"headline": "CCD offer · 2X Beans", "summary": "1 observation across 1 channel. Possible match: T28. Playbook options: default A06, alternative A11. Monitor the offer.", "mode": "rules"},
    "decision": {
      "event_id": "CCD/CCD-WEEKEND-DEMO", "trigger_id": "T28", "candidate_id": "monitor-A00", "action_id": "A00",
      "status": "monitor", "approval_status": "not_required", "required_approver": null, "total_cost_inr": 0,
      "evidence_ids": ["DEMO-CCD-SMS"], "checks": [{"rule_id": "T28", "reason": "Overlaps Double Points Weekend for the same audience."}],
      "rejected_candidates": [
        {"candidate_id": "default-A06", "action_id": "A06", "status": "blocked", "checks": [{"rule_id": "R29", "reason": "Overlaps Double Points Weekend for the same audience."}]},
        {"candidate_id": "alternative-A11", "action_id": "A11", "status": "blocked", "checks": [{"rule_id": "R30", "reason": "The scenario exceeds the regional store capacity limit."}]}
      ],
      "next_review_at": "2026-12-21T09:00:00+05:30",
      "justification": "Monitor the signal. A06 (blocked): R29 Overlaps Double Points Weekend for the same audience. A11 (blocked): R30 The scenario exceeds the regional store capacity limit.",
      "selection_mode": "rules", "review_id": "sample-review-1"
    },
    "estimates": [], "action_items": [
      {"action_id": "A06", "role": "default", "name": "Sample reward offer", "description": "Illustrative only.", "restrictions": "Sample", "kpi": "Redemptions", "min_lead_time_hours": 72,
       "cost": {"fixed": 50000, "sends": 30000, "rewards": 100000, "media": 0}, "total_cost_inr": 180000, "estimated_audience": 1000, "status": "blocked",
       "checks": [{"rule_id": "R29", "reason": "Overlaps Double Points Weekend for the same audience."}]}
    ]
  }]
}
```

Live scan sample:

```json
{
  "captured_at": "2026-12-10T07:00:00+00:00",
  "sources": [
    {"source": "Starbucks storefront", "brand": "Starbucks", "status": "ok", "count": 2},
    {"source": "Blue Tokai storefront", "brand": "Blue Tokai", "status": "unavailable", "count": 0}
  ],
  "findings": [{
    "signal_id": "live-sample0001", "brand": "Starbucks", "source": "Starbucks storefront", "source_type": "brand_site",
    "evidence_url": "https://www.starbucks.com/", "evidence_text": "Sample promotion: bonus stars on festive drinks.",
    "text_kind": "source_excerpt", "captured_at": "2026-12-10T07:00:00+00:00", "offer_start": null, "offer_end": null,
    "verified_markets": [], "status": "watch", "details": {},
    "trigger_mapping": {"id": "T28", "name": "Points or stars multiplier", "status": "possible_match", "basis": "Points bonus with a festival reference.", "verification_needed": ["offer_dates", "eligible_markets", "evidence_tier"]},
    "action_preview": [{"role": "default", "action_id": "A06", "name": "Sample reward offer"}]
  }]
}
```

Use the same shape for other samples. Keep every sample visibly labelled "Sample data" in the UI.

## 9. Visual design

- Clean, calm, enterprise dashboard. Warm neutral background, dark-brown or espresso text, one accent colour for primary actions. Not a marketing site.
- Typography: a readable sans-serif. Numbers use tabular figures.
- Status colours are supported by text and icons: Recommend (green), Monitor (grey), Monitor · needs data (amber), Watch (blue), Blocked (red). Pass WCAG AA contrast.
- Desktop-first, responsive down to tablet. Tables become stacked cards on mobile.
- Keyboard accessible: all buttons, tabs and filters reachable by keyboard, visible focus rings, `aria-live` regions for status messages (replay running, scan finished, review saved).
- Show IST times as `dd MMM yyyy, HH:mm IST`.

## 10. Quality bar and acceptance checklist

Before you finish, verify each item:

1. Every route in section 3 renders with real data from the API, and with sample data in mock mode.
2. No cost, eligibility, or trigger decision is computed in the frontend. Only display and formatting.
3. Monitor decisions never say "Recommend". Monitor with `needs_data` shows the amber label.
4. Every rejected candidate shows its checks.
5. Approve, Reject, and Request changes work once per review. The second attempt shows the 409 message. Rejection requires a reason.
6. Manual signals show "Provisional" and "unverified" until a reviewer acts. They never show Recommend without approval.
7. Live findings show Watch and never a campaign decision. Comparisons show "Conditional estimate".
8. Empty states, loading skeletons, and error banners exist for every list and every request.
9. Cultural events show restricted events with no action options, and show the guardrail reasons.
10. The app works with `VITE_NXT24_API_URL` pointing at a deployed HTTPS backend, and with mock mode on.
11. No secrets, no hard-coded API keys, and no personal data in logs.
12. Unit tests for the formatters (INR, IST dates, provenance labels) and for the API error parser.

## 11. Out of scope for this build

- User accounts and login. Reviewer name is typed, not authenticated.
- Real campaign publishing or launching. The app records decisions only.
- Editing the workbook or the playbook.
- Any change to the backend. If an endpoint or field is missing, show a clear placeholder and list the gap in a `TODO.md` file in the project root.
