import json
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from recommendation.agentcore import create_agentcore_app

EXAMPLE = Path(__file__).resolve().parents[1] / "examples" / "ccd-weekend.json"


class AgentCoreContractTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(create_agentcore_app())
        self.packet = json.loads(EXAMPLE.read_text(encoding="utf-8"))

    def test_ping_reports_healthy(self):
        response = self.client.get("/ping")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "Healthy"})

    def test_invocation_returns_monitor_decision(self):
        response = self.client.post("/invocations", json=self.packet)
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["action_id"], "A00")
        self.assertEqual(body["status"], "monitor")
        self.assertIsNone(body["review_id"])

    def test_invocation_accepts_wrapped_packet(self):
        response = self.client.post("/invocations", json={"recommendation_input": self.packet})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["action_id"], "A00")

    def test_malformed_packet_returns_422(self):
        response = self.client.post("/invocations", json={"event_id": "x"})
        self.assertEqual(response.status_code, 422)


if __name__ == "__main__":
    unittest.main()
