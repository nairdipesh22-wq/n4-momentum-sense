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


def review_snapshot(decision, scenario):
    """Return (review_id, snapshot). The id is a hash of the scenario and the decision, so
    replaying the same scenario finds the same review. Text that can vary between runs
    (justification, selection mode, AI note) is left out of the hash."""
    snapshot = {key: value for key, value in decision.items()
                if key not in {"justification", "selection_mode", "review_id", "reasoning"}}
    canonical = json.dumps({"scenario": scenario, "decision": snapshot}, sort_keys=True)
    return hashlib.sha256(canonical.encode()).hexdigest(), snapshot


def register_decision(store, decision, scenario):
    review_id, snapshot = review_snapshot(decision, scenario)
    store.register_review(review_id, snapshot)
    return review_id


def apply_review(store, review_id, *, review=None, feedback=None):
    """Read a review, record its one decision, or add feedback, enforcing the review rules."""
    if review:
        return store.record_review(review_id, review.status, review.reviewer, review.reason)
    if feedback:
        record = store.get_review(review_id)
        if feedback.provenance == "measured" and (
            record["status"] != "approved" or record["decision"]["status"] != "recommend"
        ):
            raise ValueError("Measured feedback requires an approved campaign recommendation.")
        return store.add_feedback(review_id, json.loads(feedback.model_dump_json()))
    return store.get_review(review_id)


def list_history(store, *, kind="all", limit=20, offset=0):
    """Return recorded decisions and feedback, newest first, excluding pending snapshots."""
    return store.list_history(kind=kind, limit=limit, offset=offset)
