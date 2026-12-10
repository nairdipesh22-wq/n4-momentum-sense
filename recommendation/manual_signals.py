"""Manual evidence ingestion and persisted analysis for the Nxt24 workflow."""

import json
import sqlite3
from contextlib import closing
from datetime import date, datetime, timezone
from typing import Literal
from urllib.parse import urlsplit
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .live_comparison import infer_trigger
from .pipeline import evaluate_event
from .reviews import register_decision, review_tables


class ManualSignalInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=160)
    signal_type: Literal["competitor_offer", "market_trend", "scheduled_moment", "other"]
    description: str = Field(min_length=1, max_length=2000)
    source_name: str = Field(min_length=1, max_length=160)
    source_url: str = Field(default="", max_length=1000)
    evidence_excerpt: str = Field(min_length=1, max_length=3000)
    provenance: Literal["source_backed", "simulated"]
    brand: str = Field(default="", max_length=120)
    offer_start: date | None = None
    offer_end: date | None = None
    markets: str = Field(default="", max_length=500)

    @model_validator(mode="after")
    def validate_evidence(self):
        if self.source_url:
            try:
                parts = urlsplit(self.source_url)
                valid = parts.scheme in {"http", "https"} and parts.hostname and not parts.username and not parts.password
            except ValueError:
                valid = False
            if not valid:
                raise ValueError("Provide a valid HTTP or HTTPS source URL.")
        elif self.provenance == "source_backed":
            raise ValueError("Source-backed signals require a source URL.")
        if self.offer_start and self.offer_end and self.offer_start > self.offer_end:
            raise ValueError("Offer end must be on or after offer start.")
        return self


def connect(database):
    database.parent.mkdir(parents=True, exist_ok=True)
    return sqlite3.connect(database)


def ensure_signals(connection):
    connection.execute("""CREATE TABLE IF NOT EXISTS manual_signals (
        id TEXT PRIMARY KEY, signal TEXT NOT NULL, analysis TEXT
    )""")


def get_manual_signal(connection, signal_id):
    result = connection.execute("SELECT signal, analysis FROM manual_signals WHERE id=?", (signal_id,)).fetchone()
    if result is None:
        raise LookupError("Manual signal not found.")
    return {**json.loads(result[0]), "analysis": json.loads(result[1]) if result[1] else None}


def save_signal(database, request):
    signal = {"signal_id": "MAN-" + uuid4().hex, **request.model_dump(mode="json"),
              "captured_at": datetime.now(timezone.utc).isoformat()}
    with closing(connect(database)) as connection, connection:
        ensure_signals(connection)
        connection.execute("INSERT INTO manual_signals (id, signal) VALUES (?, ?)",
                           (signal["signal_id"], json.dumps(signal)))
    return {**signal, "analysis": None}


def list_signals(database):
    with closing(connect(database)) as connection, connection:
        ensure_signals(connection)
        rows = connection.execute("SELECT signal, analysis FROM manual_signals ORDER BY rowid DESC LIMIT 100")
        return [{**json.loads(signal), "analyzed": analysis is not None} for signal, analysis in rows]


def load_signal(database, signal_id):
    with closing(connect(database)) as connection, connection:
        ensure_signals(connection)
        return get_manual_signal(connection, signal_id)


def analyze_manual(database, signal_id, sheets, graph, as_of, audience):
    signal = load_signal(database, signal_id)
    source_text = signal["evidence_excerpt"]
    inferred, basis = infer_trigger({"evidence_text": source_text})
    market_aliases = {row["metro"].casefold(): row["metro"] for row in sheets["brand", "1.3 Metros"]}
    markets = [market_aliases.get(value.strip().casefold(), value.strip())
               for value in signal["markets"].split(",") if value.strip()]
    observation = {
        "id": signal_id, "channel": "Manual", "title": signal["title"], "text": source_text,
        "received_at": as_of.isoformat(), "provenance": signal["provenance"],
        "metros": ", ".join(markets), "poster_id": None,
    }
    explicit_dates = signal["offer_start"], signal["offer_end"]
    window = tuple(map(date.fromisoformat, explicit_dates)) if all(explicit_dates) else None
    event = evaluate_event(
        signal["brand"] or "Unspecified competitor", signal_id, [observation], as_of, sheets, graph, audience,
        explicit_window=window, proposed_trigger=inferred, unverified_source=True,
    )
    event["trigger_source"] = "manual_inference"
    event["trigger_basis"] = basis if inferred else (
        "The replay text rules proposed this trigger." if event["decision"]["trigger_id"] != "UNMATCHED" else basis
    )
    event["as_of"] = as_of.isoformat()
    with closing(connect(database)) as connection, connection:
        ensure_signals(connection)
        review_tables(connection)
        event["review_id"] = register_decision(connection, event["decision"], {
            "source": "manual_signal", "signal_id": signal_id, "as_of": event["as_of"],
            "audience": audience, "action_items": event["action_items"],
        })
        connection.execute("UPDATE manual_signals SET analysis=? WHERE id=?", (json.dumps(event), signal_id))
    return event
