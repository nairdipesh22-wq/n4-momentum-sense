import os
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

os.environ["RECOMMENDATION_ENGINE"] = "local"  # keep tests off AWS
os.environ["NXT24_STORE"] = "sqlite"  # keep tests off AWS

from recommendation.api import create_app
from recommendation.pipeline import detect_trigger, estimate, offer_window

DATASET = Path(os.getenv("NXT24_DATASET_DIR", Path.home() / "Downloads" / "OneDrive_1_12-10-2026"))


class ReplayTests(unittest.TestCase):
    def test_offer_range_and_seasonal_trigger(self):
        text = "Start 2027 with a Stars streak: five visits between January 4 and January 17 for 150 bonus Stars."
        window = offer_window(text, 2026)
        self.assertEqual(window, (date(2027, 1, 4), date(2027, 1, 17)))
        self.assertEqual(detect_trigger(text, window), "T28")
        self.assertIsNone(offer_window("Start 2027 on the app", 2026))
        self.assertIsNone(offer_window("Offer from January 17 to January 4", 2026))

    def test_excluded_gift_cards_do_not_override_festival_points(self):
        text = "Earn 2X Stars on December 24. Gift card purchases excluded."
        window = offer_window(text, 2026)
        self.assertEqual(window, (date(2026, 12, 24), date(2026, 12, 24)))
        self.assertEqual(detect_trigger(text, window), "T28")
        voucher = "Buy Rs 2,000 in e-gift cards between December 14 and 23 to earn bonus Stars."
        self.assertEqual(detect_trigger(voucher, offer_window(voucher, 2026)), "T11")

    def test_cost_uses_participation_midpoint_and_allowed_media(self):
        action = dict(action_id="A05", participation_low_pct=6, participation_high_pct=10,
                      fixed_cost_inr=150000, send_cost_per_1000_inr=350,
                      reward_cost_per_participant_inr=80, media_budget_low_inr=1000,
                      media_budget_high_inr=3000)
        self.assertEqual(estimate(action, 1000), {"fixed": 150000, "sends": 350, "rewards": 6400, "media": 2000})

    @unittest.skipUnless((DATASET / "01 Company brief").is_dir(), "Local challenge data unavailable")
    def test_workbook_replay_timing_overlap_and_persistence(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"NXT24_DATASET_DIR": str(DATASET),
                                        "NXT24_RUN_DB": str(Path(directory) / "runs.sqlite3")}):
                client = TestClient(create_app())

            self.assertEqual(client.get("/dashboard").status_code, 200)
            self.assertEqual(client.get("/api/runs/latest").status_code, 404)
            self.assertEqual(client.get("/api/posters/PST-02").headers["content-type"], "image/jpeg")

            def replay(day):
                response = client.post("/api/replay", json={"as_of": f"2026-12-{day}T07:00:00+05:30"})
                self.assertEqual(response.status_code, 200)
                payload = response.json()
                self.assertEqual(payload["counts"], {"sheets": 41, "offers": 31, "images": 14, "messages": 66})
                self.assertEqual(client.get("/api/runs/latest").json()["run_id"], payload["run_id"])
                return next(event for event in payload["events"] if event["offer_id"] == "SB04")

            initial = replay(10)
            self.assertEqual(initial["decision"]["next_review_at"], "2026-12-14T07:00:00+05:30")
            self.assertEqual(len(initial["evidence"]), 3)
            self.assertEqual(initial["poster_ids"], ["PST-02"])
            self.assertEqual([(item["role"], item["action_id"], item["status"]) for item in initial["action_items"]],
                             [("default", "A06", "not_evaluated"), ("alternative", "A11", "not_evaluated")])
            later = replay(14)
            self.assertIn("New Year Reset", later["decision"]["justification"])
            self.assertEqual({row["action_id"] for row in later["estimates"]}, {"A06", "A11"})
            self.assertEqual(later["decision"]["action_id"], "A00")
