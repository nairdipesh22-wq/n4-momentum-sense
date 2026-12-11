"""Recommendation boundary: action eligibility and INR costs come from upstream code."""

from collections.abc import Callable, Mapping
from typing import Any
from .display import action_role_label

Selector = Callable[[dict[str, Any]], Mapping[str, Any]]
VALID_STATUSES = {"allowed", "blocked", "needs_data"}
VALID_ROLES = {"default", "alternative", "monitor"}


def decide(packet: Mapping[str, Any], selector: Selector | None = None) -> dict[str, Any]:
    """Choose an upstream candidate and preserve its decision metadata.

    A selector receives a restricted packet and returns candidate_id and justification.
    The deterministic fallback favors an eligible default, then alternative, then A00.
    """
    candidates = packet["candidates"]
    indexed = {}
    for candidate in candidates:
        cid = candidate["candidate_id"]
        if not isinstance(cid, str) or not cid.strip() or cid in indexed:
            raise ValueError("Candidate IDs must be nonempty and unique")
        if candidate["status"] not in VALID_STATUSES or candidate["role"] not in VALID_ROLES:
            raise ValueError(f"Invalid candidate status or role: {cid}")
        if (candidate["action_id"] == "A00") != (candidate["role"] == "monitor"):
            raise ValueError("A00 must have the monitor role")
        cost = candidate["total_cost_inr"]
        if type(cost) is not int or cost < 0 or (candidate["action_id"] == "A00" and cost):
            raise ValueError(f"Invalid cost in whole INR: {cid}")
        indexed[cid] = candidate
    allowed = [c for c in candidates if c["status"] == "allowed"]
    if sum(c["action_id"] == "A00" for c in allowed) != 1:
        raise ValueError("Provide exactly one allowed A00 monitoring candidate")

    rejected = [
        {"candidate_id": c["candidate_id"], "action_id": c["action_id"],
         "status": c["status"], "checks": c.get("checks", [])}
        for c in candidates if c["status"] != "allowed"
    ]
    priority = {"default": 0, "alternative": 1, "monitor": 2}
    chosen = min(allowed, key=lambda c: priority[c["role"]])
    mode = "rules"
    justification = ""
    if selector and len(allowed) > 1:
        context = {
            "signal_summary": packet.get("signal_summary", ""),
            "trigger_id": packet["trigger_id"],
            "allowed_candidates": [
                {key: c[key] for key in ("candidate_id", "action_id", "role", "total_cost_inr")}
                | {"summary": c.get("summary", "")}
                for c in allowed
            ],
            "rejected_candidates": rejected,
        }
        try:
            proposal = selector(context)
            selected_id = proposal["candidate_id"]
            reason = proposal["justification"]
            if (
                not isinstance(selected_id, str)
                or selected_id not in indexed
                or indexed[selected_id]["status"] != "allowed"
                or not isinstance(reason, str)
                or not reason.strip()
                or len(reason) > 1200
            ):
                raise ValueError("Selector returned an invalid recommendation")
            chosen = indexed[selected_id]
            justification = reason.strip()
            mode = "ai"
        except (OSError, ValueError, TypeError, KeyError):
            mode = "fallback"

    monitor = chosen["action_id"] == "A00"
    if not justification:
        if monitor:
            reasons = [
                f"{c['action_id']} ({c['status']}): "
                + ("; ".join(f"{check['rule_id']} {check['reason']}" for check in c["checks"])
                   or "See upstream evaluation.")
                for c in rejected
            ]
            justification = "Monitor the signal. " + (
                " ".join(reasons) if reasons else "There is no eligible campaign action in the packet."
            )
        else:
            justification = (
                f"Select {chosen['action_id']}, the highest-priority eligible {action_role_label(chosen['role'])}. "
                f"The upstream estimate is ₹{chosen['total_cost_inr']:,}."
            )

    return {
        "event_id": packet["event_id"],
        "trigger_id": packet["trigger_id"],
        "candidate_id": chosen["candidate_id"],
        "action_id": chosen["action_id"],
        "status": "monitor" if monitor else "recommend",
        "approval_status": "not_required" if monitor else "pending",
        "required_approver": chosen.get("required_approver"),
        "total_cost_inr": chosen["total_cost_inr"],
        "evidence_ids": list(packet.get("evidence_ids", [])),
        "checks": chosen.get("checks", []),
        "rejected_candidates": rejected,
        "next_review_at": chosen.get("next_review_at"),
        "justification": justification,
        "selection_mode": mode,
    }


def recommendation_node(
    state: Mapping[str, Any], *, selector: Selector | None = None
) -> dict[str, Any]:
    """Node contract for an orchestrator which merges returned state keys."""
    return {"recommendation": decide(state["recommendation_input"], selector=selector)}
