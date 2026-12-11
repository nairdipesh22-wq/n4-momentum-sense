"""A fixed, isolated hackathon scenario with simulated first-party eligibility."""

from dataclasses import asdict
from datetime import datetime

from .dataset import read_pack
from .display import replay_signal_description, replay_signal_name
from .playbook import action_points
from .pipeline import IST, CachedGraph, SimulatedEligibility, evaluate_event
from .reviews import register_decision
from .workflow import configured_recommendation_graph, engine_identity

DEMO_AUDIENCE = 1000
DEMO_ELIGIBILITY = SimulatedEligibility(
    consented_recipients=DEMO_AUDIENCE,
    recipients_with_frequency_headroom=DEMO_AUDIENCE,
    incremental_visits_pct=5,
    overlapping_campaign=False,
)


def run_eligible_demo(root, store):
    sheets, groups, _ = read_pack(root)
    key = ("Starbucks India", "SB01")
    rows = groups.get(key)
    if not rows:
        raise LookupError("The SB01 demonstration requires the original workbook evidence.")
    as_of = datetime(2026, 12, 10, 7, tzinfo=IST)
    visible = [row for row in rows if datetime.fromisoformat(row["received_at"]) <= as_of]
    if not visible:
        raise LookupError("No SB01 observations are visible on the demo scenario date.")
    # Same engine as replay (AgentCore by default), so the demo also gets the AI note and its
    # return-on-investment summary; cached like replay notes, so repeat demos are instant.
    graph = CachedGraph(configured_recommendation_graph(None), store, engine_identity())
    event = evaluate_event(*key, visible, as_of, sheets, graph, DEMO_AUDIENCE,
                           simulated_eligibility=DEMO_ELIGIBILITY)
    event["decision"]["event_id"] = "SIMULATED/" + event["decision"]["event_id"]
    event["review_id"] = register_decision(store, {**event["decision"], "signal_name": replay_signal_name(event), "signal_description": replay_signal_description(event),
        "action_points": action_points(event["action_items"])}, {
        "source": "simulated_eligibility_demo", "as_of": as_of.isoformat(),
        "audience": DEMO_AUDIENCE, "eligibility": asdict(DEMO_ELIGIBILITY),
    })
    return {"event": event, "planning_audience": DEMO_AUDIENCE, "eligibility": asdict(DEMO_ELIGIBILITY)}
