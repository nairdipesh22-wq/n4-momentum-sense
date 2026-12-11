"""HTTP adapter for the recommendation service and frontend integration."""

import os
from secrets import compare_digest
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .agent import Selector
from .display import display_name, replay_signal_description, replay_signal_name
from .live_sources import run_live_watch
from .playbook import action_item, action_points, resolve_playbook
from .reference import overview_reference
from .trending import map_trending_signals, read_search_trends, summarize_trending_scan
from .live_comparison import annotate_live_findings, build_live_comparison
from .dataset import read_pack
from .demo_scenario import run_eligible_demo
from .cultural_events import cultural_calendar, cultural_event_inputs
from .workflow import configured_recommendation_graph
from .pipeline import IST, run_replay
from .insights import configured_focus_selector, ranked_facts, summarize_rank
from .manual_signals import ManualSignalInput, analyze_manual, list_signals, load_signal, save_signal
from .reviews import FeedbackInput, ReviewInput, apply_review, list_history, open_action_reviews, register_decision
from .store import history_entry, store_from_env
from .schemas import RecommendationInput, RecommendationOutput  # noqa: F401 (re-exported)


class ReplayInput(BaseModel):
    as_of: datetime = datetime(2026, 12, 10, 7, tzinfo=IST)
    planning_audience: int = Field(default=1000, ge=1, le=1200000)


