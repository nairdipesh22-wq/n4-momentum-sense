import json
import os
import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

os.environ["RECOMMENDATION_ENGINE"] = "local"  # keep tests off AWS

from recommendation import pipeline
from recommendation.agent import decide
from recommendation.agentcore import create_agentcore_app
from recommendation.reasoning import explain
from recommendation.reviews import register_decision, review_tables
from recommendation.workflow import build_recommendation_graph

ROOT = Path(__file__).resolve().parents[1]
PACKET = json.loads((ROOT / "examples" / "ccd-weekend.json").read_text())
CATALOG = [{"trigger_id": "T28", "name": "Festival points", "condition_text": "Points multiplier"},
           {"trigger_id": "T11", "name": "Gift cards", "condition_text": "Gift card bonus"}]
DATASET = Path(os.getenv("NXT24_DATASET_DIR", Path.home() / "Downloads" / "OneDrive_1_12-10-2026"))


def note(**overrides):
    return {"summary": "CCD runs 2X Beans on 19-20 Dec.", "reasoning": "R29 and R30 block both actions.",
            "watch_next": ["Audience overlap", " "], "suggested_trigger": None,
            "confidence": "high", "model": "fake-model", **overrides}


def suggestion(trigger_id, *met):
    return {"trigger_id": trigger_id,
            "conditions": [{"condition": f"condition {i}", "met": value} for i, value in enumerate(met)]}


class ExplainTests(unittest.TestCase):
    def test_note_is_added_without_changing_the_decision(self):
        decision = decide(PACKET)
        result = explain(PACKET, decision, lambda context: note())
        self.assertEqual({k: v for k, v in result.items() if k != "reasoning"}, decision)
        self.assertEqual(result["reasoning"]["mode"], "ai")
        self.assertEqual(result["reasoning"]["model"], "fake-model")
        self.assertEqual(result["reasoning"]["watch_next"], ["Audience overlap"])

    def test_reasoner_sees_signals_and_decision(self):
        seen = {}
        packet = {**PACKET, "signals": [{"id": "S1", "text": "2X Beans"}], "trigger_catalog": CATALOG}
        explain(packet, decide(packet), lambda context: seen.update(context) or note())
        self.assertEqual(seen["competitor_messages"], [{"id": "S1", "text": "2X Beans"}])
        self.assertEqual(seen["decision"]["action_id"], "A00")
        self.assertEqual(seen["trigger_catalog"], CATALOG)

    def test_failure_leaves_decision_unchanged(self):
        decision = decide(PACKET)

        def broken(context):
            raise TimeoutError("model timed out")

        self.assertEqual(explain(PACKET, decision, broken), decision)
        self.assertEqual(explain(PACKET, decision, lambda context: {"summary": 1}), decision)

    def test_suggested_trigger_needs_catalog_id_all_conditions_and_unmatched(self):
        unmatched = {**PACKET, "trigger_id": "UNMATCHED", "trigger_catalog": CATALOG}

        def run(packet, proposed):
            return explain(packet, decide(packet), lambda c: note(suggested_trigger=proposed))["reasoning"]

        kept = run(unmatched, suggestion("T11", True, True))
        self.assertEqual(kept["suggested_trigger_id"], "T11")
        self.assertEqual(len(kept["suggested_trigger_conditions"]), 2)
        self.assertIsNone(run(unmatched, suggestion("T11", True, False))["suggested_trigger_id"])
        self.assertIsNone(run(unmatched, suggestion("T11"))["suggested_trigger_id"])
        self.assertIsNone(run(unmatched, suggestion("T99", True))["suggested_trigger_id"])
        matched = {**PACKET, "trigger_catalog": CATALOG}
        self.assertIsNone(run(matched, suggestion("T11", True))["suggested_trigger_id"])

    def test_graph_runs_reasoning_after_selection(self):
        graph = build_recommendation_graph(reasoner=lambda context: note())
        result = graph.invoke({"recommendation_input": PACKET})["recommendation"]
        self.assertEqual(result["action_id"], "A00")
        self.assertIn("reasoning", result)
        plain = build_recommendation_graph().invoke({"recommendation_input": PACKET})["recommendation"]
        self.assertNotIn("reasoning", plain)

    def test_review_id_ignores_the_note(self):
        decision = decide(PACKET)
        with closing(sqlite3.connect(":memory:")) as connection:
            review_tables(connection)
            first = register_decision(connection, decision, {"source": "test"})
            second = register_decision(connection, {**decision, "reasoning": note()}, {"source": "test"})
        self.assertEqual(first, second)

    def test_agentcore_returns_note(self):
        client = TestClient(create_agentcore_app(reasoner=lambda context: note()))
        body = client.post("/invocations", json={**PACKET, "signals": [{"id": "S1", "text": "x"}]}).json()
        self.assertEqual(body["action_id"], "A00")
        self.assertEqual(body["reasoning"]["summary"], "CCD runs 2X Beans on 19-20 Dec.")


