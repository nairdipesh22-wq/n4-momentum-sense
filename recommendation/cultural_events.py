"""Regional event discovery with workbook-led action and evidence checks."""

import re
from datetime import date, datetime

from .playbook import action_item, resolve_playbook

SCENARIO_HOUR_IST = 7


# User-supplied event mentions. Dates and relevance require independent review.
REGIONAL_REFERENCES = (
    {"id": "regional-margazhi-2026", "name": "Margazhi Music & Sabha Season", "start": "2026-12-16",
     "end": "2026-12-16", "markets": ["Chennai"], "terms": ("margazhi", "sabha"),
     "source_url": "https://deva.bloomsynth.com/blog/hindu-festival-calendar/"},
    {"id": "regional-sunburn-2026", "name": "Sunburn Festival Mumbai Weekend", "start": "2026-12-18",
     "end": "2026-12-18", "markets": ["Mumbai"], "terms": ("sunburn",),
     "source_url": "https://tripmojo.ai/blog/upcoming-events-india-2026-2027"},
    {"id": "regional-secret-santa-2026", "name": "Secret Santa & Holiday Gifting", "start": "2026-12-25",
     "end": "2026-12-25", "markets": ["Delhi NCR"], "terms": ("secret santa", "holiday gifting"),
     "source_url": "https://etrain.info/page/calendar"},
)
CALENDAR_EVENTS = {
    "Diwali Fest": ("T08", ("diwali",)),
    "Christmas Day": ("T08", ("christmas",)),
    "New Year's Day": ("T08", ("new year",)),
    "Lohri content": ("T31", ("lohri",)),
    "Makar Sankranti and Pongal": ("T31", ("makar sankranti", "pongal")),
    "Republic Day": ("T08", ("republic day",)),
    "Martyrs' Day": (None, ("martyrs",)),
    "Valentine's Day": ("T08", ("valentine",)),
    "Holi content": ("T31", ("holi",)),
}


def calendar_events(sheets):
    metros = sheets["brand", "1.3 Metros"]
    regions = {row["region"]: row["region_code"] for row in sheets["brand", "1.2 Regions_Stores"]}
    for row in sheets["brand", "3.2 Campaign_Calendar"]:
        if row["name"] not in CALENDAR_EVENTS:
            continue
        trigger, terms = CALENDAR_EVENTS[row["name"]]
        regional_codes = {regions.get(name.strip()) for name in (row["audience"] or "").split(",")} - {None}
        markets = [entry["metro"] for entry in metros if entry["region_code"] in regional_codes]
        yield {
            "id": row["campaign_id"], "name": row["name"],
            "start": datetime.strptime(row["start"], "%b %d, %Y").date().isoformat(),
            "end": datetime.strptime(row["end"], "%b %d, %Y").date().isoformat(),
            "markets": markets, "audience": row["audience"], "trigger_id": trigger, "terms": terms,
            "provenance": "workbook_calendar", "calendar_status": row["status"],
            "source": {"workbook": row["_workbook"], "sheet": row["_sheet"], "row": row["_row"]},
        }


def associated_findings(event, findings):
    terms = re.compile(r"\b(?:" + "|".join(map(re.escape, event["terms"])) + r")\b", re.I)
    return [{
        "signal_id": item["signal_id"], "brand": item["brand"],
        "evidence_text": item["evidence_text"], "evidence_url": item["evidence_url"],
        "status": "related_mention",
    } for item in findings if terms.search(item["evidence_text"])]


def cultural_guardrails(event, start, end, trigger, guardrails):
    checks = []

    def add(rule_id, status, reason):
        checks.append({
            "id": rule_id, "status": status, "reason": reason,
            "rule": guardrails.get(rule_id, {}).get("rule", ""),
        })

    if event["provenance"] == "supplied_unverified":
        add("R08", "needs_verification", "Confirm the supplied event date and market with an authoritative source.")
    if event["name"] == "Martyrs' Day":
        add("R15", "blocked", "Remembrance day. Promotional actions are out of scope.")
    christmas = date(start.year, 12, 25)
    if start <= christmas <= end:
        if start == end == christmas:
            add("R06", "blocked", "This event falls entirely on the 25 December promotional send freeze.")
        else:
            add("R06", "needs_verification", "Exclude 25 December from the promotional send schedule.")
    elif any(start <= date(year, 1, day) <= end for year in range(start.year, end.year + 1) for day in (1, 26)):
        add("R06", "needs_verification", "Check the workbook’s promotional send-time restrictions.")
    if event.get("calendar_status") in {"Planned", "In planning"}:
        add("R29", "needs_verification", "An own-brand calendar entry exists. Check overlap and incrementality.")
    if trigger and not any(item["status"] == "blocked" for item in checks):
        add("R16", "needs_verification", "Check whether cultural review applies and allow the workbook lead time before proposing a campaign.")
    return checks


def cultural_event_inputs(sheets):
    regional = [{**event, "trigger_id": "T08", "provenance": "supplied_unverified",
                 "source": {"url": event["source_url"]}} for event in REGIONAL_REFERENCES]
    return [*calendar_events(sheets), *regional]


def cultural_calendar(sheets, scan, as_of, days, market, audience):
    findings = (scan or {}).get("findings", [])
    result = []
    guardrails = {row["rule_id"]: row for row in sheets["brand", "2.14 Guardrails"]}
    for event in cultural_event_inputs(sheets):
        start, end = date.fromisoformat(event["start"]), date.fromisoformat(event["end"])
        days_remaining = (start - as_of).days
        if end < as_of or days_remaining >= days:
            continue
        if market and market not in event["markets"]:
            continue
        trigger, actions = resolve_playbook(sheets, event["trigger_id"])
        reasons = []
        checks = cultural_guardrails(event, start, end, trigger, guardrails)
        if days_remaining > 21:
            reasons.append("Outside the 21-day review window for T08 or T31.")
        related = associated_findings(event, findings)
        if related:
            overlap_status = "related_mentions"
        elif scan and any(source["status"] == "ok" for source in scan.get("sources", [])):
            overlap_status = "none_observed"
        else:
            overlap_status = "scan_unavailable"
        blocked = any(item["status"] == "blocked" for item in checks)
        result.append({
            **{key: value for key, value in event.items() if key != "terms"},
            "days_remaining": days_remaining,
            "hours_until_event_date": max(0, days_remaining * 24 - SCENARIO_HOUR_IST),
            "status": "restricted" if blocked else "watch",
            "decision": "A00",
            "trigger": {"id": trigger["trigger_id"], "name": trigger["name"]} if trigger else None,
            "action_items": [] if blocked else [
                action_item(role, action, audience, "conditional") for role, action in actions
            ],
            "checks": reasons, "guardrails": checks, "overlap_status": overlap_status, "related_findings": related,
        })
    return {
        "as_of": as_of.isoformat(), "scenario_time_ist": f"{SCENARIO_HOUR_IST:02d}:00",
        "days": days, "audience": audience,
        "markets": sorted({row["metro"] for row in sheets["brand", "1.3 Metros"]}),
        "scan_at": (scan or {}).get("captured_at"),
        "events": sorted(result, key=lambda event: (event["start"], event["id"])),
    }
