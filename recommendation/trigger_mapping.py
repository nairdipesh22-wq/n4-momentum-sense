"""Exact-ID and evidence-text validation for the supplied trigger workbook."""

import json
import os
from pathlib import Path

from openpyxl import load_workbook

DEFAULT_PATH = Path.home() / "Library/CloudStorage/OneDrive-dentsu/Desktop/Link_Trigger (1).xlsx"
MESSAGE_SHEETS = {
    "SMS": ("sms_id", "message_text", "SMS_Match_Trigger_ID", "SMS"),
    "Email": ("email_id", "body_text", "Email_Match_Trigger_ID", "Emails"),
    "Whatsapp": ("whatsapp_id", "message_text", "Whatsapp_Match_Trigger_ID", "WhatsApp"),
}


def configured_mapping_path():
    configured = os.getenv("NXT24_TRIGGER_MAP")
    if configured:
        return Path(configured)
    return DEFAULT_PATH if DEFAULT_PATH.is_file() else None


def read_trigger_mapping(path, groups, company_triggers):
    observations = {item["id"]: item for rows in groups.values() for item in rows}
    definitions = {row["trigger_id"]: row for row in company_triggers}
    mapping = {}
    issues = []
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        trigger_rows = iter(workbook["Trigger"].values)
        if next(trigger_rows) != ("trigger_id", "condition_text", "condition_json"):
            raise ValueError("Unexpected trigger definition columns")
        imported = {}
        for trigger_id, condition, condition_json in trigger_rows:
            if trigger_id is None:
                continue
            if trigger_id in imported:
                raise ValueError(f"Duplicate trigger definition: {trigger_id}")
            imported[trigger_id] = condition, json.loads(condition_json)
        expected = {key: (item["condition_text"], json.loads(item["condition_json"]))
                    for key, item in definitions.items()}
        if imported != expected:
            raise ValueError("Trigger definitions differ from the company playbook")

        for sheet, (id_col, text_col, trigger_col, channel) in MESSAGE_SHEETS.items():
            rows = iter(workbook[sheet].values)
            if next(rows) != (id_col, text_col, trigger_col):
                raise ValueError(f"Unexpected mapping columns in {sheet}")
            for row_number, (signal_id, source_text, trigger_id) in enumerate(rows, 2):
                if signal_id is None:
                    continue
                if signal_id in mapping:
                    raise ValueError(f"Duplicate mapping for {signal_id}")
                trigger_id = str(trigger_id or "").strip()
                entry = {"trigger_id": trigger_id if trigger_id in definitions else None,
                         "status": "mapped", "sheet": sheet, "row": row_number}
                item = observations.get(signal_id)
                if not item or item["channel"] != channel:
                    entry.update(status="unknown_signal", trigger_id=None)
                elif " ".join(str(source_text or "").split()) != " ".join(str(item["text"] or "").split()):
                    entry.update(status="text_mismatch", trigger_id=None)
                elif trigger_id.upper() in {"", "NA", "N/A"}:
                    entry["status"] = "no_trigger"
                elif trigger_id not in definitions:
                    entry["status"] = "unknown_trigger"
                if entry["status"] not in {"mapped", "no_trigger"}:
                    issues.append({"signal_id": signal_id, **entry})
                mapping[signal_id] = entry
        for signal_id in sorted(observations.keys() - mapping.keys()):
            issues.append({"signal_id": signal_id, "status": "missing_mapping"})
        return mapping, issues
    finally:
        workbook.close()


def apply_trigger_mapping(groups, mapping):
    for rows in groups.values():
        for item in rows:
            item["trigger_mapping"] = mapping.get(item["id"], {
                "trigger_id": None, "status": "missing_mapping",
            })


def resolve_mapped_trigger(rows):
    entries = [item["trigger_mapping"] for item in rows]
    assigned = {entry["trigger_id"] for entry in entries if entry["status"] == "mapped"}
    if len(assigned) > 1:
        return None, "conflicting_signal_mappings"
    if assigned:
        return next(iter(assigned)), "workbook"
    if all(entry["status"] == "no_trigger" for entry in entries):
        return None, "workbook_no_trigger"
    return None, "mapping_needs_review"
