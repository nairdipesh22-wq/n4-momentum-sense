import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

os.environ["RECOMMENDATION_ENGINE"] = "local"  # keep tests off AWS

from recommendation.api import create_app
from recommendation.cultural_events import associated_findings

DATASET = Path(os.getenv("NXT24_DATASET_DIR", Path.home() / "Downloads" / "OneDrive_1_12-10-2026"))


class CulturalEventsTests(unittest.TestCase):
    def test_generic_city_and_coffee_words_are_not_overlap(self):
        finding = {"signal_id": "live-1", "brand": "Blue Tokai", "evidence_url": "https://example.com"}
        event = {"terms": ("secret santa",)}
        self.assertFalse(associated_findings(event, [{**finding, "evidence_text": "Coffee deal in Delhi"}]))
        self.assertEqual(associated_findings(event, [{**finding, "evidence_text": "Secret Santa workshop"}])[0]["status"],
                         "related_mention")

    @unittest.skipUnless(DATASET.is_dir(), "Local challenge data unavailable")
    def test_calendar_filters_and_respects_workbook_send_freeze(self):
        with tempfile.TemporaryDirectory() as folder:
            with patch.dict(os.environ, {"NXT24_RUN_DB": str(Path(folder) / "cultural.sqlite3")}):
                client = TestClient(create_app())
            response = client.get("/api/cultural-events", params={"as_of": "2026-12-10", "days": 45})
            self.assertEqual(response.status_code, 200)
            events = {item["name"]: item for item in response.json()["events"]}
            self.assertEqual(events["Christmas Day"]["status"], "restricted")
            self.assertEqual(events["Christmas Day"]["action_items"], [])
            self.assertEqual(events["Christmas Day"]["guardrails"][0]["id"], "R06")
            self.assertEqual(events["Secret Santa & Holiday Gifting"]["status"], "restricted")
            self.assertEqual(events["Secret Santa & Holiday Gifting"]["action_items"], [])
            self.assertEqual({rule["id"] for rule in events["Lohri content"]["guardrails"]}, {"R29", "R16"})
            self.assertEqual(events["Lohri content"]["trigger"]["id"], "T31")
            self.assertEqual([item["action_id"] for item in events["Lohri content"]["action_items"]], ["A07", "A06"])
            self.assertEqual(events["Margazhi Music & Sabha Season"]["provenance"], "supplied_unverified")
            self.assertEqual(events["Margazhi Music & Sabha Season"]["days_remaining"], 6)
            self.assertEqual(events["Margazhi Music & Sabha Season"]["hours_until_event_date"], 137)
            self.assertEqual(response.json()["scenario_time_ist"], "07:00")
            self.assertEqual(events["Lohri content"]["overlap_status"], "scan_unavailable")
            chennai = client.get("/api/cultural-events", params={"market": "Chennai"}).json()["events"]
            self.assertTrue(chennai)
            self.assertTrue(all("Chennai" in item["markets"] for item in chennai))
