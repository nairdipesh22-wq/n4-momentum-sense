import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

os.environ["RECOMMENDATION_ENGINE"] = "local"  # keep tests off AWS
os.environ["NXT24_STORE"] = "sqlite"  # keep tests off AWS

from recommendation.api import create_app
from recommendation.insights import ranked_facts, summarize_rank

DATASET = Path(os.getenv("NXT24_DATASET_DIR", Path.home() / "Downloads" / "OneDrive_1_12-10-2026"))


class InsightTests(unittest.TestCase):
    def test_signal_counts_are_distinct_and_offers_are_separate(self):
        def obs(key, channel="SMS", status="mapped"):
            return {"id": key, "channel": channel, "trigger_mapping": {"status": status, "trigger_id": "T28"}}

        replay = {"events": [
            {"decision": {"event_id": "one"}, "evidence": [obs("A"), obs("A"), obs("B", "Emails")]},
            {"decision": {"event_id": "two"}, "evidence": [obs("C"), obs("D", status="text_mismatch")]},
        ]}
        facts = ranked_facts(replay, "SMS", {"T28": "Competitor festival points promotion"})
        self.assertEqual(facts["rows"][0]["signals"], 2)
        self.assertEqual(facts["rows"][0]["offers"], 2)
        self.assertEqual(facts["excluded"], 1)

    def test_model_can_select_emphasis_but_cannot_supply_numbers(self):
        facts = {"rows": [{"id": "T28", "signals": 16, "offers": 7}], "excluded": 2}
        self.assertEqual(summarize_rank(facts)["mode"], "rules")
        self.assertIn("T28 covers 7", summarize_rank(facts, lambda _: "breadth")["summary"])
        failed = summarize_rank(facts, lambda _: "There were 100 matches")
        self.assertEqual(failed["mode"], "fallback")
        self.assertNotIn("100", failed["summary"])

    @unittest.skipUnless(DATASET.is_dir(), "Local challenge data unavailable")
    def test_saved_replay_endpoint_uses_real_data(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"NXT24_RUN_DB": str(Path(directory) / "test.sqlite3")}):
                client = TestClient(create_app(insight_selector=lambda _: "breadth"))
            run = client.post("/api/replay", json={}).json()
            self.assertEqual(client.get("/api/insights/config").json(), {"model_available": True})
            result = client.post("/api/runs/" + run["run_id"] + "/trigger-insight").json()
            self.assertEqual(result["mode"], "model_assisted")
            self.assertIn("T08 covers 9, T28 covers 7", result["summary"])
            self.assertTrue(all(item["insight"]["mode"] == "rules" for item in run["events"]))
