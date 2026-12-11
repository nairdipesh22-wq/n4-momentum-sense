"""Replay PULSE and RECOMMEND against the supplied commercial dataset."""

import hashlib
import json
import logging
import os
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from pathlib import Path
from uuid import uuid4
from zoneinfo import ZoneInfo

from .dataset import read_pack
from .trigger_mapping import (
    apply_trigger_mapping, configured_mapping_path, read_trigger_mapping, resolve_mapped_trigger,
)
from .workflow import configured_recommendation_graph, engine_identity
from .insights import signal_summary
from .reviews import review_snapshot
from .display import replay_signal_description, replay_signal_name
from .store import as_store
from .playbook import action_item, action_points, estimate, resolve_playbook, return_context

IST = ZoneInfo("Asia/Kolkata")
log = logging.getLogger("uvicorn.error").getChild("nxt24")
MONTH = r"Jan(?:uary)?|Feb(?:ruary)?|Dec(?:ember)?"
DAY = r"\d{1,2}"
RANGE = rf"(?:(?P<m1>{MONTH})\s+(?P<d1>{DAY})|(?P<d2>{DAY})(?:\s+(?P<m2>{MONTH}))?)\s*(?:-|–|to|and)\s*(?:(?P<m3>{MONTH})\s+(?P<d3>{DAY})|(?P<d4>{DAY})(?:\s*(?P<m4>{MONTH}))?)(?![0-9])"
RULE_PATTERNS = {
    "T11": r"\b(?:buy|purchase|load|top up)\b[^.!?\n]{0,100}\b(?:e-gift(?: cards?)?|gift vouchers?|gift cards?)\b",
    "T28": r"(?:[23]\s*x\s+(?:beans|stars|points)|bonus\s+(?:stars|points|beans))",
    "T21": r"free\s+(?:add-on|extra shot|drink)|third free",
}


class CachedGraph:
    """Reuse earlier results for identical packets so repeat replays skip the model call.

    Only results that carry a reasoning note are stored. The key covers the whole packet
    (offer, evidence, as-of time, candidates) and the engine and model settings.
    Set NXT24_REASONING_CACHE=off to disable.
    """

    def __init__(self, graph, store, namespace: str):
        self.graph, self.store, self.namespace = graph, as_store(store), namespace
        self.enabled = os.getenv("NXT24_REASONING_CACHE", "on").strip().lower() != "off"
        self.hits = 0
        self._lock = threading.Lock()

    def invoke(self, state):
        if not self.enabled:
            return self.graph.invoke(state)
        canonical = json.dumps(state["recommendation_input"], sort_keys=True, default=str)
        key = hashlib.sha256(f"{self.namespace}\n{canonical}".encode()).hexdigest()
        cached = self.store.cache_get(key)
        if cached is not None:
            with self._lock:
                self.hits += 1
            return {**state, "recommendation": cached}
        result = self.graph.invoke(state)
        if result["recommendation"].get("reasoning"):
            self.store.cache_put(key, result["recommendation"])
        return result


def offer_window(text, year):
    match = next((match for match in re.finditer(RANGE, text, re.I)
                  if any(match.group(key) for key in ("m1", "m2", "m3", "m4"))), None)
    if not match:
        single = re.search(
            rf"\b(?:on|till|until)\s+(?:(?P<month>{MONTH})\s+(?P<day>{DAY})|"
            rf"(?P<day_first>{DAY})[ -]+(?P<month_last>{MONTH}))\b", text, re.I,
        )
        if not single or not single.group().lower().startswith("on "):
            return None
        groups = single.groupdict()
        month = datetime.strptime((groups["month"] or groups["month_last"])[:3].title(), "%b").month
        try:
            day = date(year if month == 12 else year + 1, month, int(groups["day"] or groups["day_first"]))
        except ValueError:
            return None
        return day, day
    parts = match.groupdict()
    first = parts["m1"] or parts["m2"] or parts["m3"] or parts["m4"]
    if not first:
        return None
    last = parts["m3"] or parts["m4"] or first
    month1 = datetime.strptime(first[:3].title(), "%b").month
    month2 = datetime.strptime(last[:3].title(), "%b").month
    try:
        start = date(year if month1 == 12 else year + 1, month1, int(parts["d1"] or parts["d2"]))
        end = date(year if month2 == 12 else year + 1, month2, int(parts["d3"] or parts["d4"]))
        return (start, end) if start <= end else None
    except ValueError:
        return None


