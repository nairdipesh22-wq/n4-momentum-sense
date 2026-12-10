"""Workbook-backed comparison of a live finding and Roast Republic's playbook."""

import re

from .playbook import DEFAULT_PLANNING_AUDIENCE, action_item, resolve_playbook

POINTS = re.compile(r"\b(?:[2-9]\s*[x×]\s*(?:stars|points|beans)|bonus\s+(?:stars|points|beans))\b", re.I)
GIFT = re.compile(r"\b(?:buy|purchase|load)\b[^.!?]{0,80}\b(?:e-gift(?: cards?)?|gift vouchers?|gift cards?)\b", re.I)
MARKDOWN = re.compile(r"\b\d+(?:\.\d+)?\s*%\s*off\b", re.I)


def infer_trigger(finding):
    text = finding["evidence_text"]
    if GIFT.search(text) and re.search(r"\b(?:bonus|extra|cashback|earn|reward)\b", text, re.I):
        return "T11", "Gift-card purchase with a reward mentioned."
    if POINTS.search(text) and re.search(r"\b(?:festive|festival|christmas|diwali|new year|holi|eid)\b", text, re.I):
        return "T28", "Points bonus or multiplier with a festival or holiday reference."
    if finding.get("details", {}).get("variants"):
        return "T02", "Listed variant prices are below the storefront comparison prices."
    if MARKDOWN.search(text):
        return "T02", "The source excerpt includes an explicit percentage discount."
    return None, "The evidence does not establish a supported promotion pattern."


def comparison_trigger(finding):
    return infer_trigger(finding)[0]


def describe_live_trigger(finding, definitions):
    trigger_id, basis = infer_trigger(finding)
    return describe_trigger(trigger_id, basis, finding["signal_id"], definitions)


def describe_trigger(trigger_id, basis, signal_id, definitions):
    definition = definitions.get(trigger_id)
    if not definition:
        return {"id": None, "status": "no_match", "basis": basis}
    return {
        "id": trigger_id, "name": definition["name"], "condition": definition["condition_text"],
        "evidence_required": definition["min_evidence"], "status": "possible_match",
        "basis": basis, "signal_id": signal_id,
        "default_action_id": definition["default_action_id"],
        "alternative_action_id": definition["alternative_action_id"],
        "verification_needed": ["offer_dates", "eligible_markets", "evidence_tier"],
    }


def annotate_live_findings(scan, sheets):
    definitions = {row["trigger_id"]: row for row in sheets["brand", "4.2 Triggers"]}
    previews = {}
    findings = []
    for finding in scan["findings"]:
        mapping = describe_live_trigger(finding, definitions)
        trigger_id = mapping["id"]
        if trigger_id and trigger_id not in previews:
            _, actions = resolve_playbook(sheets, trigger_id)
            previews[trigger_id] = [
                action_item(role, action, DEFAULT_PLANNING_AUDIENCE, "conditional")
                for role, action in actions
            ]
        findings.append({
            **finding, "trigger_mapping": mapping,
            "action_preview": previews.get(trigger_id, []),
        })
    return {**scan, "findings": findings}


def build_live_comparison(finding, sheets, audience):
    """Preview playbook options without promoting a Watch signal to eligible."""
    triggers = {row["trigger_id"]: row for row in sheets["brand", "4.2 Triggers"]}
    mapping = describe_live_trigger(finding, triggers)
    trigger_id = mapping["id"]
    guards = {row["rule_id"]: row for row in sheets["brand", "2.14 Guardrails"]}
    trigger, configured_actions = resolve_playbook(sheets, trigger_id)
    items = [
        action_item(role, action, audience, "monitor" if action["action_id"] == "A00" else "conditional")
        for role, action in configured_actions
    ]
    options = [
        {**item, "id": item["action_id"], "cost_inr": item["cost"], "total_inr": item["total_cost_inr"]}
        for item in items
    ]
    rule_ids = re.findall(r"\bR\d+\b", trigger.get("blocked_if") or "") if trigger else []
    requirements = [
        "Verify the competitor offer dates and eligible markets.",
        "Confirm the source meets the workbook evidence requirement.",
        "Check audience eligibility, campaign overlap, and the applicable monthly budget.",
    ]
    return {
        "signal_id": finding["signal_id"], "brand": finding["brand"],
        "trigger": mapping if trigger else None,
        "trigger_mapping": mapping,
        "decision": {"action_id": "A00", "status": "watch", "total_inr": 0},
        "planning_audience": audience, "options": options, "action_items": items, "requirements": requirements,
        "guardrails": [{"id": key, "rule": guards[key]["rule"]} for key in rule_ids if key in guards],
    }
