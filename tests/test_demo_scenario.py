import json
import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient

from recommendation.api import create_app
from recommendation.dataset import read_pack
from recommendation.trending import map_trending_signals

DATASET = Path(os.environ.get("NXT24_DATASET_DIR", str(Path.home() / "Downloads/OneDrive_1_12-10-2026")))


class DemoScenarioTests(unittest.TestCase):
    @unittest.skipUnless((DATASET / "01 Company brief").is_dir(), "Challenge workbooks unavailable")
    def test_simulated_eligibility_is_isolated_from_replay_and_reviewable(self):
        with TemporaryDirectory() as directory, patch.dict(os.environ, {
            "NXT24_DATASET_DIR": str(DATASET), "NXT24_RUN_DB": str(Path(directory) / "runs.sqlite3"),
            "NXT24_STORE": "sqlite", "RECOMMENDATION_ENGINE": "local",
        }):
            client = TestClient(create_app())
            replay = client.post("/api/replay", json={}).json()
            baseline = next(event for event in replay["events"] if event["offer_id"] == "SB01")
            self.assertEqual(baseline["decision"]["action_id"], "A00")
            self.assertTrue(any(check["rule_id"] == "R30" for item in baseline["action_items"] for check in item["checks"]))
            response = client.post("/api/demo/eligible-recommendation")
            self.assertEqual(response.status_code, 200, response.text)
            demo = response.json()["event"]
            self.assertEqual(demo["decision"]["action_id"], "A06")
            self.assertEqual(demo["decision"]["total_cost_inr"], 63350)
            self.assertEqual(demo["decision"]["required_approver"], "Loyalty Marketing Manager")
            self.assertEqual(demo["decision"]["approval_status"], "pending")
            self.assertNotEqual(demo["review_id"], baseline["review_id"])
            self.assertEqual(client.get("/api/runs/latest").json()["run_id"], replay["run_id"])
            review = client.post(f"/api/reviews/{demo['review_id']}/decision", json={
                "status": "approved", "reviewer": "Demo reviewer",
            })
            self.assertEqual(review.status_code, 200, review.text)
            self.assertEqual(client.get("/api/decision-history").json()["entries"][0]["event_id"],
                             "SIMULATED/Starbucks India/SB01")

    @unittest.skipUnless((DATASET / "01 Company brief").is_dir(), "Challenge workbooks unavailable")
    def test_action_responses_resume_and_do_not_approve_the_campaign(self):
        with TemporaryDirectory() as directory, patch.dict(os.environ, {
            "NXT24_DATASET_DIR": str(DATASET), "NXT24_RUN_DB": str(Path(directory) / "runs.sqlite3"),
            "NXT24_STORE": "sqlite", "RECOMMENDATION_ENGINE": "local",
        }):
            client = TestClient(create_app())
            parent = client.post("/api/demo/eligible-recommendation").json()["event"]["review_id"]
            url = f"/api/reviews/{parent}/actions"
            actions = client.post(url).json()["actions"]
            self.assertEqual([(item["role"], item["action_id"]) for item in actions],
                             [("default", "A06"), ("alternative", "A11")])
            for item, outcome, comment in zip(actions, ("approved", "rejected"), ("Run small", "Too expensive")):
                response = client.post(f"/api/reviews/{item['review_id']}/decision", json={
                    "status": outcome, "reviewer": "Test reviewer", "reason": comment,
                })
                self.assertEqual(response.status_code, 200, response.text)
            resumed = client.post(url).json()["actions"]
            self.assertEqual([item["review_id"] for item in resumed], [item["review_id"] for item in actions])
            self.assertEqual([item["status"] for item in resumed], ["approved", "rejected"])
            self.assertEqual(client.get(f"/api/reviews/{parent}").json()["status"], "pending")
            history = client.get("/api/decision-history").json()["entries"]
            self.assertEqual({(item["action_id"], item["action_role"], item["reason"]) for item in history},
                             {("A06", "default", "Run small"), ("A11", "alternative", "Too expensive")})
            first_page = client.get("/api/decision-history?limit=1").json()
            entry = first_page["entries"][0]
            sibling = first_page["related_action_entries"][0]
            self.assertEqual(entry["action_group_id"], sibling["action_group_id"])
            self.assertEqual({entry["action_id"], sibling["action_id"]}, {"A06", "A11"})
            self.assertTrue(entry["signal_description"])
            self.assertEqual(sibling["signal_description"], entry["signal_description"])

    @unittest.skipUnless((DATASET / "01 Company brief").is_dir(), "Challenge workbooks unavailable")
    def test_trending_headline_examples(self):
        sheets, _, _ = read_pack(DATASET)
        examples = [
            ("Eggoz steps into cafe business with Gurugram outlet", "T04"),
            ("Starbucks offers 25% off coffee", "T02"),
            ("Starbucks: 2X Stars on Christmas coffee", "T28"),
            ("Starbucks launches a seasonal latte", "T22"),
            ("Starbucks raises prices for coffee", "T20"),
            ("Leopold Cafe loses licence in Mumbai", None),
            ("Starbucks latte recipe", None),
            ("CAFE 3 rules affect car prices", "excluded"),
        ]
        snapshot = {"items": [{"title": title, "url": f"https://news.google.com/{index}", "source": "Google News"}
                              for index, (title, _) in enumerate(examples)]}
        mapped = {item["title"]: item["trigger_mapping"]["id"] for item in map_trending_signals(snapshot, sheets)["items"]}
        self.assertEqual([mapped.get(title, "excluded") for title, _ in examples], [value for _, value in examples])

    def test_evaluator_requires_configured_token(self):
        with TemporaryDirectory() as directory, patch.dict(os.environ, {
            "NXT24_EVALUATOR_TOKEN": "test-token", "NXT24_RUN_DB": str(Path(directory) / "runs.sqlite3"),
            "NXT24_STORE": "sqlite", "RECOMMENDATION_ENGINE": "local",
        }):
            packet = json.loads(Path("examples/ccd-weekend.json").read_text())
            client = TestClient(create_app())
            url = "/api/recommendations/evaluate"
            self.assertEqual(client.post(url, json=packet).status_code, 401)
            self.assertEqual(client.post(url, json=packet, headers={"Authorization": "Bearer wrong"}).status_code, 401)
            self.assertEqual(client.post(url, json=packet, headers={"Authorization": "Bearer test-token"}).status_code, 200)