def detect_trigger(text, window):
    for key, rule in RULE_PATTERNS.items():
        if not re.search(rule, text, re.I):
            continue
        if key == "T28":
            seasonal_offer = re.search(r"christmas|festive|new year|streak", text, re.I)
            holiday_window = window and any(
                window[0] <= date(window[0].year, 12, day) <= window[1] for day in (24, 25, 31)
            )
            if not (seasonal_offer or holiday_window):
                continue
        return key
    return None




@dataclass(frozen=True)
class SimulatedEligibility:
    consented_recipients: int
    recipients_with_frequency_headroom: int
    incremental_visits_pct: float
    overlapping_campaign: bool


def evaluate_event(brand, offer_id, observations, as_of, sheets, graph, audience, *,
                   explicit_window=None, proposed_trigger=None, unverified_source=False,
                   simulated_eligibility: SimulatedEligibility | None = None):
    rows = sorted(observations, key=lambda item: item["received_at"])
    source_text = " ".join(f"{item.get('title') or ''} {item['text'] or ''}" for item in rows)
    received = datetime.fromisoformat(rows[0]["received_at"])
    windows = {period for item in rows
               if (period := offer_window(f"{item.get('title') or ''} {item['text'] or ''}", received.year))}
    if explicit_window:
        windows.add(explicit_window)
    window = next(iter(windows)) if len(windows) == 1 else None
    if "trigger_mapping" in rows[0]:
        trigger_id, trigger_source = resolve_mapped_trigger(rows)
    else:
        trigger_id, trigger_source = proposed_trigger or detect_trigger(source_text, window), "heuristic"
    company_metros = {row["metro"] for row in sheets["brand", "1.3 Metros"]}
    metros = sorted({metro.strip() for item in rows for metro in (item["metros"] or "").split(",")}
                    & company_metros)
    dates = [item.isoformat() for item in window] if window else []
    review_at = None
    candidates = []
    details = []
    rationale = []
    if not trigger_id:
        reason = {
            "conflicting_signal_mappings": "Signals for this offer map to different workbook triggers; review the evidence.",
            "workbook_no_trigger": "The mapping workbook explicitly assigns no trigger to this evidence.",
            "mapping_needs_review": "No verified workbook trigger mapping is available for this evidence.",
        }.get(trigger_source, "No supported trigger matched the available evidence.")
        rationale.append(reason)
    if trigger_id and unverified_source:
        rationale.append("R08: Manually supplied evidence needs source and eligibility verification.")
    if trigger_id and not metros:
        rationale.append("No overlap with a recognized Roast Republic metro was established.")
    if len(windows) > 1:
        rationale.append("T30: source date windows conflict; verify primary evidence.")
    if trigger_id and not windows:
        rationale.append("The offer date window could not be established.")
    if window and window[1] < as_of.date():
        rationale.append("The observed offer window has ended.")
    if trigger_id == "T28" and window and (window[0] - as_of.date()).days > 21:
        rationale.append("T28 starts outside the 21-day decision window.")
        review_at = datetime.combine(window[0] - timedelta(days=21), time(7), IST).isoformat()

    trigger, configured_actions = resolve_playbook(sheets, trigger_id)
    items = []
    for role, action in configured_actions:
        action_id = action["action_id"]
        if action_id == "A00":
            items.append(action_item(role, action, audience, "monitor"))
            continue
        if rationale:
            items.append(action_item(role, action, audience, "not_evaluated", [
                {"rule_id": trigger_id, "reason": reason} for reason in rationale
            ]))
            continue
        earliest_start = max(
            datetime.combine(window[0], time(), IST),
            as_of + timedelta(hours=action["min_lead_time_hours"]),
        )
        proposed_start = earliest_start.date()
        pool = next((row for row in sheets["brand", "2.15 Budget"]
                     if str(row["month"])[:7] == proposed_start.isoformat()[:7]), None)
        item = action_item(role, action, audience, "needs_data")
        total = item["total_cost_inr"]
        checks = []
        hard_block = False
        if pool and total > pool["remaining_inr"]:
            hard_block = True
            checks.append({"rule_id": "R02", "reason": "Estimate exceeds remaining monthly budget."})
        if not pool:
            checks.append({"rule_id": "R02", "reason": "No budget snapshot exists for the proposed month."})
        if proposed_start.month == 12 and proposed_start.day == 25:
            hard_block = True
            checks.append({"rule_id": "R06", "reason": "The proposed start falls on the Christmas Day promotional send freeze."})
        expiry = datetime.combine(window[1] + timedelta(days=1), time(), IST)
        if earliest_start >= expiry:
            hard_block = True
            checks.append({"rule_id": "R10", "reason": "Minimum lead time does not fit the observed offer window."})
        for campaign in sheets["brand", "3.2 Campaign_Calendar"]:
            if campaign["name"] not in {"Double Points Weekend", "New Year Reset"}:
                continue
            start, end = (datetime.strptime(campaign[key], "%b %d, %Y").date() for key in ("start", "end"))
            if proposed_start <= end and start <= window[1]:
                if simulated_eligibility is None or simulated_eligibility.overlapping_campaign:
                    checks.append({"rule_id": "R29", "reason": f"Calendar overlap with {campaign['name']}; audience overlap and incrementality require confirmation."})
        if any(
            proposed_start <= date(day_year, 12, day) <= window[1]
            for day_year in range(proposed_start.year, window[1].year + 1)
            for day in (19, 20, 21, 22, 23, 24, 31)
        ):
            if simulated_eligibility is None:
                checks.append({"rule_id": "R30", "reason": "The proposed window falls within the December capacity guard; expected regional visits are needed to check the 8% uplift limit."})
            elif simulated_eligibility.incremental_visits_pct > 8:
                hard_block = True
                checks.append({"rule_id": "R30", "reason": "Simulated regional visit uplift exceeds 8%."})
        if simulated_eligibility is None or simulated_eligibility.consented_recipients < audience:
            checks.append({"rule_id": "R26", "reason": "The input pack lacks live recipient consent for this proposal." if simulated_eligibility is None else "Simulated consent does not cover the planning audience."})
        if simulated_eligibility is None or simulated_eligibility.recipients_with_frequency_headroom < audience:
            checks.append({"rule_id": "R04", "reason": "The input pack lacks rolling send history to verify frequency caps." if simulated_eligibility is None else "Simulated send history does not confirm enough frequency-cap headroom."})
        status = "blocked" if hard_block else "needs_data" if checks else "allowed"
        required_approver = None
        if status == "allowed":
            if total < 500000:
                required_approver = "Loyalty Marketing Manager"
            elif total <= 2500000:
                required_approver = "Director of Marketing"
            else:
                required_approver = "VP Marketing and Finance"
        candidates.append({"candidate_id": f"{role}-{action_id}", "action_id": action_id,
                           "role": role, "status": status, "total_cost_inr": total, "checks": checks,
                           "required_approver": required_approver})
        item.update(status=status, checks=checks)
        items.append(item)
        details.append(item)
    candidates.append({"candidate_id": "monitor-A00", "action_id": "A00", "role": "monitor",
                       "status": "allowed", "total_cost_inr": 0, "next_review_at": review_at,
                       "checks": [{"rule_id": trigger_id or "PULSE", "reason": reason} for reason in rationale]})
    packet = {"event_id": f"{brand}/{offer_id}", "trigger_id": trigger_id or "UNMATCHED",
              "evidence_ids": [item["id"] for item in rows], "candidates": candidates,
              # Context for the reasoning step; the decision itself does not read these.
              "brand": brand, "as_of": as_of.isoformat(), "offer_window": dates, "metros": metros,
              "trigger_name": trigger["name"] if trigger else "",
              "signals": [{"id": item["id"], "channel": item["channel"], "received_at": str(item["received_at"]),
                           "title": item.get("title"), "text": item["text"] or ""} for item in rows],
              "trigger_catalog": [{"trigger_id": row["trigger_id"], "name": row["name"],
                                   "condition_text": row["condition_text"]}
                                  for row in sheets["brand", "4.2 Triggers"]],
              "action_returns": [context for item in items if (context := return_context(item))]}
    decision = graph.invoke({"recommendation_input": packet})["recommendation"]
    if rationale:
        decision["justification"] = " ".join(rationale)
    return {"brand": brand, "offer_id": offer_id, "window": dates, "metros": metros,
            "evidence": rows, "decision": decision, "estimates": details, "action_items": items, "trigger_source": trigger_source,
            "insight": signal_summary(brand, rows, trigger_id, trigger_source, decision, items),
            "reasoning": decision.get("reasoning"),
            "poster_ids": sorted({item["poster_id"] for item in rows if item["poster_id"]})}


