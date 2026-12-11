import json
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


class ReviewTests(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(tempfile.TemporaryDirectory())
        with patch.dict(os.environ, {"NXT24_RUN_DB": str(Path(folder) / "test.sqlite3")}):
            self.client = TestClient(create_app())
        self.packet = json.loads((Path(__file__).parents[1] / "examples/ccd-weekend.json").read_text())

    def evaluate(self):
        response = self.client.post("/api/recommendations/evaluate", json=self.packet)
        self.assertEqual(response.status_code, 200)
        return "/api/reviews/" + response.json()["review_id"]

    def test_review_survives_repeat_evaluation_and_prevents_overwrite(self):
        path = self.evaluate()
        rejected = {"status": "rejected", "reason": "Already covered.", "reviewer": "Test reviewer"}
        self.assertEqual(self.client.post(path + "/decision", json={**rejected, "reason": ""}).status_code, 422)
        self.assertEqual(self.client.post(path + "/decision", json=rejected).json()["status"], "rejected")
        self.assertEqual(self.evaluate(), path)
        approval = {"status": "approved", "reviewer": "Test reviewer"}
        self.assertEqual(self.client.post(path + "/decision", json=approval).status_code, 409)
        self.assertEqual(self.client.get(path).json()["reason"], "Already covered.")

    def test_measured_feedback_requires_approved_campaign_and_preserves_zero(self):
        candidate = self.packet["candidates"][0]
        candidate.update(status="allowed", checks=[])
        path = self.evaluate()
        feedback = {"provenance": "measured", "clicks": 0, "comments": "Analytics export."}
        self.assertEqual(self.client.post(path + "/feedback", json=feedback).status_code, 409)
        approval = {"status": "approved", "reviewer": "Test reviewer"}
        self.assertEqual(self.client.post(path + "/decision", json=approval).status_code, 200)
        self.assertEqual(self.client.post(path + "/feedback", json={**feedback, "comments": ""}).status_code, 422)
        self.assertEqual(self.client.post(path + "/feedback", json=feedback).status_code, 200)
        row = self.client.get(path).json()["feedback"][0]
        self.assertEqual(row["clicks"], 0)
        self.assertIsNone(row["conversions"])

    def test_monitor_feedback_rejects_measured_and_invalid_metrics(self):
        path = self.evaluate()
        self.client.post(path + "/decision", json={"status": "approved", "reviewer": "Test reviewer"})
        self.assertEqual(self.client.post(path + "/feedback", json={
            "provenance": "measured", "clicks": 1, "comments": "Source",
        }).status_code, 409)
        self.assertEqual(self.client.post(path + "/feedback", json={
            "provenance": "simulated", "actual_spend": -1,
        }).status_code, 422)
        response = self.client.post(path + "/feedback", json={"provenance": "simulated", "clicks": 0})
        self.assertEqual(response.json()["feedback"][0]["clicks"], 0)

    def test_history_shows_only_recorded_events_and_supports_filters(self):
        self.assertEqual(self.client.get("/api/decision-history").json()["entries"], [])
        path = self.evaluate()
        self.assertEqual(self.client.get("/api/decision-history").json()["entries"], [])
        self.client.post(path + "/decision", json={
            "status": "rejected", "reviewer": "Reviewer", "reason": "Already covered.",
        })
        self.client.post(path + "/feedback", json={"provenance": "simulated", "clicks": 0})
        recent = self.client.get("/api/decision-history?limit=1").json()
        self.assertTrue(recent["has_more"])
        self.assertEqual(recent["entries"][0]["feedback"]["clicks"], 0)
        older = self.client.get("/api/decision-history?limit=1&offset=1").json()
        self.assertEqual(older["entries"][0]["status"], "rejected")
        self.assertFalse(older["has_more"])
        filtered = self.client.get("/api/decision-history?kind=review").json()
        self.assertEqual([item["reason"] for item in filtered["entries"]], ["Already covered."])

    @unittest.skipUnless(DATASET.is_dir(), "Local challenge data unavailable")
    def test_replay_exposes_stable_review_id(self):
        payload = {"as_of": "2026-12-10T07:00:00+05:30", "planning_audience": 1000}
        first = self.client.post("/api/replay", json=payload).json()
        second = self.client.post("/api/replay", json=payload).json()
        ids = lambda replay: {event["offer_id"]: event["review_id"] for event in replay["events"]}
        self.assertNotEqual(first["run_id"], second["run_id"])
        self.assertEqual(ids(first), ids(second))
