import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

os.environ["RECOMMENDATION_ENGINE"] = "local"  # keep tests off AWS
os.environ["NXT24_STORE"] = "sqlite"  # keep tests off AWS

from recommendation.api import create_app
from recommendation.live_comparison import comparison_trigger

DATASET = Path(os.getenv("NXT24_DATASET_DIR", Path.home() / "Downloads" / "OneDrive_1_12-10-2026"))


class LiveComparisonTests(unittest.TestCase):
    def test_a_generic_coupon_heading_does_not_get_a_trigger(self):
        self.assertIsNone(comparison_trigger({"evidence_text": "Latest coffee coupons"}))
        self.assertIsNone(comparison_trigger({"evidence_text": "Buy an e-gift card for someone."}))
        self.assertIsNone(comparison_trigger({"evidence_text": "Earn bonus Stars tonight."}))
        self.assertEqual(comparison_trigger({"evidence_text": "Earn 2X Stars on Christmas."}), "T28")

    @unittest.skipUnless((DATASET / "01 Company brief").is_dir(), "Local challenge data unavailable")
    def test_saved_blue_tokai_finding_maps_to_conditional_workbook_options(self):
        finding = {"signal_id": "live-blue-tokai", "brand": "Blue Tokai",
                   "evidence_text": "Amaltas Blend · discounted variants",
                   "details": {"variants": [{"listed_price": "300", "compare_at_price": "400"}]}}
        with tempfile.TemporaryDirectory() as directory:
            settings = {"NXT24_DATASET_DIR": str(DATASET),
                        "NXT24_RUN_DB": str(Path(directory) / "runs.sqlite3")}
            with patch.dict(os.environ, settings):
                client = TestClient(create_app())
            with patch("recommendation.api.run_live_watch", return_value={"findings": [finding], "sources": []}):
                scan = client.post("/api/live-watch")
                self.assertEqual(scan.status_code, 200)
            mapping = scan.json()["findings"][0]["trigger_mapping"]
            self.assertEqual((mapping["id"], mapping["status"]), ("T02", "possible_match"))
            self.assertEqual((mapping["default_action_id"], mapping["alternative_action_id"]), ("A12", "A11"))
            preview = scan.json()["findings"][0]["action_preview"]
            self.assertEqual([(item["role"], item["action_id"], item["name"]) for item in preview], [
                ("default", "A12", "Value reassurance messaging"),
                ("alternative", "A11", "Streak challenge"),
            ])
            self.assertEqual(client.get("/api/live-watch/latest").json()["findings"][0]["trigger_mapping"], mapping)
            path = "/api/live-watch/live-blue-tokai/comparison"
            response = client.get(path, params={"audience": 1000})
            self.assertEqual(response.status_code, 200)
            comparison = response.json()
            self.assertEqual(comparison["trigger"]["id"], "T02")
            self.assertEqual(comparison["decision"], {"action_id": "A00", "status": "watch", "total_inr": 0})
            self.assertEqual([a["id"] for a in comparison["options"]], ["A12", "A11"])
            self.assertEqual([(a["role"], a["action_id"]) for a in comparison["action_items"]],
                             [("default", "A12"), ("alternative", "A11")])
            for option in comparison["options"]:
                self.assertEqual(option["status"], "conditional")
                self.assertEqual(option["total_inr"], sum(option["cost_inr"].values()))
            self.assertEqual(client.get(path, params={"audience": 0}).status_code, 422)
            self.assertEqual(client.get("/api/live-watch/missing/comparison").status_code, 404)
