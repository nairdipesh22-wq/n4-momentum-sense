import os
import json
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

os.environ["RECOMMENDATION_ENGINE"] = "local"  # keep tests off AWS
os.environ["NXT24_STORE"] = "sqlite"  # keep tests off AWS

from recommendation.api import app, create_app


class RecommendationApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.packet = json.loads(
            (Path(__file__).parents[1] / "examples" / "ccd-weekend.json").read_text()
        )
        self.route = "/api/recommendations/evaluate"

    def test_root_redirects_to_docs(self):
        response = self.client.get("/", follow_redirects=False)
        self.assertEqual(response.status_code, 307)
        self.assertEqual(response.headers["location"], "/docs")

    def test_monitor_contract_and_openapi(self):
        response = self.client.post(self.route, json=self.packet)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["action_id"], "A00")
        self.assertIn("R29", response.json()["justification"])
        self.assertIn(self.route, self.client.get("/openapi.json").json()["paths"])

    def test_rejects_boolean_cost_and_duplicate_ids(self):
        self.packet["candidates"][0]["total_cost_inr"] = True
        self.assertEqual(self.client.post(self.route, json=self.packet).status_code, 422)
        self.packet["candidates"][0]["total_cost_inr"] = 0
        self.packet["candidates"][1]["candidate_id"] = self.packet["candidates"][0]["candidate_id"]
        self.assertEqual(self.client.post(self.route, json=self.packet).status_code, 422)

    def test_needs_data_preserves_missing_inputs_in_monitor_output(self):
        self.packet["candidates"][1].update(
            status="needs_data",
            checks=[{"rule_id": "R26", "reason": "Consent data unavailable."}],
        )
        response = self.client.post(self.route, json=self.packet)
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["status"], "monitor")
        self.assertEqual(body["rejected_candidates"][1]["status"], "needs_data")
        self.assertIn("Consent data unavailable", body["justification"])

    def test_injected_selector_keeps_cost_and_approval_from_upstream(self):
        self.packet["candidates"][1].update(
            status="allowed", checks=[], required_approver="Loyalty Marketing Manager"
        )
        client = TestClient(create_app(lambda _: {
            "candidate_id": "alternative-A11",
            "justification": "A narrowly targeted pilot is the only eligible campaign.",
            "total_cost_inr": 0,
        }))
        response = client.post(self.route, json=self.packet)
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual((body["action_id"], body["total_cost_inr"]), ("A11", 215000))
        self.assertEqual(body["approval_status"], "pending")
        self.assertEqual(body["selection_mode"], "ai")
