"""Human-readable labels for records shown in the dashboard and history."""

MAX_NAME_LENGTH = 280


def display_name(value: str | None) -> str:
    """Collapse whitespace and cap the length, so history shows a readable signal name."""
    text = " ".join((value or "").split())
    if len(text) <= MAX_NAME_LENGTH:
        return text
    return text[: MAX_NAME_LENGTH - 1].rstrip() + "…"


def replay_signal_name(event) -> str:
    """Name a workbook offer as the Custom Signals list does: headline, then first evidence title, then brand."""
    headline = (event.get("insight") or {}).get("headline")
    title = next((row["title"] for row in event.get("evidence", []) if row.get("title")), None)
    return display_name(headline or title or event.get("brand") or "")


def replay_signal_description(event) -> str:
    """Use the original message excerpt, falling back to the replay summary."""
    message = next((row.get("text") for row in event.get("evidence", []) if row.get("text")), "")
    return display_name(message or (event.get("insight") or {}).get("summary"))


def action_role_label(role: str) -> str:
    return {"default": "first action", "alternative": "second action", "monitor": "monitor"}.get(role, role)
