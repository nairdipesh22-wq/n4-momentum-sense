"""Overview reference data, built from the workbook on every request.

Produces the budget, campaign-calendar and competitor-brand collections in the same shape as the
fixtures in frontend/src/mocks (which the generator frontend/scripts/build-mocks.cjs writes from
the same sheets), so the Overview figures follow the workbook instead of a frozen snapshot.
"""

import calendar as calendar_lib
import re
from datetime import date, datetime

AS_OF = "2026-12-10T07:00:00+05:30"
MONTHS = {"Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Jun": 6,
          "Jul": 7, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12}
BRAND_CODE = {"Starbucks India": "SB", "Third Wave Coffee": "TW", "Chaayos": "CH", "Chai Sutta Bar": "CS",
              "Cafe Coffee Day": "CC", "Zepto Cafe": "ZC", "Chai Point": "CP"}


def _meta(source_sheets, note=None):
    meta = {
        "schemaVersion": "1.0.0", "asOf": AS_OF,
        "asOfNote": 'Fixed dataset "now": Thursday 10 Dec 2026 07:00 IST. Never use the system clock.',
        "currency": "INR", "dataClass": "synthetic",
        "dataClassNote": "All workbook data is synthetic (README). Competitor brand names are real; "
                         "message content is SYNTHETIC except EML-007/SB07.",
        "generatedBy": "recommendation/reference.py", "sourceSheets": source_sheets,
    }
    if note:
        meta["dataClassNote"] = note
    return meta


def _source(row, sheet, record_id):
    return {"workbook": row.get("_workbook"), "sheet": sheet, "row": row.get("_row"), "id": record_id}


def _num(value):
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)):
        return value
    try:
        return float(str(value).replace(",", "").strip())
    except ValueError:
        return None


def _clean(value):
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _unique(pattern, text):
    return list(dict.fromkeys(re.findall(pattern, text or "")))


def _iso(value):
    """Calendar dates: 'Dec 19, 2026' becomes '2026-12-19'; real dates and ISO text pass through."""
    if isinstance(value, (date, datetime)):
        return value.strftime("%Y-%m-%d")
    text = _clean(value)
    if not text:
        return None
    match = re.match(r"^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),\s*(\d{4})$", text)
    if match and match.group(1) in MONTHS:
        return f"{match.group(3)}-{MONTHS[match.group(1)]:02d}-{int(match.group(2)):02d}"
    if re.match(r"^\d{4}-\d{2}-\d{2}$", text):
        return text
    return None


def _norm_brand(name):
    return re.sub(r"\s*\(.*?\)\s*", "", str(name or "")).strip()


def budgets(sheets):
    pool = []
    for row in sheets[("brand", "2.15 Budget")]:
        month = str(row["month"]).strip()
        year, number = (int(part) for part in month.split("-"))
        last = calendar_lib.monthrange(year, number)[1]
        budget, committed, remaining = _num(row.get("budget_inr")), _num(row.get("committed_inr")), _num(row.get("remaining_inr"))
        pool.append({
            "id": f"BUD-{month}", "month": month, "periodStart": f"{month}-01", "periodEnd": f"{month}-{last:02d}",
            "pool": row.get("pool"), "budgetInr": budget, "committedInr": committed, "remainingInr": remaining,
            "remainingMatchesBudgetMinusCommitted": None not in (budget, committed, remaining)
                and budget - committed == remaining,
            "note": row.get("note"), "source": _source(row, "2.15 Budget", month),
        })
    return {"_meta": _meta(["2.15 Budget", "1.1 Company_Profile", "2.6 Economics"]), "reactivePool": pool}


def campaign_calendar(sheets):
    entries = []
    for row in sheets[("brand", "3.2 Campaign_Calendar")]:
        status, notes, audience = _clean(row.get("status")), _clean(row.get("notes")), _clean(row.get("audience"))
        entries.append({
            "id": row.get("campaign_id"), "name": row.get("name"),
            "startDate": _iso(row.get("start")), "endDate": _iso(row.get("end")),
            "startText": row.get("start"), "endText": row.get("end"),
            "status": status, "mechanicOrType": row.get("mechanic_or_type"),
            "audienceText": audience, "segmentIds": _unique(r"\bS\d{2}\b", audience),
            "channelsText": row.get("channels"), "notes": notes,
            "guardrailRefs": _unique(r"\bR\d{2}\b", notes),
            "confidential": bool(re.search("confidential", status or "", re.I) or re.search("confidential", notes or "", re.I)),
            "isConstraint": status in ("Constraint", "Operational"),
            "source": _source(row, "3.2 Campaign_Calendar", row.get("campaign_id")),
        })
    return {"_meta": _meta(["3.2 Campaign_Calendar", "README"]), "entries": entries}


def competitor_brands(sheets):
    programs = sheets[("reference", "2_Loyalty_Programs")]
    brands = []
    for row in sheets[("reference", "1_Brands")]:
        key = _norm_brand(row.get("brand"))
        program = next((p for p in programs if _norm_brand(p.get("brand")) == key), None)
        code = BRAND_CODE.get(key)
        text = " ".join(str(v) for v in (row.get("legal_entity_or_operator"), row.get("footprint_reported"),
                                         row.get("loyalty_program")) if v is not None)
        loyalty = None
        if program:
            name = program.get("program_name")
            unconfirmed = bool(re.match(r"^Not confirmed", str(name or ""), re.I))
            status = "unconfirmed" if unconfirmed else ("reported" if re.search("reported", str(name or ""), re.I) else "listed")
            loyalty = {"name": None if unconfirmed else name, "status": status, "rawText": name,
                       "source": _source(program, "2_Loyalty_Programs", key)}
        brands.append({
            "id": code, "idDerived": code == "CP", "name": key, "nameInSource": row.get("brand"),
            "isOptional": bool(re.search("optional", str(row.get("brand") or ""), re.I)),
            "hasSignals": code != "CP",
            "legalEntityOrOperator": row.get("legal_entity_or_operator"), "positioning": row.get("positioning"),
            "footprintReported": row.get("footprint_reported"), "loyaltyProgramText": row.get("loyalty_program"),
            "website": row.get("website"), "mobileApp": row.get("mobile_app"),
            "loyaltyProgram": loyalty, "unverifiedFlag": bool(re.search("confirm|verify", text, re.I)),
            "source": _source(row, "1_Brands", key),
        })
    return {"_meta": _meta(["1_Brands", "2_Loyalty_Programs"],
                           note='Brand profile text is reference information with many unconfirmed ("confirm"/"verify") '
                                "caveats; see `unverifiedFlag`."),
            "brands": brands}


def overview_reference(sheets):
    return {"budgets": budgets(sheets), "calendar": campaign_calendar(sheets), "competitors": competitor_brands(sheets)}