def run_replay(root: Path, store, as_of: datetime, audience: int, selector=None):
    store = as_store(store)
    run_id = uuid4().hex
    stages = []

    def stage(name, **metrics):
        stages.append({"stage": name, "timestamp": datetime.now(IST).isoformat(), **metrics})
        log.info("run=%s stage=%s metrics=%s", run_id, name, json.dumps(metrics))

    try:
        stage("ingest_started")
        sheets, groups, photos = read_pack(root)
        stage("ingest_complete", sheets=len(sheets), images=len(photos),
              observations=sum(map(len, groups.values())))
        mapping_path = configured_mapping_path()
        mapping_report = None
        if mapping_path:
            mapping, issues = read_trigger_mapping(mapping_path, groups, sheets["brand", "4.2 Triggers"])
            apply_trigger_mapping(groups, mapping)
            mapping_report = {
                "workbook": mapping_path.name,
                "mapped": sum(item["status"] == "mapped" for item in mapping.values()),
                "no_trigger": sum(item["status"] == "no_trigger" for item in mapping.values()),
                "issues": issues,
            }
            stage("trigger_mapping_validated", mapped=mapping_report["mapped"],
                  no_trigger=mapping_report["no_trigger"], issues=len(issues))
        graph = CachedGraph(configured_recommendation_graph(selector), store, engine_identity())
        offers = []
        for (brand, offer_id), observations in groups.items():
            visible = [row for row in observations if datetime.fromisoformat(row["received_at"]) <= as_of]
            if visible:
                offers.append((brand, offer_id, visible))
        # Offers are independent; evaluate them concurrently so model calls overlap.
        workers = max(1, int(os.getenv("NXT24_REPLAY_WORKERS", "8")))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            events = list(pool.map(
                lambda offer: evaluate_event(*offer, as_of, sheets, graph, audience), offers))
        stage("reasoning_complete", notes=sum(e["reasoning"] is not None for e in events),
              cached=graph.hits)
        events.sort(key=lambda item: (item["decision"]["trigger_id"] == "UNMATCHED",
                                      -len(item["evidence"]), item["offer_id"]))
        stage("pulse_ranked", offers=len(events))
        stage("decisions_complete", monitored=sum(e["decision"]["status"] == "monitor" for e in events))
        result = {"run_id": run_id, "as_of": as_of.isoformat(), "events": events, "stages": stages,
                  "trigger_mapping": mapping_report,
                  "trigger_labels": {row["trigger_id"]: row["name"] for row in sheets["brand", "4.2 Triggers"]},
                  "counts": {"sheets": len(sheets), "offers": len(events), "images": len(photos),
                             "messages": sum(len(e["evidence"]) for e in events)}}
        reviews = []
        for event in events:
            event["review_id"], snapshot = review_snapshot({**event["decision"], "signal_name": replay_signal_name(event), "signal_description": replay_signal_description(event),
                "action_points": action_points(event["action_items"])}, {
                "source": "workbook_replay", "as_of": result["as_of"], "audience": audience,
                "action_items": event["action_items"],
            })
            reviews.append((event["review_id"], snapshot))
        store.register_reviews(reviews)
        store.save_run(result)
        log.info("run=%s stored in %s", run_id, store.name)
        return result
    except Exception:
        log.exception("run=%s stage=failed", run_id)
        raise