class CacheTests(unittest.TestCase):
    def test_identical_packets_reuse_the_note(self):
        calls = []

        class Graph:
            def invoke(self, state):
                calls.append(1)
                return {**state, "recommendation": {**decide(state["recommendation_input"]), "reasoning": note()}}

        with tempfile.TemporaryDirectory() as directory:
            cached = pipeline.CachedGraph(Graph(), Path(directory) / "db.sqlite3", "test")
            first = cached.invoke({"recommendation_input": PACKET})
            second = cached.invoke({"recommendation_input": PACKET})
            other = cached.invoke({"recommendation_input": {**PACKET, "event_id": "OTHER"}})
        self.assertEqual(len(calls), 2)
        self.assertEqual(cached.hits, 1)
        self.assertEqual(first["recommendation"], second["recommendation"])
        self.assertEqual(other["recommendation"]["event_id"], "OTHER")

    def test_results_without_a_note_are_not_cached(self):
        calls = []

        class Graph:
            def invoke(self, state):
                calls.append(1)
                return {**state, "recommendation": decide(state["recommendation_input"])}

        with tempfile.TemporaryDirectory() as directory:
            cached = pipeline.CachedGraph(Graph(), Path(directory) / "db.sqlite3", "test")
            cached.invoke({"recommendation_input": PACKET})
            cached.invoke({"recommendation_input": PACKET})
        self.assertEqual(len(calls), 2)


@unittest.skipUnless(DATASET.is_dir(), "Local challenge data unavailable")
class ReplayReasoningTests(unittest.TestCase):
    def test_replay_sends_signals_and_shows_notes(self):
        packets, lock = [], threading.Lock()

        def fake(context):
            with lock:
                packets.append(context)
            return note()

        graph = build_recommendation_graph(reasoner=fake)
        with tempfile.TemporaryDirectory() as directory, \
                mock.patch.object(pipeline, "configured_recommendation_graph", return_value=graph):
            result = pipeline.run_replay(DATASET, Path(directory) / "db.sqlite3",
                                         pipeline.datetime(2026, 12, 14, 7, tzinfo=pipeline.IST), 1000)
            cached = pipeline.run_replay(DATASET, Path(directory) / "db.sqlite3",
                                         pipeline.datetime(2026, 12, 14, 7, tzinfo=pipeline.IST), 1000)
        events = result["events"]
        self.assertEqual(len(packets), len(events))  # second replay served from the cache
        self.assertTrue(all(event["reasoning"]["mode"] == "ai" for event in events))
        self.assertTrue(all(event["decision"]["action_id"] == "A00" for event in events))
        self.assertTrue(all(context["competitor_messages"] for context in packets))
        self.assertTrue(all(len(context["trigger_catalog"]) == 32 for context in packets))
        self.assertEqual([e["decision"] for e in cached["events"]], [e["decision"] for e in events])
        self.assertEqual([e["review_id"] for e in cached["events"]], [e["review_id"] for e in events])


if __name__ == "__main__":
    unittest.main()
