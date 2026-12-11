"""The same storage contract, run against SQLite and against DynamoDB + S3 (mocked by moto)."""

import os
import tempfile
import threading
import unittest
import unittest.mock
from pathlib import Path

from recommendation.store import DynamoStore, SqliteStore, store_from_env

try:
    import boto3
    from moto import mock_aws
except ImportError:  # moto is a test-only dependency
    mock_aws = None

SNAPSHOT = {"event_id": "CCD/CC01", "trigger_id": "T28", "action_id": "A06", "total_cost_inr": 63350,
            "status": "recommend"}
MONITOR = {**SNAPSHOT, "event_id": "CCD/CC02", "action_id": "A00", "total_cost_inr": 0, "status": "monitor"}


class StoreContract:
    store = None

    def test_runs_latest_and_by_id(self):
        self.assertIsNone(self.store.latest_run())
        self.store.save_run({"run_id": "r1", "as_of": "2026-12-10", "events": [{"x": 1}]})
        self.store.save_run({"run_id": "r2", "as_of": "2026-12-14", "events": [{"x": 2}]})
        self.assertEqual(self.store.latest_run()["run_id"], "r2")
        self.assertEqual(self.store.get_run("r1")["events"], [{"x": 1}])
        self.assertIsNone(self.store.get_run("missing"))

    def test_large_run_round_trips(self):
        events = [{"offer": n, "text": "x" * 5000} for n in range(200)]  # ~1 MB: above DynamoDB's item limit
        self.store.save_run({"run_id": "big", "events": events})
        self.assertEqual(len(self.store.latest_run()["events"]), 200)

    def test_register_many_reviews_keeps_existing_status(self):
        self.store.register_review("kept", SNAPSHOT)
        self.store.record_review("kept", "approved", "Dipesh", "")
        self.store.register_reviews([("kept", SNAPSHOT)] + [(f"new{n}", MONITOR) for n in range(30)])
        self.assertEqual(self.store.get_review("kept")["status"], "approved")
        self.assertEqual(self.store.get_review("new29")["status"], "pending")

    def test_reregistering_refreshes_only_pending_action_points(self):
        first = {**SNAPSHOT, "action_points": [{"action_id": "A06", "total_cost_inr": 63350}]}
        later = {**SNAPSHOT, "action_id": "CHANGED", "action_points": [{"action_id": "A06", "total_cost_inr": 70000}]}
        self.store.register_review("p", first)
        self.store.register_review("p", later)
        decision = self.store.get_review("p")["decision"]
        self.assertEqual(decision["action_points"], later["action_points"])
        self.assertEqual(decision["action_id"], "A06")  # only the display costs change
        self.store.register_review("p", {**SNAPSHOT})  # no points -> cleared, as in SQLite
        self.assertEqual(self.store.get_review("p")["decision"]["action_points"], [])
        self.store.register_review("d", first)
        self.store.record_review("d", "approved", "Dipesh", "")
        self.store.register_review("d", later)
        self.assertEqual(self.store.get_review("d")["decision"]["action_points"], first["action_points"])

    def test_review_lifecycle(self):
        self.store.register_review("a", SNAPSHOT)
        self.store.register_review("a", {**SNAPSHOT, "action_id": "CHANGED"})  # idempotent
        record = self.store.get_review("a")
        self.assertEqual((record["status"], record["decision"]["action_id"]), ("pending", "A06"))
        reviewed = self.store.record_review("a", "approved", "Dipesh", "")
        self.assertEqual((reviewed["status"], reviewed["reviewer"]), ("approved", "Dipesh"))
        self.assertTrue(reviewed["reviewed_at"])
        with self.assertRaises(ValueError):
            self.store.record_review("a", "rejected", "Someone", "late")
        with self.assertRaises(LookupError):
            self.store.record_review("missing", "approved", "Dipesh", "")
        with self.assertRaises(LookupError):
            self.store.get_review("missing")

    def test_only_one_concurrent_review_wins(self):
        self.store.register_review("race", SNAPSHOT)
        outcomes, lock = [], threading.Lock()

        def attempt(name):
            try:
                self.store.record_review("race", "approved", name, "")
                result = "won"
            except ValueError:
                result = "lost"
            with lock:
                outcomes.append(result)

        threads = [threading.Thread(target=attempt, args=(f"r{i}",)) for i in range(5)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sorted(outcomes), ["lost"] * 4 + ["won"])

    def test_feedback_and_history(self):
        self.store.register_review("a", SNAPSHOT)
        self.store.register_review("b", MONITOR)
        self.store.register_review("pending-only", SNAPSHOT)
        self.store.record_review("a", "approved", "Dipesh", "")
        self.store.record_review("b", "rejected", "Dipesh", "Not now")
        record = self.store.add_feedback("a", {"provenance": "simulated", "comments": "looks good"})
        self.assertEqual(record["feedback"][0]["comments"], "looks good")
        self.store.add_feedback("a", {"provenance": "simulated", "comments": "second"})
        self.assertEqual(self.store.get_review("a")["feedback"][0]["comments"], "second")  # newest first
        with self.assertRaises(LookupError):
            self.store.add_feedback("missing", {"comments": "x"})

        history = self.store.list_history()
        self.assertEqual([entry["kind"] for entry in history["entries"]], ["feedback", "feedback", "review", "review"])
        self.assertNotIn("pending-only", {entry["review_id"] for entry in history["entries"]})
        self.assertEqual(history["entries"][0]["event_id"], "CCD/CC01")
        self.assertEqual(history["entries"][0]["feedback"]["comments"], "second")
        self.assertEqual(history["entries"][2]["review_id"], "b")
        self.assertEqual(history["entries"][2]["reason"], "Not now")

        reviews = self.store.list_history(kind="review")
        self.assertEqual([entry["review_id"] for entry in reviews["entries"]], ["b", "a"])
        page = self.store.list_history(limit=2, offset=1)
        self.assertEqual(len(page["entries"]), 2)
        self.assertTrue(page["has_more"])
        self.assertFalse(self.store.list_history(limit=2, offset=2)["has_more"])

    def test_live_scan(self):
        self.assertIsNone(self.store.latest_live_scan())
        self.store.save_live_scan({"captured_at": "1", "findings": []})
        self.store.save_live_scan({"captured_at": "2", "findings": [{"id": "x"}]})
        self.assertEqual(self.store.latest_live_scan()["captured_at"], "2")

    def test_manual_signals(self):
        for n in range(3):
            self.store.save_manual_signal({"signal_id": f"MAN-{n}", "title": f"t{n}",
                                           "captured_at": f"2026-12-1{n}T00:00:00+00:00"})
        self.assertEqual([s["signal_id"] for s in self.store.list_manual_signals()], ["MAN-2", "MAN-1", "MAN-0"])
        self.assertEqual(len(self.store.list_manual_signals(limit=2)), 2)
        self.assertIsNone(self.store.get_manual_signal("MAN-1")["analysis"])
        self.store.save_manual_analysis("MAN-1", {"decision": {"action_id": "A00"}})
        self.assertEqual(self.store.get_manual_signal("MAN-1")["analysis"]["decision"]["action_id"], "A00")
        self.assertTrue(next(s for s in self.store.list_manual_signals() if s["signal_id"] == "MAN-1")["analyzed"])
        with self.assertRaises(LookupError):
            self.store.get_manual_signal("MAN-404")

    def test_reasoning_cache(self):
        self.assertIsNone(self.store.cache_get("k"))
        self.store.cache_put("k", {"action_id": "A00", "total_cost_inr": 0, "ratio": 0.5})
        self.assertEqual(self.store.cache_get("k"), {"action_id": "A00", "total_cost_inr": 0, "ratio": 0.5})


