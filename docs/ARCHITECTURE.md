# Nxt24 (Momentum Sense) · Architecture

Written for: engineers joining the Nxt24 recommendation project and reviewers who need to see how the pieces fit.

All diagrams are [Mermaid](https://mermaid.js.org/). They render on GitHub, in VS Code with a Mermaid preview extension, and in most Markdown viewers.

---

## 1. Purpose in one paragraph

Momentum Sense watches competitor loyalty promotions for **Roast Republic** and turns them into a single, auditable decision per offer: run one of the company's playbook actions, or **A00 · Monitor**. Two intake paths feed the same decision engine:

- **Workbook replay**: historical competitor messages (email, SMS, WhatsApp) and poster assets from the supplied Excel pack, replayed "as of" a date.
- **Live Watch**: public storefront, deal-site and social feeds scanned on demand. Findings stay at **Watch** and never reach costing or the recommendation engine.

The engine never invents costs or eligibility. Those come from the company workbook and upstream rules. The engine chooses among them and explains the choice.

---

## 2. System context

Who and what the system talks to.

```mermaid
flowchart LR
    marketer(["Marketing analyst<br/>(browser)"])
    approver(["Approver<br/>(required_approver)"])
    downstream["Team's Decide stage<br/>(upstream rules + costing)"]
    llm["Team's LangChain chat model<br/>(optional selector)"]

    subgraph nxt24 ["Nxt24 · Momentum Sense"]
        core["Recommendation service<br/>FastAPI + LangGraph"]
    end

    workbooks[("Company + competitor<br/>Excel workbooks<br/>+ poster photos")]
    trigmap[("Link_Trigger workbook<br/>(signal → trigger map)")]
    public[("Public web<br/>storefronts, deal sites,<br/>Bluesky, Mastodon")]

    marketer -->|"runs replay, Live Watch,<br/>comparisons"| core
    core -->|"reads"| workbooks
    core -->|"reads, optional"| trigmap
    core -->|"fetches, read-only"| public
    downstream -->|"pre-costed, rule-checked packet"| core
    core -->|"decision + approval handoff"| approver
    core -.->|"structured choice<br/>among allowed candidates"| llm
```

**Key boundary:** the upstream Decide stage owns eligibility and INR costs. This service trusts them. In a deployed integration, the packet should stay server-side and only the resulting decision should reach the browser (see [README](../README.md)).

---

## 3. Container and component view

```mermaid
flowchart TB
    subgraph browser ["Browser · web/"]
        page["index.html + style.css"]
        appjs["app.js<br/>replay, Live Watch, charts,<br/>offer list, decision brief"]
        mjs["trends.mjs · trigger-rank.mjs<br/>pure chart helpers"]
        page --- appjs
        appjs --- mjs
    end

    subgraph api ["HTTP adapter · recommendation/api.py"]
        routes["create_app(selector)<br/>routes + pydantic schemas"]
        dash["GET /dashboard · /docs · /health"]
    end

    subgraph orchestration ["Orchestration"]
        pipeline["pipeline.py<br/>run_replay · evaluate_event<br/>offer_window · detect_trigger"]
        replaycli["replay.py + __main__.py<br/>CLI entry points<br/>(scheduled replay, packet check)"]
        wf["workflow.py<br/>LangGraph StateGraph<br/>one node: select_recommendation"]
    end

    subgraph decision ["Decision engine"]
        agent["agent.py<br/>decide() · recommendation_node()<br/>validates candidates, applies priority,<br/>calls selector with fallback"]
        model["model.py<br/>build_model_selector(chat_model)<br/>structured output adapter"]
    end

    subgraph intake ["Intake and reference data"]
        dataset["dataset.py<br/>read_pack()<br/>sheets + message groups + photos"]
        trigmap["trigger_mapping.py<br/>exact-ID + text validation"]
        playbook["playbook.py<br/>resolve_playbook()<br/>estimate() · action_item()"]
        live["live_sources.py<br/>run_live_watch()<br/>7 parallel public sources"]
        livecmp["live_comparison.py<br/>infer_trigger() · annotate<br/>build_live_comparison()"]
    end

    subgraph storage ["Storage"]
        sqlite[("runtime/nxt24.sqlite3<br/>runs · live_watch_latest")]
        xlsx[("Workbook pack<br/>3 xlsx + Posters/*.jpg")]
    end

    page -->|"fetch"| routes
    routes --> dash
    routes -->|"POST /api/replay"| pipeline
    routes -->|"POST /api/recommendations/evaluate"| wf
    routes -->|"POST /api/live-watch"| live
    routes -->|"GET comparison"| livecmp
    routes -->|"GET /api/runs/latest"| sqlite
    routes -->|"GET /api/posters/{id}"| xlsx

    replaycli --> pipeline
    pipeline --> dataset
    pipeline --> trigmap
    pipeline --> playbook
    pipeline --> wf
    wf --> agent
    agent -.->|"selector(context)"| model
    livecmp --> playbook
    livecmp --> dataset
    routes -->|"annotate findings"| livecmp
    dataset --> xlsx
    trigmap --> xlsx
    pipeline -->|"INSERT run JSON"| sqlite
    routes -->|"upsert latest scan"| sqlite
```

| Module | Responsibility | Depends on |
|---|---|---|
| `web/app.js` | Renders replay evidence, decision brief, trend and trigger charts, Live Watch | HTTP API only |
| `api.py` | Request validation (422 on malformed packets), routing, CORS, SQLite persistence for live scans | pipeline, agent, live_sources, live_comparison, dataset |
| `pipeline.py` | Ingests the pack, maps triggers, evaluates each offer, builds candidate packets, persists the run | dataset, trigger_mapping, playbook, workflow |
| `agent.py` | Pure decision logic: validates candidates, chooses by priority or selector, builds justification | none (pure Python) |
| `workflow.py` | Wraps `decide()` as a LangGraph node so a parent team graph can embed it | agent, langgraph |
| `model.py` | Turns a team chat model into a `Selector`; normalises provider errors to `OSError` | agent, pydantic |
| `dataset.py` | Reads workbooks with `openpyxl`, groups messages by `(brand, offer_id)`, links posters | openpyxl |
| `trigger_mapping.py` | Validates the trigger workbook against the playbook and checks exact IDs and normalised text | openpyxl |
| `playbook.py` | Resolves trigger → default/alternative action, estimates cost in whole INR | Decimal |
| `live_sources.py` | Fetches and parses public sources concurrently; reports per-source failures | urllib, html.parser |
| `live_comparison.py` | Infers a *possible* trigger for a live finding; previews actions with status `conditional` | playbook |

---

## 4. Replay pipeline (workbook path)

What happens when someone clicks **Run replay** or the scheduled job runs.

```mermaid
flowchart TD
    start(["Replay request<br/>as_of (IST), planning_audience"]) --> ingest

    ingest["1 · Ingest<br/>read_pack(root)<br/>3 workbooks → sheets<br/>Emails / SMS / WhatsApp → groups"]
    ingest --> mapq{"Link_Trigger<br/>workbook configured?"}

    mapq -- yes --> mapping["2 · Validate mapping<br/>definitions equal playbook<br/>exact channel + ID + normalised text"]
    mapq -- no --> heur["2 · Heuristic only<br/>detect_trigger(text) regex<br/>T11 · T28 · T21"]
    mapping --> graphbuild
    heur --> graphbuild

    graphbuild["3 · Build decision graph<br/>build_recommendation_graph(selector)"]
    graphbuild --> each

    each{{"4 · For each (brand, offer_id)"}} --> visible["Keep observations received ≤ as_of"]
    visible --> eval["evaluate_event()<br/>see section 5"]
    eval --> each
    each -->|done| rank["5 · Rank events<br/>matched triggers first,<br/>then evidence count, then offer ID"]
    rank --> persist["6 · Persist<br/>INSERT runs(id, result JSON)<br/>WAL mode"]
    persist --> out(["Response: events, stages,<br/>counts, trigger_mapping report"])

    classDef step fill:#eef6ff,stroke:#3b6ea5,color:#0b2540
    class ingest,mapping,heur,graphbuild,rank,persist step
```

Each stage logs a `run=<id> stage=<name>` line with counts to the server console, and the same stages are returned in `stages` for the dashboard's run trace.

---

## 5. Per-offer evaluation (`evaluate_event`)

This is where the business rules are applied. Each offer becomes one *packet* with candidates, and the decision engine picks one.

```mermaid
flowchart TD
    obs["Visible messages for one offer<br/>(sorted by received_at)"] --> src["Concatenate title + body text"]
    src --> trig{"Trigger source"}
    trig -- "mapping" --> tmap["resolve_mapped_trigger()<br/>workbook assigned ID<br/>or reason it is unmatched"]
    trig -- "heuristic" --> tdet["detect_trigger()<br/>regex rules"]

    tmap --> win
    tdet --> win["offer_window()<br/>parse date range, year-aware"]
    win --> rat["Build rationale list<br/>no trigger · no metro overlap<br/>conflicting windows (T30)<br/>window ended · T28 outside 21 days"]

    rat --> pb["resolve_playbook(trigger)<br/>default + alternative actions"]
    pb --> gate{"Any rationale?"}

    gate -- "yes" --> nev["Actions marked not_evaluated<br/>with rationale as checks"]
    gate -- "no" --> cost["For each action:<br/>estimate() in whole INR<br/>earliest start = max(window start, as_of + lead time)"]

    cost --> rules["Rule checks<br/>R02 budget for proposed month<br/>R10 lead time vs window<br/>R29 campaign overlap<br/>R30 December capacity guard<br/>R26 consent missing<br/>R04 send history missing"]
    rules --> cand["Candidate:<br/>blocked if hard rule fails,<br/>otherwise needs_data"]

    nev --> packet
    cand --> packet["Packet<br/>candidates + always one<br/>allowed monitor-A00 (₹0)"]
    packet --> lg["LangGraph → decide()<br/>section 6"]
    lg --> decision["Decision + action_items<br/>+ estimates + poster IDs"]

    classDef warn fill:#fff4e5,stroke:#b26a00,color:#3d2600
    class nev,rules warn
```

> **Current behaviour to be aware of.** The R26 (consent) and R04 (send history) checks are added to every campaign candidate, because the supplied pack has no consent or frequency data. So with the supplied fixture, every campaign candidate is `needs_data` or `blocked`, and the engine can only return **A00 · Monitor**. This is intentional, and the README says so, but it means the "Recommend" path is not yet exercised end-to-end.

---

## 6. Decision engine (`agent.decide`)

The recommendation boundary. It is pure Python, and the LangGraph wrapper only adds orchestration.

```mermaid
flowchart TD
    inp(["recommendation_input packet"]) --> val{"Validate<br/>unique candidate IDs<br/>valid status and role<br/>A00 ⇔ monitor role<br/>cost is whole INR ≥ 0<br/>exactly one allowed A00"}
    val -- "fails" --> err["ValueError → HTTP 422"]
    val -- "passes" --> rej["Rejected list<br/>status blocked or needs_data<br/>with their checks"]
    rej --> pri["Deterministic choice<br/>priority: default → alternative → monitor"]
    pri --> multi{"Selector present<br/>AND more than one allowed?"}

    multi -- no --> build
    multi -- yes --> ctx["Restricted context only:<br/>signal_summary, trigger_id,<br/>allowed candidates (id, action, role, cost),<br/>rejected candidates"]
    ctx --> sel["selector(context)<br/>→ candidate_id + justification"]
    sel --> ok{"Valid ID, status allowed,<br/>justification 1–1200 chars?"}
    ok -- "yes" --> aimode["selection_mode = ai"]
    ok -- "no, or OSError / timeout" --> fb["selection_mode = fallback<br/>keep deterministic choice"]
    aimode --> build
    fb --> build

    build["Build output<br/>justification: rules text<br/>if no AI reason<br/>status monitor or recommend<br/>approval_status pending or not_required"]
    build --> out(["RecommendationOutput"])
```

**Invariants the engine enforces**

- Only a candidate whose upstream status is `allowed` can be chosen. The selector cannot override an upstream block.
- Costs and checks are copied from the packet. The selector cannot change them.
- A00 is always the monitor option and always costs ₹0. Monitoring is the safe default.
- If the selector is slow, fails, or returns junk, the engine falls back to rules. The request does not fail.

---

## 7. Live Watch (public signals)

Discovery only. Findings are shown separately and are never costed.

```mermaid
sequenceDiagram
    autonumber
    actor U as Analyst (browser)
    participant UI as app.js
    participant API as api.py
    participant LS as live_sources.py
    participant Src as Public sources (7)
    participant WB as Workbooks (read_pack)
    participant LC as live_comparison.py
    participant DB as SQLite (live_watch_latest)

    U->>UI: Scan public sources
    UI->>API: POST /api/live-watch
    API->>LS: run_live_watch()
    par 7 workers, one per source
        LS->>Src: GET storefront · GrabOn · Blue Tokai JSON · Bluesky · Mastodon
        Src-->>LS: HTML or JSON, or error
        Note over LS: parse · drop non-promotions · dedupe by signal_id · cap 10
    end
    LS-->>API: {captured_at, sources[ok/unavailable], findings[]}
    API->>WB: read_pack() for sheets
    WB-->>API: sheets
    API->>LC: annotate_live_findings()
    Note over LC: infer_trigger → possible_match<br/>action_preview with status conditional
    API->>DB: upsert latest scan (id = 1)
    API-->>UI: scan with findings and per-source status
    UI-->>U: Live Trigger Ranking and finding cards

    U->>UI: Compare with Roast Republic
    UI->>API: GET /api/live-watch/{signal_id}/comparison?audience=N
    API->>DB: read latest scan
    API->>LC: build_live_comparison(finding, sheets, N)
    LC-->>API: options, guardrails, requirements,<br/>decision fixed at A00 · watch
    API-->>UI: comparison payload
```

**Why Live Watch is separate.** Offer dates, eligible markets and evidence tier are unverified for public pages. The pipeline therefore does not pass Live findings to costing or the decision engine. The comparison endpoint always returns `A00 · watch`, and lists what must be verified first.

---

## 8. Decision graph and integration contract

How the engine plugs into a larger team graph.

```mermaid
flowchart LR
    subgraph parent ["Team's parent LangGraph (their code)"]
        pre["Upstream node<br/>builds pre-costed packet"]
        cost["cost_and_rules"]
        stage["recommendation_stage<br/>= build_recommendation_graph(selector)"]
        after["Downstream<br/>(approval, notification)"]
        pre --> cost --> stage --> after
    end

    subgraph inner ["Compiled graph · workflow.py"]
        s0((START)) --> sel["select_recommendation<br/>recommendation_node"]
        sel --> e0((END))
    end

    stage -.->|"reads recommendation_input<br/>writes recommendation"| inner
    sel --> d["decide(packet, selector)"]

    subgraph sel_adapter ["Model adapter · model.py"]
        chat["team chat model"] --> so["with_structured_output(ModelChoice)"]
        so --> wrap["select(context)<br/>ValidationError → ValueError<br/>other errors → OSError"]
    end
    d -.-> wrap
```

**State contract.** The parent state must contain `recommendation_input` (packet) and `recommendation` (decision). Without a selector, the graph uses deterministic selection and still runs through LangGraph, so behaviour is identical in tests and production apart from the explanation text.

---

## 9. Data model

### 9.1 Inputs (workbooks)

```mermaid
flowchart LR
    subgraph brief ["01 Company brief · Part 1"]
        b1["1.3 Metros"]
        b2["2.14 Guardrails"]
        b3["2.15 Budget<br/>(month, remaining_inr)"]
        b4["3.2 Campaign_Calendar<br/>(name, start, end)"]
        b5["4.1 Action_Library<br/>(action_id, cost params,<br/>lead time, restrictions)"]
        b6["4.2 Triggers<br/>(trigger_id, condition,<br/>default / alternative action)"]
    end
    subgraph ref ["02 Competitor info · Part 2"]
        r1["1_Brands<br/>(brand aliases)"]
    end
    subgraph sig ["02 Competitor signals · Part 2"]
        s1["Emails<br/>email_id, body_text, subject"]
        s2["SMS<br/>sms_id, message_text"]
        s3["WhatsApp<br/>whatsapp_id, message_text"]
        s4["Posters/PST-nnnn_photo.jpg"]
    end
    s1 & s2 & s3 -->|"grouped by brand + offer_id"| groups[["Offer groups<br/>evidence rows"]]
    s4 -->|"related_poster_id"| groups
    r1 -->|"alias normalisation"| groups
```

### 9.2 Runtime storage (SQLite, WAL)

| Table | Columns | Written by | Read by |
|---|---|---|---|
| `runs` | `id TEXT PK`, `result TEXT` (full replay JSON) | `pipeline.run_replay` on success | `GET /api/runs/latest` |
| `live_watch_latest` | `id INTEGER PK` (always `1`), `result TEXT` (scan JSON) | `POST /api/live-watch` | `GET /api/live-watch/latest`, comparison endpoint |

Both tables are created lazily. Failed replays are logged and not stored.

### 9.3 Core packet and decision shapes

```mermaid
classDiagram
    class RecommendationInput {
        +str event_id
        +str trigger_id
        +str signal_summary
        +list evidence_ids
        +list candidates
    }
    class Candidate {
        +str candidate_id
        +str action_id
        +String role
        +String status
        +int total_cost_inr
        +list checks
        +str required_approver
        +str next_review_at
    }
    class RuleCheck {
        +str rule_id
        +str reason
    }
    class RecommendationOutput {
        +str candidate_id
        +str action_id
        +String status
        +String approval_status
        +int total_cost_inr
        +list rejected_candidates
        +str justification
        +String selection_mode
    }
    RecommendationInput "1" *-- "1..20" Candidate
    Candidate "1" *-- "0..40" RuleCheck
    RecommendationInput ..> RecommendationOutput : decide()
```

---

## 10. API surface

| Method | Path | Purpose | Notes |
|---|---|---|---|
| `POST` | `/api/recommendations/evaluate` | Evaluate one upstream packet | 422 on malformed packet or invariant failure |
| `POST` | `/api/replay` | Run workbook replay | Body: `as_of` (needs offset), `planning_audience` 1…1,200,000 |
| `GET` | `/api/runs/latest` | Last stored replay | 404 if none |
| `POST` | `/api/live-watch` | Scan public sources and store result | Partial source failures are reported, not raised |
| `GET` | `/api/live-watch/latest` | Last stored scan | Re-annotated with trigger mapping if needed |
| `GET` | `/api/live-watch/{signal_id}/comparison` | Preview playbook options for one finding | Decision fixed at A00 · watch |
| `GET` | `/api/posters/{poster_id}` | Serve a poster photo | Strict `PST-nnnn` pattern |
| `GET` | `/dashboard` | Dashboard UI | Static `web/index.html` |
| `GET` | `/docs`, `/openapi.json` | Swagger and schema | FastAPI default |
| `GET` | `/health` | Liveness | `{"status":"ok"}` |

Browser calls from other origins need `RECOMMENDATION_FRONTEND_ORIGINS`. Only `POST` is allowed through CORS.

---

## 11. Runtime and deployment

```mermaid
flowchart LR
    subgraph host ["Host machine or server"]
        uv["uvicorn recommendation.api:app<br/>127.0.0.1:8088"]
        cron["Scheduler (cron / CI)<br/>python -m recommendation.replay<br/>--as-of 2026-12-10T07:00:00+05:30"]
        dbf[("runtime/nxt24.sqlite3")]
        dataset[("NXT24_DATASET_DIR<br/>default ~/Downloads/OneDrive_1_12-10-2026")]
        trig[("NXT24_TRIGGER_MAP<br/>default Desktop Link_Trigger xlsx")]
    end
    cron --> dbf
    uv --> dbf
    uv --> dataset
    cron --> dataset
    uv -.-> trig
    cron -.-> trig
    browser(["Browser"]) -->|"HTTP"| uv
    uv -->|"outbound HTTPS<br/>Live Watch only"| web[("Public sources")]
```

| Setting | Purpose | Default |
|---|---|---|
| `NXT24_DATASET_DIR` | Root of the three workbooks and `Posters/` | `~/Downloads/OneDrive_1_12-10-2026` |
| `NXT24_TRIGGER_MAP` | Path to the signal-to-trigger workbook | `~/Library/CloudStorage/OneDrive-dentsu/Desktop/Link_Trigger (1).xlsx` if present |
| `NXT24_RUN_DB` | SQLite file for runs and live scans | `runtime/nxt24.sqlite3` |
| `RECOMMENDATION_FRONTEND_ORIGINS` | Comma-separated CORS origins | empty (CORS off) |

Python 3.11 is the tested runtime (`__pycache__` shows `cpython-311`). Dependencies are in `requirements.txt`: FastAPI, Pydantic v2, uvicorn, LangGraph 1.x, openpyxl.

---

## 12. Quality and tests

| Test file | Covers |
|---|---|
| `tests/test_recommendation.py` | Blocked actions leave monitor with reasons; allowed alternative keeps cost; model cannot pick blocked action or override cost; timeout falls back; duplicate IDs rejected |
| `tests/test_workflow.py` | Compiled subgraph runs inside a parent graph; configured model runs through the graph |
| `tests/test_trigger_mapping.py` | Mapping tabs join to original signal IDs; conflicting mappings require review |
| `tests/test_replay.py` | Offer range and seasonal trigger; excluded gift cards do not override festival points; cost uses midpoint and allowed media; replay timing, overlap and persistence |
| `tests/test_live_watch.py` | Sources independent with stable IDs; generic headings excluded; social tag does not over-match; API scan restored independently of replay |
| `tests/test_live_comparison.py` | Generic coupon heading gets no trigger; saved Blue Tokai finding maps to conditional workbook options |
| `tests/test_api.py` | Root redirect; monitor contract and OpenAPI; boolean cost and duplicate IDs rejected; needs_data preserved; injected selector keeps upstream cost and approval |

Run with:

```bash
python3 -m pip install -r requirements.txt httpx
python3 -m unittest discover -s tests -v
```

---

## 13. Known gaps and open decisions

These are known from reading the code. They are not blockers for the demo, but they matter for production.

1. **No consent or send-history data.** R26 and R04 always fail, so no campaign can reach `allowed` on the supplied pack. The Recommend path needs those inputs from the team.
2. **Trust in the upstream packet.** The evaluator accepts cost and eligibility as given. Production needs the packet built server-side only.
3. **Live findings are not costed.** Offer dates, markets and evidence tier are unverified. Promoting a Live finding needs a verification step that is not built yet.
4. **Hard-coded local defaults.** `api.py` and `trigger_mapping.py` default to paths under the developer's home directory. Move these to required configuration before deployment.
5. **Heuristic trigger detection.** Without the mapping workbook, `detect_trigger()` falls back to three regexes (T11, T21, T28). Only the mapping path is validated against the playbook.
6. **Scraping fragility.** Live Watch parses HTML and JSON from third-party sites. Each source is isolated and reports its own status, but selectors will need upkeep.
7. **Single-row run store.** `live_watch_latest` keeps one scan (`id = 1`), and `runs` grows without a retention policy.
8. **Cost model simplification.** `estimate()` uses the midpoint of participation ranges and adds media budget only for A05 and A08. Confirm this matches the company's costing rules.

---

## 14. Source map

| Concern | File |
|---|---|
| HTTP routes and schemas | [recommendation/api.py](../recommendation/api.py) |
| Replay pipeline | [recommendation/pipeline.py](../recommendation/pipeline.py) |
| Decision logic | [recommendation/agent.py](../recommendation/agent.py) |
| LangGraph wrapper | [recommendation/workflow.py](../recommendation/workflow.py) |
| Model selector adapter | [recommendation/model.py](../recommendation/model.py) |
| Workbook reader | [recommendation/dataset.py](../recommendation/dataset.py) |
| Trigger mapping | [recommendation/trigger_mapping.py](../recommendation/trigger_mapping.py) |
| Playbook and costing | [recommendation/playbook.py](../recommendation/playbook.py) |
| Live Watch sources | [recommendation/live_sources.py](../recommendation/live_sources.py) |
| Live comparison | [recommendation/live_comparison.py](../recommendation/live_comparison.py) |
| Dashboard | [web/app.js](../web/app.js), [web/index.html](../web/index.html) |
