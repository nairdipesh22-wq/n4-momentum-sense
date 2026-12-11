"""Resolve action IDs, campaign costing and return estimates from the company workbook."""

import re
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP
from statistics import median, quantiles


DEFAULT_PLANNING_AUDIENCE = 1000
# 2.6 Economics: "Incremental margin assumption on promo visits | 30% | Used for ROI estimates".
DEFAULT_MARGIN_PCT = 30.0


def estimate(action, audience):
    midpoint = (Decimal(str(action["participation_low_pct"])) +
                Decimal(str(action["participation_high_pct"]))) / 200
    fixed = Decimal(str(action["fixed_cost_inr"]))
    sends = Decimal(str(action["send_cost_per_1000_inr"])) * audience / 1000
    rewards = Decimal(str(action["reward_cost_per_participant_inr"])) * audience * midpoint
    media = Decimal(0)
    if action["action_id"] in {"A05", "A08"}:
        media = (Decimal(str(action["media_budget_low_inr"])) +
                 Decimal(str(action["media_budget_high_inr"]))) / 2
    return {key: int(value.quantize(Decimal(1), rounding=ROUND_HALF_UP))
            for key, value in {"fixed": fixed, "sends": sends, "rewards": rewards, "media": media}.items()}



def margin_pct(sheets):
    """The incremental margin the workbook uses for ROI estimates (2.6 Economics)."""
    for row in sheets.get(("brand", "2.6 Economics"), []):
        label = f"{row.get('metric') or ''} {row.get('note') or ''}".casefold()
        if "margin" in label and "roi" in label:
            match = re.search(r"(\d+(?:\.\d+)?)\s*%", str(row.get("value") or ""))
            if match:
                return float(match.group(1))
    return DEFAULT_MARGIN_PCT


def return_history(sheets):
    """Past reactive plays per action (3.3 Campaign_History), the evidence for return estimates."""
    plays = defaultdict(list)
    for row in sheets.get(("brand", "3.3 Campaign_History"), []):
        if not row.get("action_id"):
            continue  # baseline promotions are not playbook actions
        ratio = row.get("revenue_per_cost_rupee")
        plays[row["action_id"]].append({
            "campaign_id": row.get("campaign_id"),
            "revenue_per_cost": float(ratio) if isinstance(ratio, (int, float)) else None,
        })
    return dict(plays)


def resolve_playbook(sheets, trigger_id):
    """Return configured slots in workbook order, retaining explicit A00 actions.

    Each action carries its return evidence under "_returns" so action_item() can
    estimate the return alongside the cost."""
    trigger = next((row for row in sheets["brand", "4.2 Triggers"]
                    if row["trigger_id"] == trigger_id), None)
    if trigger is None:
        return None, []
    library = {row["action_id"]: row for row in sheets["brand", "4.1 Action_Library"]}
    history, margin = return_history(sheets), margin_pct(sheets)
    options = []
    for role in ("default", "alternative"):
        action_id = trigger.get(f"{role}_action_id")
        if not action_id:
            continue
        if action_id not in library:
            raise ValueError(f"Trigger {trigger_id} references unknown {role} action {action_id}")
        options.append((role, {**library[action_id],
                               "_returns": {"margin_pct": margin, "plays": history.get(action_id, [])}}))
    return trigger, options


def _band(ratios):
    """Low (25th percentile), expected (median) and high (75th percentile) of past ratios."""
    if len(ratios) == 1:
        return ratios[0], ratios[0], ratios[0]
    low, _, high = quantiles(ratios, n=4, method="inclusive")
    return low, median(ratios), high


def estimate_return(action, total_cost):
    """Return on the estimated spend, from what this action earned in past campaigns.

    incremental revenue = spend x revenue per rupee spent in past plays (25th, 50th, 75th percentile)
    incremental margin  = incremental revenue x the workbook's ROI margin (30%)
    net return          = incremental margin - spend;  ROI % = net return / spend
    Computed in code, never by the model. None when the action has no return evidence attached.
    """
    basis = action.get("_returns")
    if basis is None:
        return None
    plays, margin = basis["plays"], basis["margin_pct"]
    ratios = sorted(play["revenue_per_cost"] for play in plays if play["revenue_per_cost"] is not None)
    common = {
        "margin_pct": margin, "past_plays": len(ratios),
        "campaign_ids": [play["campaign_id"] for play in plays if play["revenue_per_cost"] is not None],
        "break_even_revenue_per_cost": round(100 / margin, 2) if margin else None,
    }
    if total_cost <= 0:
        return {**common, "status": "not_applicable", "reason": "No spend, so there is no return to estimate."}
    if not ratios:
        reason = (f"Past plays were measured on {action.get('primary_kpi')}, not revenue." if plays
                  else "This action has no past plays to estimate a return from.")
        return {**common, "status": "not_applicable", "reason": reason}

    band = dict(zip(("low", "expected", "high"), _band(ratios)))
    revenue = {key: round(total_cost * ratio) for key, ratio in band.items()}
    gross = {key: round(value * margin / 100) for key, value in revenue.items()}
    net = {key: value - total_cost for key, value in gross.items()}
    return {
        **common, "status": "estimated",
        "confidence": "medium" if len(ratios) >= 3 else "low",
        "revenue_per_cost": {key: round(value, 2) for key, value in band.items()},
        "incremental_revenue_inr": revenue,
        "incremental_margin_inr": gross,
        "net_return_inr": net,
        "roi_pct": {key: round(value * 100 / total_cost, 1) for key, value in net.items()},
        "basis": (f"{len(ratios)} past play{'s' if len(ratios) != 1 else ''} of this action returned "
                  f"₹{band['expected']:.2f} revenue per ₹1 spent (median); {margin:g}% margin."),
    }


def action_points(items):
    """Action statements with their cost and expected return, kept on a review so History can show them."""
    points = []
    for item in items:
        point = {"action_id": item["action_id"], "role": item["role"], "name": item["name"],
                 "total_cost_inr": item["total_cost_inr"]}
        estimate_ = item.get("return_estimate") or {}
        if estimate_.get("status") == "estimated":
            point["expected_roi_pct"] = estimate_["roi_pct"]["expected"]
            point["expected_net_return_inr"] = estimate_["net_return_inr"]["expected"]
        points.append(point)
    return points


def action_item(role, action, audience, status, checks=()):
    cost = estimate(action, audience)
    total = sum(cost.values())
    return {
        "action_id": action["action_id"], "role": role, "name": action["name"],
        "description": action["description"], "restrictions": action["restrictions"],
        "kpi": action["primary_kpi"], "min_lead_time_hours": action["min_lead_time_hours"],
        "cost": cost, "total_cost_inr": total, "estimated_audience": audience,
        "return_estimate": estimate_return(action, total),
        "status": status, "checks": list(checks),
    }


def return_context(item):
    """The return facts the reasoning model may quote for one action option."""
    estimate_ = item.get("return_estimate")
    if not estimate_:
        return None
    context = {"action_id": item["action_id"], "role": item["role"], "name": item["name"],
               "option_status": item["status"], "total_cost_inr": item["total_cost_inr"],
               "return_status": estimate_["status"], "past_plays": estimate_["past_plays"],
               "break_even_revenue_per_cost": estimate_["break_even_revenue_per_cost"],
               "margin_pct": estimate_["margin_pct"]}
    if estimate_["status"] == "estimated":
        context.update({key: estimate_[key] for key in (
            "revenue_per_cost", "incremental_revenue_inr", "net_return_inr", "roi_pct", "confidence")})
    else:
        context["reason"] = estimate_["reason"]
    return context