class SqliteStoreTests(StoreContract, unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.store = SqliteStore(Path(self.directory.name) / "state.sqlite3")

    def tearDown(self):
        self.directory.cleanup()


@unittest.skipIf(mock_aws is None, "moto not installed")
class DynamoStoreTests(StoreContract, unittest.TestCase):
    def setUp(self):
        self.environment = unittest.mock.patch.dict(os.environ, {
            "AWS_ACCESS_KEY_ID": "test", "AWS_SECRET_ACCESS_KEY": "test", "AWS_DEFAULT_REGION": "us-west-2"})
        self.environment.start()
        self.mock = mock_aws()
        self.mock.start()
        # Same schema as infra/terraform/envs/dev/main.tf (aws_dynamodb_table.app_state).
        boto3.client("dynamodb", region_name="us-west-2").create_table(
            TableName="state", BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": name, "AttributeType": "S"}
                                  for name in ("pk", "sk", "gsi1pk", "gsi1sk")],
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}, {"AttributeName": "sk", "KeyType": "RANGE"}],
            GlobalSecondaryIndexes=[{
                "IndexName": "gsi1", "Projection": {"ProjectionType": "ALL"},
                "KeySchema": [{"AttributeName": "gsi1pk", "KeyType": "HASH"},
                              {"AttributeName": "gsi1sk", "KeyType": "RANGE"}],
            }],
        )
        boto3.client("s3", region_name="us-west-2").create_bucket(
            Bucket="runs", CreateBucketConfiguration={"LocationConstraint": "us-west-2"})
        self.store = DynamoStore("state", "runs", "us-west-2")

    def tearDown(self):
        self.mock.stop()
        self.environment.stop()

    def test_run_body_lives_in_s3_and_index_in_dynamodb(self):
        self.store.save_run({"run_id": "r1", "as_of": "2026-12-10", "events": []})
        item = self.store.table.get_item(Key={"pk": "RUN#r1", "sk": "META"})["Item"]
        self.assertEqual(item["s3_key"], "runs/r1.json.gz")
        self.assertNotIn("events", item)

    def test_expired_cache_entry_is_ignored(self):
        self.store.table.put_item(Item={"pk": "CACHE#old", "sk": "META", "result": "{}", "expires_at": 1})
        self.assertIsNone(self.store.cache_get("old"))


class SelectionTests(unittest.TestCase):
    def test_default_is_dynamodb_and_unknown_is_rejected(self):
        with unittest.mock.patch.dict(os.environ, {"NXT24_STORE": "", "NXT24_AWS_REGION": "us-west-2"}):
            self.assertIsInstance(store_from_env(), DynamoStore)
        with unittest.mock.patch.dict(os.environ, {"NXT24_STORE": "sqlite", "NXT24_RUN_DB": "/tmp/x.sqlite3"}):
            self.assertIsInstance(store_from_env(), SqliteStore)
        with unittest.mock.patch.dict(os.environ, {"NXT24_STORE": "postgres"}):
            with self.assertRaises(ValueError):
                store_from_env()


if __name__ == "__main__":
    unittest.main()
