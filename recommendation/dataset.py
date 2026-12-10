"""Load the supplied hackathon workbooks with spreadsheet and photo provenance."""

from collections import defaultdict
from pathlib import Path

from openpyxl import load_workbook


def read_pack(root: Path):
    inputs = {
        "brand": root / "01 Company brief" / "NXT24_N5_India_Part1_Company_Loyalty_Campaigns_Actions.xlsx",
        "reference": root / "02 Competitor information and sample signals" / "NXT24_N5_India_Part2_Competitor_Info.xlsx",
        "signals": root / "02 Competitor information and sample signals" / "NXT24_N5_India_Part2_Competitor_Signals_Real_Brands.xlsx",
    }
    sheets = {}
    for kind, path in inputs.items():
        workbook = load_workbook(path, read_only=True, data_only=True)
        try:
            for sheet in workbook:
                rows = ((number, list(values)) for number, values in enumerate(sheet.values, 1)
                        if any(value is not None for value in values))
                _, headers = next(rows, (0, []))
                sheets[kind, sheet.title] = [
                    {str(key): value for key, value in zip(headers, values) if key is not None}
                    | {"_row": number, "_sheet": sheet.title, "_workbook": path.name}
                    for number, values in rows
                ]
        finally:
            workbook.close()

    aliases = {row["brand"].casefold(): row["brand"] for row in sheets["reference", "1_Brands"]}
    photos = {file.stem.removesuffix("_photo"): file
              for file in (inputs["signals"].parent / "Posters").glob("PST-*_photo.jpg")}
    groups = defaultdict(list)
    channels = {"Emails": ("email_id", "body_text"), "SMS": ("sms_id", "message_text"),
                "WhatsApp": ("whatsapp_id", "message_text")}
    for sheet, (id_field, text_field) in channels.items():
        for row in sheets["signals", sheet]:
            brand = aliases.get(row["brand"].casefold(), row["brand"])
            groups[brand, row["offer_id"]].append({
                "id": row[id_field], "channel": sheet, "text": row[text_field],
                "title": row.get("subject"),
                "received_at": row["received_at"], "provenance": row["provenance"],
                "metros": row["received_in_seed_metros"], "poster_id": row["related_poster_id"],
                "sheet": sheet, "row": row["_row"], "workbook": row["_workbook"],
            })
    return sheets, dict(groups), photos
