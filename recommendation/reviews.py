"""Durable review and feedback for computed recommendation snapshots."""

import hashlib
import json
import sqlite3
from contextlib import closing
from datetime import datetime, timezone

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


def review_tables(connection):
    connection.execute("""CREATE TABLE IF NOT EXISTS recommendation_reviews (
        id TEXT PRIMARY KEY, decision TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
        reviewer TEXT, reason TEXT, reviewed_at TEXT
    )""")
    connection.execute("""CREATE TABLE IF NOT EXISTS recommendation_feedback (
        id INTEGER PRIMARY KEY, review_id TEXT NOT NULL REFERENCES recommendation_reviews(id),
        data TEXT NOT NULL, recorded_at TEXT NOT NULL
    )""")


def register_decision(connection, decision, scenario):
    snapshot = {key: value for key, value in decision.items()
                if key not in {"justification", "selection_mode", "review_id", "reasoning"}}
    canonical = json.dumps({"scenario": scenario, "decision": snapshot}, sort_keys=True)
    review_id = hashlib.sha256(canonical.encode()).hexdigest()
    connection.execute(
        "INSERT OR IGNORE INTO recommendation_reviews (id, decision) VALUES (?, ?)",
        (review_id, json.dumps(snapshot)),
    )
    return review_id


def timestamp():
    return datetime.now(timezone.utc).isoformat()


def review_record(connection, review_id):
    row = connection.execute(
        "SELECT decision, status, reviewer, reason, reviewed_at FROM recommendation_reviews WHERE id=?",
        (review_id,),
    ).fetchone()
    if row is None:
        raise LookupError("Review record not found.")
    decision, status, reviewer, reason, reviewed_at = row
    feedback = connection.execute(
        "SELECT id, data, recorded_at FROM recommendation_feedback WHERE review_id=? ORDER BY id DESC",
        (review_id,),
    ).fetchall()
    return {
        "review_id": review_id, "decision": json.loads(decision), "status": status,
        "reviewer": reviewer, "reason": reason, "reviewed_at": reviewed_at,
        "feedback": [{"id": key, "recorded_at": at, **json.loads(data)} for key, data, at in feedback],
    }


def with_review(database, review_id, *, review=None, feedback=None):
    database.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database)) as connection, connection:
        review_tables(connection)
        if review or feedback:
            connection.execute("BEGIN IMMEDIATE")
        record = review_record(connection, review_id)
        if review:
            if record["status"] != "pending":
                raise ValueError("This recommendation already has a review decision.")
            connection.execute(
                "UPDATE recommendation_reviews SET status=?, reviewer=?, reason=?, reviewed_at=? WHERE id=?",
                (review.status, review.reviewer, review.reason, timestamp(), review_id),
            )
        if feedback:
            if feedback.provenance == "measured" and (
                record["status"] != "approved" or record["decision"]["status"] != "recommend"
            ):
                raise ValueError("Measured feedback requires an approved campaign recommendation.")
            connection.execute(
                "INSERT INTO recommendation_feedback (review_id, data, recorded_at) VALUES (?, ?, ?)",
                (review_id, feedback.model_dump_json(), timestamp()),
            )
        return review_record(connection, review_id)


def list_history(database, *, kind="all", limit=20, offset=0):
    """Return recorded decisions and feedback, newest first, excluding pending snapshots."""
    if not database.is_file():
        return {"entries": [], "has_more": False}
    with closing(sqlite3.connect(database)) as connection, connection:
        review_tables(connection)
        rows = connection.execute("""
            SELECT kind, review_id, decision, recorded_at, status, reviewer, reason, feedback
            FROM (
                SELECT 'review' AS kind, id AS review_id, decision, reviewed_at AS recorded_at,
                       status, reviewer, reason, NULL AS feedback, 0 AS sequence
                FROM recommendation_reviews
                WHERE status != 'pending' AND reviewed_at IS NOT NULL
                UNION ALL
                SELECT 'feedback', f.review_id, r.decision, f.recorded_at,
                       NULL, NULL, NULL, f.data, f.id
                FROM recommendation_feedback AS f
                JOIN recommendation_reviews AS r ON r.id = f.review_id
            )
            WHERE ? = 'all' OR kind = ?
            ORDER BY recorded_at DESC, sequence DESC, review_id
            LIMIT ? OFFSET ?
        """, (kind, kind, limit + 1, offset)).fetchall()
    entries = []
    for entry_kind, review_id, decision, recorded_at, status, reviewer, reason, feedback in rows[:limit]:
        snapshot = json.loads(decision)
        entries.append({
            "kind": entry_kind, "review_id": review_id, "recorded_at": recorded_at,
            "event_id": snapshot["event_id"], "trigger_id": snapshot["trigger_id"],
            "action_id": snapshot["action_id"], "total_cost_inr": snapshot["total_cost_inr"],
            "status": status, "reviewer": reviewer, "reason": reason,
            "feedback": json.loads(feedback) if feedback is not None else None,
        })
    return {"entries": entries, "has_more": len(rows) > limit}
