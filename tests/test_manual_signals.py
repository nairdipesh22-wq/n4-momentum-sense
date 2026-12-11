import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

os.environ["RECOMMENDATION_ENGINE"] = "local"  # keep tests off AWS
os.environ["NXT24_STORE"] = "sqlite"  # keep tests off AWS

from recommendation.api import create_app

DATASET = Path(os.getenv("NXT24_DATASET_DIR", Path.home() / "Downloads" / "OneDrive_1_12-10-2026"))


class ManualSignalTests(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(tempfile.TemporaryDirectory())
        with patch.dict(os.environ, {"NXT24_RUN_DB": str(Path(folder) / "manual.sqlite3")}):
            self.client = TestClient(create_app())
        self.packet = {
            "title": "Festive double points", "signal_type": "competitor_offer",
            "description": "Coffee loyalty campaign", "source_name": "Demo message",
            "evidence_excerpt": "Christmas offer: Earn 2X Stars on December 24.",
            "provenance": "simulated", "brand": "Starbucks India",
            "offer_start": "2026-12-24", "offer_end": "2026-12-24", "markets": "delhi NCR",
        }

    def test_source_validation_and_no_implicit_analysis(self):
        endpoint = "/api/manual-signals"
        for changes in ({"provenance": "source_backed"}, {"source_url": "javascript:alert(1)"},
                        {"offer_end": "2026-12-23"}, {"evidence_excerpt": " "}):
            self.assertEqual(self.client.post(endpoint, json={**self.packet, **changes}).status_code, 422)
        saved = self.client.post(endpoint, json={**self.packet, "provenance": "source_backed",
                                                 "source_url": "https://example.com/offer"})
        self.assertEqual(saved.status_code, 201)
        self.assertIsNone(saved.json()["analysis"])
        self.assertFalse(self.client.get(endpoint).json()["signals"][0]["analyzed"])
        page = self.client.get("/dashboard/signals")
        self.assertEqual(page.text.count('id="manual-form"'), 1)

    @unittest.skipUnless(DATASET.is_dir(), "Local challenge data unavailable")
    def test_analysis_reuses_workbook_options_and_links_review_history(self):
        saved = self.client.post("/api/manual-signals", json=self.packet).json()
        path = "/api/manual-signals/" + saved["signal_id"]
        payload = {"as_of": "2026-12-10T07:00:00+05:30", "planning_audience": 1000}
        result = self.client.post(path + "/analyze", json=payload)
        self.assertEqual(result.status_code, 200)
        event = result.json()
        self.assertEqual(event["window"], ["2026-12-24", "2026-12-24"])
        self.assertEqual(event["metros"], ["Delhi NCR"])
        self.assertEqual(event["decision"]["trigger_id"], "T28")
        self.assertEqual(event["decision"]["action_id"], "A00")
        self.assertEqual([item["action_id"] for item in event["action_items"]], ["A06", "A11"])
        self.assertIn("R08", event["decision"]["justification"])
        review = self.client.post("/api/reviews/" + event["review_id"] + "/decision",
                                  json={"status": "approved", "reviewer": "Reviewer"})
        self.assertEqual(review.json()["status"], "approved")
        self.assertEqual(self.client.get(path).json()["analysis"]["review_id"], event["review_id"])
        self.assertEqual(self.client.get("/api/decision-history").json()["entries"][0]["review_id"], event["review_id"])