def create_app(selector: Selector | None = None, insight_selector=None) -> FastAPI:
    workflow = configured_recommendation_graph(selector)
    insight_selector = insight_selector or configured_focus_selector()
    app = FastAPI(title="NXT24 Recommendation", version="1.0.0")
    origins = [
        origin.strip()
        for origin in os.getenv("RECOMMENDATION_FRONTEND_ORIGINS", "").split(",")
        if origin.strip()
    ]
    if origins:
        app.add_middleware(
            CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"],
            allow_headers=["Content-Type", "Authorization"],
        )

    @app.get("/", include_in_schema=False)
    def root() -> RedirectResponse:
        return RedirectResponse(url="/docs")

    web = Path(__file__).resolve().parents[1] / "web"
    dataset_root = Path(os.getenv("NXT24_DATASET_DIR", str(Path.home() / "Downloads" / "OneDrive_1_12-10-2026")))
    store = store_from_env()
    app.mount("/assets", StaticFiles(directory=web), name="dashboard_assets")

    @app.get("/dashboard/cultural-events", include_in_schema=False)
    @app.get("/dashboard/signals", include_in_schema=False)
    @app.get("/dashboard/live", include_in_schema=False)
    @app.get("/dashboard/analytics", include_in_schema=False)
    @app.get("/dashboard", include_in_schema=False)
    def dashboard():
        return FileResponse(web / "index.html", headers={"Cache-Control": "no-cache"})

    @app.get("/api/posters/{poster_id}", include_in_schema=False)
    def poster(poster_id: str):
        if len(poster_id) != 6 or not poster_id.startswith("PST-") or not poster_id[4:].isascii() or not poster_id[4:].isdigit():
            raise HTTPException(404, "Poster not found")
        file = dataset_root / "02 Competitor information and sample signals" / "Posters" / f"{poster_id}_photo.jpg"
        if not file.is_file():
            raise HTTPException(404, "Poster not found")
        return FileResponse(file, media_type="image/jpeg")

    @app.post("/api/replay")
    def replay(packet: ReplayInput):
        if packet.as_of.utcoffset() is None:
            raise HTTPException(422, "Supply a time zone offset for as_of")
        try:
            return run_replay(dataset_root, store, packet.as_of.astimezone(IST),
                              packet.planning_audience, selector)
        except FileNotFoundError as error:
            raise HTTPException(503, "Dataset workbook missing. Set NXT24_DATASET_DIR.") from error

    @app.post("/api/demo/eligible-recommendation")
    def eligible_demo():
        try:
            return run_eligible_demo(dataset_root, store)
        except FileNotFoundError as error:
            raise HTTPException(503, "Dataset workbook missing. Set NXT24_DATASET_DIR.") from error
        except LookupError as error:
            raise HTTPException(404, str(error)) from error

    @app.get("/api/runs/latest")
    def latest_run():
        run = store.latest_run()
        if run is None:
            raise HTTPException(404, "No saved replay yet")
        return run

    @app.get("/api/insights/config")
    def insight_config():
        return {"model_available": insight_selector is not None}

    @app.post("/api/runs/{run_id}/trigger-insight")
    def trigger_insight(run_id: str, channel: Literal["", "Emails", "SMS", "WhatsApp"] = ""):
        replay = store.get_run(run_id)
        if replay is None:
            raise HTTPException(404, "Replay run not found.")
        facts = ranked_facts(replay, channel, replay.get("trigger_labels", {}))
        return summarize_rank(facts, insight_selector)

    def add_live_trigger_mappings(scan):
        if all(
            "trigger_mapping" in finding and "action_preview" in finding
            and all("cost" in action for action in finding["action_preview"])
            for finding in scan["findings"]
        ):
            return scan
        try:
            sheets, _, _ = read_pack(dataset_root)
            return annotate_live_findings(scan, sheets)
        except FileNotFoundError:
            return {**scan, "trigger_mapping_status": "workbook_unavailable"}

    def add_trending_mappings(snapshot):
        try:
            sheets, _, _ = read_pack(dataset_root)
        except FileNotFoundError:
            return {**snapshot, "trigger_mapping_status": "workbook_unavailable"}
        return map_trending_signals(snapshot, sheets)

    trending_cache_key = "search-trends:google:IN:cafe:v2"

    def trending_scan_day(snapshot):
        return datetime.fromisoformat(snapshot["captured_at"]).astimezone(IST).date()

    @app.get("/api/trending/history")
    def trending_history():
        today = datetime.now(IST).date()
        latest = store.cache_get(trending_cache_key)
        latest_day = trending_scan_day(latest) if latest else None
        rows = []
        for offset in range(13, -1, -1):
            day = today - timedelta(days=offset)
            snapshot = latest if day == latest_day else store.cache_get(f"{trending_cache_key}:day:{day}")
            if snapshot:
                rows.append(summarize_trending_scan(snapshot, day.isoformat()))
        return {"days": rows}

    @app.post("/api/trending")
    def refresh_trending():
        try:
            snapshot = read_search_trends()
        except (OSError, ValueError) as error:
            raise HTTPException(502, "Google search trends and keyword news are temporarily unavailable.") from error
        store.cache_put(f"{trending_cache_key}:day:{trending_scan_day(snapshot)}", snapshot)
        store.cache_put(trending_cache_key, snapshot)
        return add_trending_mappings(snapshot)

    @app.get("/api/trending/latest")
    def latest_trending():
        snapshot = store.cache_get(trending_cache_key)
        return add_trending_mappings(snapshot) if snapshot else refresh_trending()

    @app.post("/api/live-watch")
    def live_watch():
        scan = add_live_trigger_mappings(run_live_watch())
        store.save_live_scan(scan)
        return scan

    @app.get("/api/live-watch/latest")
    def latest_live_watch():
        scan = store.latest_live_scan()
        if scan is None:
            raise HTTPException(404, "No live scan yet")
        return add_live_trigger_mappings(scan)

    def live_finding(signal_id: str):
        scan = latest_live_watch()
        finding = next((item for item in scan["findings"] if item["signal_id"] == signal_id), None)
        if finding is None:
            raise HTTPException(404, "Finding is absent from the latest scan. Refresh Live Watch.")
        return finding

    def open_monitoring_review(source: str, signal_id: str, trigger_id: str | None, name: str, points=(), description=None):
        decision = {
            "event_id": signal_id,
            "action_points": list(points),
            "signal_name": display_name(name),
            "signal_description": display_name(description or name),
            "trigger_id": trigger_id or "UNMATCHED",
            "action_id": "A00",
            "status": "monitor",
            "total_cost_inr": 0,
            "evidence_ids": [signal_id],
        }
        review_id = register_decision(store, decision, {"source": source, "signal_id": signal_id})
        return {"review_id": review_id}

    def trending_finding(signal_id: str):
        snapshot = latest_trending()
        if snapshot.get("trigger_mapping_status") == "workbook_unavailable":
            raise HTTPException(503, "Company workbook missing. Set NXT24_DATASET_DIR.")
        result = next((item for item in snapshot["items"] if item.get("signal_id") == signal_id), None)
        if result is None:
            raise HTTPException(404, "This signal is no longer in the latest Trending scan.")
        return result

    @app.post("/api/trending/{signal_id}/review")
    def open_trending_review(signal_id: str, audience: Annotated[int, Query(ge=1, le=1200000)] = 1000):
        item = trending_finding(signal_id)
        return open_monitoring_review("trending", signal_id, item["trigger_mapping"]["id"], item["title"],
                                      action_points(item.get("action_preview", []) if audience == 1000 else
                                                    compare_trending_finding(signal_id, audience)["action_items"]),
                                      description=(item.get("trigger_mapping") or {}).get("basis"))

    @app.get("/api/trending/{signal_id}/comparison")
    def compare_trending_finding(signal_id: str, audience: Annotated[int, Query(ge=1, le=1200000)] = 1000):
        item = trending_finding(signal_id)
        mapping = item["trigger_mapping"]
        try:
            sheets, _, _ = read_pack(dataset_root)
        except FileNotFoundError as error:
            raise HTTPException(503, "Company workbook missing. Set NXT24_DATASET_DIR.") from error
        _, options = resolve_playbook(sheets, mapping["id"])
        return {
            "action_items": [action_item(role, action, audience, "conditional") for role, action in options],
            "requirements": [mapping.get("verification_note") or "Verify the source, dates, and eligible markets."],
            "guardrails": [],
        }

    @app.post("/api/live-watch/{signal_id}/review")
    def open_live_review(signal_id: str, audience: Annotated[int, Query(ge=1, le=1200000)] = 1000):
        finding = live_finding(signal_id)
        return open_monitoring_review("live_watch", signal_id, (finding.get("trigger_mapping") or {}).get("id"),
                                      f"{finding['brand']} · {finding['evidence_text']}",
                                      action_points(finding.get("action_preview", []) if audience == 1000 else
                                                    compare_live_finding(signal_id, audience)["action_items"]),
                                      description=finding["evidence_text"])

    @app.get("/api/live-watch/{signal_id}/comparison")
    def compare_live_finding(signal_id: str, audience: Annotated[int, Query(ge=1, le=1200000)] = 1000):
        finding = live_finding(signal_id)
        try:
            sheets, _, _ = read_pack(dataset_root)
            return build_live_comparison(finding, sheets, audience)
        except FileNotFoundError as error:
            raise HTTPException(503, "Company workbook missing. Set NXT24_DATASET_DIR.") from error

    @app.post("/api/cultural-events/{event_id}/review")
    def open_cultural_review(event_id: str, audience: Annotated[int, Query(ge=1, le=1200000)] = 1000):
        try:
            sheets, _, _ = read_pack(dataset_root)
        except FileNotFoundError as error:
            raise HTTPException(503, "Company workbook missing. Set NXT24_DATASET_DIR.") from error
        event = next((item for item in cultural_event_inputs(sheets) if item["id"] == event_id), None)
        if event is None:
            raise HTTPException(404, "Cultural event not found.")
        calendar = cultural_calendar(sheets, None, date.fromisoformat(event["start"]), 1, "", audience)
        scoped_event = next(item for item in calendar["events"] if item["id"] == event_id)
        trigger = scoped_event["trigger"]
        return open_monitoring_review("cultural_event", event_id, trigger["id"] if trigger else None, event["name"],
                                      action_points(scoped_event["action_items"]),
                                      description=f"{event['name']} · {event['start']} to {event['end']} · " +
                                      (", ".join(event["markets"]) or "Markets unspecified"))

    @app.get("/api/cultural-events")
    def cultural_events(
        as_of: date = date(2026, 12, 10),
        days: Annotated[int, Query(ge=1, le=120)] = 45,
        market: str = "",
        audience: Annotated[int, Query(ge=1, le=1200000)] = 1000,
    ):
        try:
            sheets, _, _ = read_pack(dataset_root)
        except FileNotFoundError as error:
            raise HTTPException(503, "Company workbook missing. Set NXT24_DATASET_DIR.") from error
        try:
            scan = latest_live_watch()
        except HTTPException as error:
            if error.status_code != 404:
                raise
            scan = None
        return cultural_calendar(sheets, scan, as_of, days, market, audience)

    @app.get("/api/workbook/reference")
    def workbook_reference():
        try:
            sheets, _, _ = read_pack(dataset_root)
        except FileNotFoundError as error:
            raise HTTPException(503, "Company workbook missing. Set NXT24_DATASET_DIR.") from error
        return overview_reference(sheets)

    @app.get("/api/manual-signals")
    def manual_signals():
        return {"signals": list_signals(store)}

    @app.post("/api/manual-signals", status_code=201)
    def add_manual_signal(packet: ManualSignalInput):
        return save_signal(store, packet)

    @app.get("/api/manual-signals/{signal_id}")
    def manual_signal(signal_id: str):
        try:
            return load_signal(store, signal_id)
        except LookupError as error:
            raise HTTPException(404, str(error)) from error

    @app.post("/api/manual-signals/{signal_id}/review")
    def open_manual_review(signal_id: str):
        signal = manual_signal(signal_id)
        analysis = signal.get("analysis") or {}
        if analysis.get("review_id"):
            return {"review_id": analysis["review_id"]}
        return open_monitoring_review("manual_signal_intake", signal_id, None, signal["title"],
                                      action_points(analysis.get("action_items", [])), description=signal.get("description"))

    @app.post("/api/manual-signals/{signal_id}/analyze")
    def analyze_manual_signal(signal_id: str, packet: ReplayInput):
        if packet.as_of.utcoffset() is None:
            raise HTTPException(422, "Supply a time zone offset for as_of")
        try:
            sheets, _, _ = read_pack(dataset_root)
            return analyze_manual(store, signal_id, sheets, workflow, packet.as_of.astimezone(IST),
                                  packet.planning_audience)
        except LookupError as error:
            raise HTTPException(404, str(error)) from error
        except FileNotFoundError as error:
            raise HTTPException(503, "Dataset workbook missing. Set NXT24_DATASET_DIR.") from error

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "store": store.name}

    def review_response(review_id: str, **values):
        try:
            return apply_review(store, review_id, **values)
        except LookupError as error:
            raise HTTPException(404, str(error)) from error
        except ValueError as error:
            raise HTTPException(409, str(error)) from error

    def signal_details_for(event_id: str, sources: dict) -> tuple[str | None, str | None]:
        """Recover descriptions from still-available source records on older reviews."""
        if event_id.startswith("MAN-"):
            try:
                signal = load_signal(store, event_id)
            except LookupError:
                return None, None
            return signal["title"], signal.get("description") or signal.get("evidence_excerpt")
        if event_id.startswith("live-"):
            if "live" not in sources:
                sources["live"] = (store.latest_live_scan() or {}).get("findings", [])
            finding = next((item for item in sources["live"] if item["signal_id"] == event_id), None)
            if not finding:
                return None, None
            title = (finding.get("details") or {}).get("product_title") or finding["evidence_text"]
            return f"{finding['brand']} · {title}", finding["evidence_text"]
        if event_id.startswith("trend-"):
            if "trending" not in sources:
                today = datetime.now(IST).date()
                sources["trending"] = [store.cache_get(trending_cache_key)] + [
                    store.cache_get(f"{trending_cache_key}:day:{today - timedelta(days=offset)}") for offset in range(14)
                ]
            for snapshot in filter(None, sources["trending"]):
                item = next((row for row in snapshot.get("items", []) if row.get("signal_id") == event_id), None)
                if item:
                    return item["title"], (item.get("trigger_mapping") or {}).get("basis") or item["title"]
            return None, None
        if "/" in event_id:
            if "replay" not in sources:
                sources["replay"] = (store.latest_run() or {}).get("events", [])
            event = next((row for row in sources["replay"] if row["decision"]["event_id"] == event_id), None)
            return (replay_signal_name(event), replay_signal_description(event)) if event else (None, None)
        if "cultural" not in sources:
            try:
                sheets, _, _ = read_pack(dataset_root)
                sources["cultural"] = cultural_event_inputs(sheets)
            except FileNotFoundError:
                sources["cultural"] = []
        event = next((row for row in sources["cultural"] if row["id"] == event_id), None)
        if not event:
            return None, None
        markets = ", ".join(event["markets"]) or "Markets unspecified"
        return event["name"], f"{event['name']} · {event['start']} to {event['end']} · {markets}"

    @app.get("/api/decision-history")
    def decision_history(
        kind: Literal["all", "review", "feedback"] = "all",
        limit: Annotated[int, Query(ge=1, le=100)] = 20,
        offset: Annotated[int, Query(ge=0)] = 0,
    ):
        history = list_history(store, kind=kind, limit=limit, offset=offset)
        known = {entry["review_id"] for entry in history["entries"] if entry["kind"] == "review"}
        related = {}
        sources = {}
        for entry in history["entries"]:
            is_action = entry.get("review_scope") == "action_option"
            if is_action and not entry.get("action_group_id"):
                metadata = store.cache_get(f"action-review-display:{entry['review_id']}")
                if metadata:
                    entry.update(metadata)
            if not entry.get("signal_name") or not entry.get("signal_description"):
                name, description = signal_details_for(entry["event_id"], sources)
                entry["signal_name"] = entry.get("signal_name") or display_name(name) or None
                entry["signal_description"] = entry.get("signal_description") or display_name(description) or None
            if not is_action:
                continue
            if entry["kind"] != "review":
                continue
            for sibling_id in entry["action_review_ids"]:
                if sibling_id in known:
                    continue
                known.add(sibling_id)
                try:
                    sibling = store.get_review(sibling_id)
                except LookupError:
                    continue
                if sibling["status"] == "pending" or not sibling["reviewed_at"]:
                    continue
                row = history_entry("review", sibling_id, sibling["decision"], sibling["reviewed_at"],
                                    sibling["status"], sibling["reviewer"], sibling["reason"])
                row.update({key: entry.get(key) for key in ("action_group_id", "signal_description", "signal_name")})
                related[sibling_id] = row
        history["related_action_entries"] = list(related.values())
        return history

    @app.post("/api/reviews/{review_id}/actions")
    def prepare_action_reviews(review_id: str):
        parent = review_response(review_id)
        decision = parent["decision"]
        if decision.get("review_scope") == "action_option":
            raise HTTPException(409, "Action option reviews do not contain further options.")
        points = decision.get("action_points")
        if not points:
            event_id = decision["event_id"]
            if event_id.startswith("MAN-"):
                try:
                    event = load_signal(store, event_id).get("analysis") or {}
                except LookupError:
                    event = {}
            else:
                run = store.latest_run() or {}
                event = next((row for row in run.get("events", []) if row["review_id"] == review_id), {})
            points = action_points(event.get("action_items", [])) if event.get("review_id") == review_id else []
        if not decision.get("signal_description"):
            event_id = decision["event_id"]
            if event_id.startswith("MAN-"):
                try:
                    signal = load_signal(store, event_id)
                    decision["signal_description"] = display_name(signal.get("description") or signal.get("evidence_excerpt"))
                except LookupError:
                    pass
            else:
                run = store.latest_run() or {}
                event = next((row for row in run.get("events", []) if row["review_id"] == review_id), None)
                if event:
                    decision["signal_description"] = replay_signal_description(event)
        return {"actions": open_action_reviews(store, parent, points)}

    @app.get("/api/reviews/{review_id}")
    def get_review(review_id: str):
        return review_response(review_id)

    @app.post("/api/reviews/{review_id}/decision")
    def record_review(review_id: str, review: ReviewInput):
        return review_response(review_id, review=review)

    @app.post("/api/reviews/{review_id}/feedback")
    def record_feedback(review_id: str, feedback: FeedbackInput):
        return review_response(review_id, feedback=feedback)

    @app.post("/api/recommendations/evaluate", response_model=RecommendationOutput)
    def evaluate(packet: RecommendationInput, request: Request, authorization: Annotated[str | None, Header()] = None) -> dict:
        token = os.getenv("NXT24_EVALUATOR_TOKEN", "")
        if token:
            if not authorization or not compare_digest(authorization.encode(), f"Bearer {token}".encode()):
                raise HTTPException(401, "Evaluator credentials required.", headers={"WWW-Authenticate": "Bearer"})
        elif store.name != "sqlite" or (request.client and request.client.host not in {"127.0.0.1", "::1", "testclient"}):
            raise HTTPException(403, "Evaluator access is disabled without NXT24_EVALUATOR_TOKEN.")
        try:
            data = packet.model_dump()
            decision = workflow.invoke({"recommendation_input": data})["recommendation"]
            decision["review_id"] = register_decision(store, decision, {
                "source": "evaluated_packet", "input": data,
            })
            return decision
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error

    return app


app = create_app()
