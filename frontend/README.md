# Momentum Sense frontend

The React frontend uses the layout, typography and espresso, ivory and caramel theme supplied in the Momentum Sense archive. It connects to the existing Nxt24 FastAPI application through the Vite proxy. The backend and its legacy dashboard remain in their original locations.

## Run locally

Start the backend from the Nxt24 project root with its Python environment active.

```sh
python3 -m uvicorn recommendation.api:app --host 127.0.0.1 --port 8088
```

In another terminal, from the same project root, use Node 24.

```sh
npm --prefix frontend ci
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open `http://127.0.0.1:5173`. Vite forwards API calls to port 8088. If the backend is already running there, use the existing process. Set `NXT24_PROXY_TARGET` when starting Vite to point at a different backend. For a static deployment, serve the frontend with SPA history fallback and proxy `/api`, `/health`, `/docs` and `/openapi.json` to the backend on the same origin. Build with `npm --prefix frontend run build`.

## Data and persistence

| Screen | Source |
| --- | --- |
| Overview and Signals | Latest backend workbook replay, source evidence and poster files. The UI also reads bundled competitor metadata, budget and calendar references. |
| Decision Studio | Replay API, server-selected action, costed playbook options, evidence, guardrails, trigger insights, and persisted review and feedback. |
| Live Watch | Latest saved scan or a new public-source scan. Trigger matches and playbook comparisons are conditional. |
| Manual Signals | Save and reopen signals, run backend analysis and record reviews and feedback. |
| Cultural Events | Backend calendar, filters, countdown, competitor overlap and conditional options. |
| History and Learning | Saved backend review and feedback records. |
| Drafts | Browser-local sample draft, copy validation and approval simulation. The existing backend has no campaign draft endpoints. |

The upstream recommendation-packet endpoint is available in the backend API reference at `http://127.0.0.1:5173/docs`. It accepts costed and checked inputs from the pipeline. Review and feedback go to the backend store: DynamoDB + S3 on AWS by default, or a local SQLite file with `NXT24_STORE=sqlite` and `NXT24_RUN_DB`. The existing backend reads workbook and poster files from `NXT24_DATASET_DIR` or its configured default.

Run with `VITE_NXT24_MOCK=true` to use the archive’s original sample workflow. Connected mode is the default.

## Hackathon walkthrough

Set `NXT24_DATASET_DIR` to the directory containing the three workbook files and posters, and `NXT24_TRIGGER_MAP` to the trigger-mapping workbook for the replay. Start the local API with `RECOMMENDATION_ENGINE=local` and use the frontend Vite proxy. **Decision Studio → Run eligible demo** uses the genuine SB01 workbook observations and clearly labeled simulated consent, frequency, overlap and capacity inputs. It has a separate review ID and does not replace the latest ordinary replay. With the supplied workbook, the simulated scenario proposes A06 at ₹63,350 for Loyalty Marketing Manager review. Use the ordinary SB01 replay to show A00 when first-party data is unavailable.

For a shared deployment, set `NXT24_EVALUATOR_TOKEN` on the API and send it as a bearer credential from the trusted upstream service. The browser dashboard does not need that credential. The low-level packet endpoint remains available on a loopback SQLite API for local development. Configure the hosting gateway to authenticate users before exposing review-writing routes to a shared audience. The demo workspace label and reviewer text are not authenticated identity.
