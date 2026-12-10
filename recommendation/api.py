"""HTTP adapter for the recommendation service and frontend integration."""

import os
from datetime import date, datetime
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .agent import Selector
from .live_sources import run_live_watch
from .live_comparison import annotate_live_findings, build_live_comparison
from .dataset import read_pack
from .cultural_events import cultural_calendar
from .workflow import configured_recommendation_graph
from .pipeline import IST, run_replay
from .insights import configured_focus_selector, ranked_facts, summarize_rank
from .manual_signals import ManualSignalInput, analyze_manual, list_signals, load_signal, save_signal
from .reviews import FeedbackInput, ReviewInput, apply_review, list_history, register_decision
from .store import store_from_env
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
            CORSMiddleware, allow_origins=origins, allow_methods=["POST"],
            allow_headers=["Content-Type"],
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
            for finding in scan["findings"]
        ):
            return scan
        try:
            sheets, _, _ = read_pack(dataset_root)
            return annotate_live_findings(scan, sheets)
        except FileNotFoundError:
            return {**scan, "trigger_mapping_status": "workbook_unavailable"}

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

    @app.get("/api/live-watch/{signal_id}/comparison")
    def compare_live_finding(signal_id: str, audience: Annotated[int, Query(ge=1, le=1200000)] = 1000):
        scan = latest_live_watch()
        finding = next((item for item in scan["findings"] if item["signal_id"] == signal_id), None)
        if finding is None:
            raise HTTPException(404, "Finding is absent from the latest scan. Refresh Live Watch.")
        try:
            sheets, _, _ = read_pack(dataset_root)
            return build_live_comparison(finding, sheets, audience)
        except FileNotFoundError as error:
            raise HTTPException(503, "Company workbook missing. Set NXT24_DATASET_DIR.") from error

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

    @app.get("/api/decision-history")
    def decision_history(
        kind: Literal["all", "review", "feedback"] = "all",
        limit: Annotated[int, Query(ge=1, le=100)] = 20,
        offset: Annotated[int, Query(ge=0)] = 0,
    ):
        return list_history(store, kind=kind, limit=limit, offset=offset)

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
    def evaluate(packet: RecommendationInput) -> dict:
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
