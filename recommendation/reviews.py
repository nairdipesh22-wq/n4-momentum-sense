"""Durable review and feedback for computed recommendation snapshots."""

import hashlib
import json

from pydantic import BaseModel, ConfigDict, Field, model_validator
from typing import Literal


class ReviewInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    status: Literal["approved", "rejected", "changes_requested"]
    reviewer: str = Field(min_length=1, max_length=120)
    reason: str = Field(default="", max_length=2000)

    @model_validator(mode="after")
    def require_reason(self):
        if self.status != "approved" and not self.reason:
            raise ValueError("Provide a reason for rejection or requested changes.")
        return self


class FeedbackInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)
    provenance: Literal["simulated", "measured"]
    actual_spend: float | None = Field(default=None, ge=0, le=1_000_000_000)
    engagement_change_pct: float | None = Field(default=None, ge=-100, le=1_000_000_000)
    clicks: int | None = Field(default=None, ge=0, le=2147483647)
    conversions: int | None = Field(default=None, ge=0, le=2147483647)
    comments: str = Field(default="", max_length=2000)

    @model_validator(mode="after")
    def require_feedback(self):
        has_metric = any(value is not None for value in (
            self.actual_spend, self.engagement_change_pct, self.clicks, self.conversions
        ))
        if not has_metric and not self.comments:
            raise ValueError("Enter a metric or a comment.")
        if self.provenance == "measured" and (not has_metric or not self.comments):
            raise ValueError("Measured feedback requires a metric and a measurement source note.")
        return self


# Stored for display only, so renaming a record or changing its listed costs never changes its review id.
DISPLAY_ONLY = {"signal_name", "signal_description", "action_points", "action_group_id", "action_review_ids"}


def review_snapshot(decision, scenario):
    """Return (review_id, snapshot). The id is a hash of the scenario and the decision, so
    replaying the same scenario finds the same review. Text that can vary between runs
    (justification, selection mode, AI note) is left out of the hash."""
    snapshot = {key: value for key, value in decision.items()
                if key not in {"justification", "selection_mode", "review_id", "reasoning"}}
    hashed = {key: value for key, value in snapshot.items() if key not in DISPLAY_ONLY}
    canonical = json.dumps({"scenario": scenario, "decision": hashed}, sort_keys=True)
    return hashlib.sha256(canonical.encode()).hexdigest(), snapshot


def register_decision(store, decision, scenario):
    review_id, snapshot = review_snapshot(decision, scenario)
    store.register_review(review_id, snapshot)
    return review_id



def open_action_reviews(store, parent, points):
    """Prepare independent, resumable reviews of the parent's proposed actions."""
    ordered = sorted(points, key=lambda item: ({"default": 0, "alternative": 1}.get(item["role"], 2), item["action_id"]))
    prepared = []
    for point in ordered:
        decision = {
            "event_id": parent["decision"]["event_id"],
            "trigger_id": parent["decision"]["trigger_id"],
            "signal_name": parent["decision"].get("signal_name"),
            "signal_description": parent["decision"].get("signal_description"),
            "action_id": point["action_id"],
            "total_cost_inr": point["total_cost_inr"],
            "status": "monitor",
            "review_scope": "action_option",
            "action_role": point["role"],
            "action_points": [point],
        }
        review_id, snapshot = review_snapshot(decision, {
            "source": "action_option", "parent_review_id": parent["review_id"], "role": point["role"],
        })
        prepared.append((point, review_id, snapshot))
    ids = [review_id for _, review_id, _ in prepared]
    group_id = hashlib.sha256(":".join(ids).encode()).hexdigest()
    result = []
    for point, review_id, snapshot in prepared:
        metadata = {
            "action_group_id": group_id, "action_review_ids": ids,
            "signal_description": snapshot.get("signal_description"),
        }
        store.register_review(review_id, {**snapshot, **metadata})
        saved = store.get_review(review_id)
        if not saved["decision"].get("action_group_id"):
            # Existing decisions remain immutable. Backfill their display metadata when reopened.
            store.cache_put(f"action-review-display:{review_id}", metadata)
        result.append({**point, "review_id": review_id, "status": saved["status"]})
    return result


def apply_review(store, review_id, *, review=None, feedback=None):
    """Read a review, record its one decision, or add feedback, enforcing the review rules."""
    if review:
        return store.record_review(review_id, review.status, review.reviewer, review.reason)
    if feedback:
        record = store.get_review(review_id)
        if record["feedback"]:
            raise ValueError("This recommendation already has feedback.")
        if feedback.provenance == "measured" and (
            record["status"] != "approved" or record["decision"]["status"] != "recommend"
        ):
            raise ValueError("Measured feedback requires an approved campaign recommendation.")
        return store.add_feedback(review_id, json.loads(feedback.model_dump_json()))
    return store.get_review(review_id)


def list_history(store, *, kind="all", limit=20, offset=0):
    """Return recorded decisions and feedback, newest first, excluding pending snapshots."""
    return store.list_history(kind=kind, limit=limit, offset=offset)
