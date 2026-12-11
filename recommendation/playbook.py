"""Resolve action IDs and shared campaign costing from the company workbook."""

from decimal import Decimal, ROUND_HALF_UP


DEFAULT_PLANNING_AUDIENCE = 1000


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



def resolve_playbook(sheets, trigger_id):
    """Return configured slots in workbook order, retaining explicit A00 actions."""
    trigger = next((row for row in sheets["brand", "4.2 Triggers"]
                    if row["trigger_id"] == trigger_id), None)
    if trigger is None:
        return None, []
    library = {row["action_id"]: row for row in sheets["brand", "4.1 Action_Library"]}
    options = []
    for role in ("default", "alternative"):
        action_id = trigger.get(f"{role}_action_id")
        if not action_id:
            continue
        if action_id not in library:
            raise ValueError(f"Trigger {trigger_id} references unknown {role} action {action_id}")
        options.append((role, library[action_id]))
    return trigger, options


def action_points(items):
    """Action statements with their cost estimate, kept on a review so History can show them."""
    return [{"action_id": item["action_id"], "role": item["role"], "name": item["name"],
             "total_cost_inr": item["total_cost_inr"]} for item in items]


def action_item(role, action, audience, status, checks=()):
    cost = estimate(action, audience)
    return {
        "action_id": action["action_id"], "role": role, "name": action["name"],
        "description": action["description"], "restrictions": action["restrictions"],
        "kpi": action["primary_kpi"], "min_lead_time_hours": action["min_lead_time_hours"],
        "cost": cost, "total_cost_inr": sum(cost.values()), "estimated_audience": audience,
        "status": status, "checks": list(checks),
    }
