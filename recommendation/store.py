"""Persistent app state behind one interface, with SQLite and DynamoDB + S3 backends.

What is stored:

- replay runs (the full result of POST /api/replay)
- recommendation reviews and feedback, and the decision history built from them
- manual signals and their analyses
- the latest Live Watch scan
- the reasoning-note cache

Choose the backend with NXT24_STORE=dynamodb (default, AWS) or NXT24_STORE=sqlite (local file).

DynamoDB layout (single table, keys pk/sk, sparse index gsi1 = gsi1pk/gsi1sk):

    RUN#<run_id>        META                  run index item; gzip JSON body in S3 runs/<run_id>.json.gz
                                              gsi1: RUN / <created_at>#<run_id>
    REVIEW#<review_id>  META                  decision snapshot, status, reviewer, reason
                                              gsi1 (once reviewed): HISTORY / <reviewed_at>#1#<review_id>
    REVIEW#<review_id>  FEEDBACK#<at>#<uuid>  feedback data, with a copy of the decision snapshot
                                              gsi1: HISTORY / <recorded_at>#2#<uuid>
    SIGNAL#<signal_id>  META                  manual signal and its analysis
                                              gsi1: SIGNAL / <captured_at>#<signal_id>
    LIVE_WATCH          LATEST                latest Live Watch scan
    CACHE#<key>         META                  cached recommendation with a note; expires_at TTL

Runs go to S3 because one run is about 5 KB per offer, and DynamoDB items stop at 400 KB.
"""

import gzip
import json
import os
import sqlite3
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Protocol
from uuid import uuid4

DEFAULT_SQLITE_PATH = Path("runtime/nxt24.sqlite3")
DEFAULT_DYNAMODB_TABLE = "nxt24-momentum-sense-dev"
DEFAULT_RUNS_BUCKET = "nxt24-momentum-sense-dev-881904536864-us-west-2"
DEFAULT_AWS_REGION = "us-west-2"
CACHE_TTL_SECONDS = 30 * 24 * 3600
STORES = ("sqlite", "dynamodb")


def timestamp() -> str:
    return datetime.now(timezone.utc).isoformat()


class Store(Protocol):
    name: str

    def save_run(self, result: dict) -> None: ...
    def latest_run(self) -> dict | None: ...
    def get_run(self, run_id: str) -> dict | None: ...

    def register_review(self, review_id: str, snapshot: dict) -> None: ...
    def register_reviews(self, reviews: list[tuple[str, dict]]) -> None: ...
    def get_review(self, review_id: str) -> dict: ...
    def record_review(self, review_id: str, status: str, reviewer: str, reason: str) -> dict: ...
    def add_feedback(self, review_id: str, data: dict) -> dict: ...
    def list_history(self, kind: str = "all", limit: int = 20, offset: int = 0) -> dict: ...

    def save_live_scan(self, scan: dict) -> None: ...
    def latest_live_scan(self) -> dict | None: ...

    def save_manual_signal(self, signal: dict) -> None: ...
    def list_manual_signals(self, limit: int = 100) -> list[dict]: ...
    def get_manual_signal(self, signal_id: str) -> dict: ...
    def save_manual_analysis(self, signal_id: str, analysis: dict) -> None: ...

    def cache_get(self, key: str) -> dict | None: ...
    def cache_put(self, key: str, value: dict) -> None: ...


def history_entry(kind, review_id, snapshot, recorded_at, status=None, reviewer=None, reason=None, feedback=None):
    return {
        "kind": kind, "review_id": review_id, "recorded_at": recorded_at,
        "event_id": snapshot["event_id"], "signal_name": snapshot.get("signal_name"),
        "signal_description": snapshot.get("signal_description"),
        "trigger_id": snapshot["trigger_id"],
        "action_id": snapshot["action_id"], "total_cost_inr": snapshot["total_cost_inr"],
        "action_points": snapshot.get("action_points") or [],
        "review_scope": snapshot.get("review_scope"), "action_role": snapshot.get("action_role"),
        "action_group_id": snapshot.get("action_group_id"), "action_review_ids": snapshot.get("action_review_ids") or [],
        "status": status, "reviewer": reviewer, "reason": reason, "feedback": feedback,
    }


# --------------------------------------------------------------------------- SQLite

# Re-registering a pending review refreshes only its display costs (action_points); the rest of the
# snapshot and every decided review are left as they were.
UPSERT_REVIEW = """INSERT INTO recommendation_reviews (id, decision) VALUES (?, ?)
    ON CONFLICT(id) DO UPDATE SET decision = json_set(recommendation_reviews.decision, '$.action_points',
        json(COALESCE(json_extract(excluded.decision, '$.action_points'), '[]')))
    WHERE recommendation_reviews.status = 'pending'"""


class SqliteStore:
    """Local single-file store. The schema matches the app's original tables."""

    name = "sqlite"

    def __init__(self, path: Path):
        self.path = Path(path)

    def _connect(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(self.path, timeout=30)
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, result TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS recommendation_reviews (
                id TEXT PRIMARY KEY, decision TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
                reviewer TEXT, reason TEXT, reviewed_at TEXT);
            CREATE TABLE IF NOT EXISTS recommendation_feedback (
                id INTEGER PRIMARY KEY, review_id TEXT NOT NULL REFERENCES recommendation_reviews(id),
                data TEXT NOT NULL, recorded_at TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS manual_signals (id TEXT PRIMARY KEY, signal TEXT NOT NULL, analysis TEXT);
            CREATE TABLE IF NOT EXISTS live_watch_latest (id INTEGER PRIMARY KEY, result TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS reasoning_cache (key TEXT PRIMARY KEY, result TEXT NOT NULL);
        """)
        return connection

    # runs
    def save_run(self, result):
        with closing(self._connect()) as connection, connection:
            connection.execute("INSERT INTO runs VALUES (?, ?)", (result["run_id"], json.dumps(result)))

    def latest_run(self):
        if not self.path.is_file():
            return None
        with closing(self._connect()) as connection:
            row = connection.execute("SELECT result FROM runs ORDER BY rowid DESC LIMIT 1").fetchone()
        return json.loads(row[0]) if row else None

    def get_run(self, run_id):
        if not self.path.is_file():
            return None
        with closing(self._connect()) as connection:
            row = connection.execute("SELECT result FROM runs WHERE id=?", (run_id,)).fetchone()
        return json.loads(row[0]) if row else None

    # reviews
    def register_review(self, review_id, snapshot):
        with closing(self._connect()) as connection, connection:
            connection.execute(UPSERT_REVIEW, (review_id, json.dumps(snapshot)))

    def register_reviews(self, reviews):
        with closing(self._connect()) as connection, connection:
            connection.executemany(UPSERT_REVIEW,
                                   [(review_id, json.dumps(snapshot)) for review_id, snapshot in reviews])

    @staticmethod
    def _record(connection, review_id):
        row = connection.execute(
            "SELECT decision, status, reviewer, reason, reviewed_at FROM recommendation_reviews WHERE id=?",
            (review_id,)).fetchone()
        if row is None:
            raise LookupError("Review record not found.")
        decision, status, reviewer, reason, reviewed_at = row
        feedback = connection.execute(
            "SELECT id, data, recorded_at FROM recommendation_feedback WHERE review_id=? ORDER BY id DESC",
            (review_id,)).fetchall()
        return {
            "review_id": review_id, "decision": json.loads(decision), "status": status,
            "reviewer": reviewer, "reason": reason, "reviewed_at": reviewed_at,
            "feedback": [{"id": key, "recorded_at": at, **json.loads(data)} for key, data, at in feedback],
        }

    def get_review(self, review_id):
        with closing(self._connect()) as connection:
            return self._record(connection, review_id)

    def record_review(self, review_id, status, reviewer, reason):
        with closing(self._connect()) as connection, connection:
            connection.execute("BEGIN IMMEDIATE")
            if self._record(connection, review_id)["status"] != "pending":
                raise ValueError("This recommendation already has a review decision.")
            connection.execute(
                "UPDATE recommendation_reviews SET status=?, reviewer=?, reason=?, reviewed_at=? WHERE id=?",
                (status, reviewer, reason, timestamp(), review_id))
            return self._record(connection, review_id)

    def add_feedback(self, review_id, data):
        with closing(self._connect()) as connection, connection:
            self._record(connection, review_id)
            connection.execute("INSERT INTO recommendation_feedback (review_id, data, recorded_at) VALUES (?, ?, ?)",
                               (review_id, json.dumps(data), timestamp()))
            return self._record(connection, review_id)

    def list_history(self, kind="all", limit=20, offset=0):
        if not self.path.is_file():
            return {"entries": [], "has_more": False}
        with closing(self._connect()) as connection:
            rows = connection.execute("""
                SELECT kind, review_id, decision, recorded_at, status, reviewer, reason, feedback
                FROM (
                    SELECT 'review' AS kind, id AS review_id, decision, reviewed_at AS recorded_at,
                           status, reviewer, reason, NULL AS feedback, 0 AS sequence
                    FROM recommendation_reviews
                    WHERE status != 'pending' AND reviewed_at IS NOT NULL
                    UNION ALL
                    SELECT 'feedback', f.review_id, r.decision, f.recorded_at, NULL, NULL, NULL, f.data, f.id
                    FROM recommendation_feedback AS f
                    JOIN recommendation_reviews AS r ON r.id = f.review_id
                )
                WHERE ? = 'all' OR kind = ?
                ORDER BY recorded_at DESC, sequence DESC, review_id
                LIMIT ? OFFSET ?
            """, (kind, kind, limit + 1, offset)).fetchall()
        entries = [
            history_entry(entry_kind, review_id, json.loads(decision), recorded_at, status, reviewer, reason,
                          json.loads(feedback) if feedback is not None else None)
            for entry_kind, review_id, decision, recorded_at, status, reviewer, reason, feedback in rows[:limit]
        ]
        return {"entries": entries, "has_more": len(rows) > limit}

    # live watch
    def save_live_scan(self, scan):
        with closing(self._connect()) as connection, connection:
            connection.execute(
                "INSERT INTO live_watch_latest VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET result=excluded.result",
                (json.dumps(scan),))

    def latest_live_scan(self):
        if not self.path.is_file():
            return None
        with closing(self._connect()) as connection:
            row = connection.execute("SELECT result FROM live_watch_latest WHERE id=1").fetchone()
        return json.loads(row[0]) if row else None

    # manual signals
    def save_manual_signal(self, signal):
        with closing(self._connect()) as connection, connection:
            connection.execute("INSERT INTO manual_signals (id, signal) VALUES (?, ?)",
                               (signal["signal_id"], json.dumps(signal)))

    def list_manual_signals(self, limit=100):
        with closing(self._connect()) as connection:
            rows = connection.execute(
                "SELECT signal, analysis FROM manual_signals ORDER BY rowid DESC LIMIT ?", (limit,)).fetchall()
        return [{**json.loads(signal), "analyzed": analysis is not None} for signal, analysis in rows]

    def get_manual_signal(self, signal_id):
        with closing(self._connect()) as connection:
            row = connection.execute("SELECT signal, analysis FROM manual_signals WHERE id=?", (signal_id,)).fetchone()
        if row is None:
            raise LookupError("Manual signal not found.")
        return {**json.loads(row[0]), "analysis": json.loads(row[1]) if row[1] else None}

    def save_manual_analysis(self, signal_id, analysis):
        with closing(self._connect()) as connection, connection:
            connection.execute("UPDATE manual_signals SET analysis=? WHERE id=?", (json.dumps(analysis), signal_id))

    # reasoning cache
    def cache_get(self, key):
        with closing(self._connect()) as connection:
            row = connection.execute("SELECT result FROM reasoning_cache WHERE key=?", (key,)).fetchone()
        return json.loads(row[0]) if row else None

    def cache_put(self, key, value):
        with closing(self._connect()) as connection, connection:
            connection.execute("INSERT OR REPLACE INTO reasoning_cache VALUES (?, ?)", (key, json.dumps(value)))


# --------------------------------------------------------------------------- DynamoDB + S3


class _Table:
    """The subset of the boto3 Table resource API used here, on a shared thread-safe client."""

    def __init__(self, client, name):
        from boto3.dynamodb.conditions import ConditionExpressionBuilder
        from boto3.dynamodb.types import TypeDeserializer, TypeSerializer

        self.client, self.name = client, name
        self._serialize, self._deserialize = TypeSerializer().serialize, TypeDeserializer().deserialize
        self._builder = ConditionExpressionBuilder()

    def _to(self, values):
        return {key: self._serialize(value) for key, value in values.items()}

    def _from(self, item):
        return {key: self._deserialize(value) for key, value in item.items()}

    def _request(self, kwargs):
        request = {"TableName": self.name}
        names, values = dict(kwargs.pop("ExpressionAttributeNames", {})), dict(kwargs.pop("ExpressionAttributeValues", {}))
        for field, is_key in (("KeyConditionExpression", True), ("FilterExpression", False),
                              ("ConditionExpression", False)):
            condition = kwargs.pop(field, None)
            if condition is None:
                continue
            if isinstance(condition, str):
                request[field] = condition
                continue
            built = self._builder.build_expression(condition, is_key_condition=is_key)
            request[field] = built.condition_expression
            names.update(built.attribute_name_placeholders)
            values.update(built.attribute_value_placeholders)
        for field in ("Item", "Key", "ExclusiveStartKey"):
            if field in kwargs:
                request[field] = self._to(kwargs.pop(field))
        if names:
            request["ExpressionAttributeNames"] = names
        if values:
            request["ExpressionAttributeValues"] = self._to(values)
        return {**request, **kwargs}

    def get_item(self, **kwargs):
        response = self.client.get_item(**self._request(kwargs), ConsistentRead=True)
        return {"Item": self._from(response["Item"])} if "Item" in response else {}

    def put_item(self, **kwargs):
        return self.client.put_item(**self._request(kwargs))

    def update_item(self, **kwargs):
        return self.client.update_item(**self._request(kwargs))

    def delete_item(self, **kwargs):
        return self.client.delete_item(**self._request(kwargs))

    def query(self, **kwargs):
        response = self.client.query(**self._request(kwargs))
        page = {"Items": [self._from(item) for item in response["Items"]]}
        if "LastEvaluatedKey" in response:
            page["LastEvaluatedKey"] = self._from(response["LastEvaluatedKey"])
        return page



class DynamoStore:
    """Shared store: DynamoDB single table for state, S3 for full replay runs.

    JSON documents are stored as strings so numbers never pass through DynamoDB's
    Decimal type.
    """

    name = "dynamodb"

    def __init__(self, table: str, bucket: str, region: str):
        import boto3
        from botocore.config import Config

        self.table_name, self.bucket, self.region = table, bucket, region
        # One shared low-level client per service: clients are thread-safe and keep a
        # connection pool, so concurrent replay threads reuse warm TLS connections.
        config = Config(max_pool_connections=32, retries={"mode": "adaptive", "max_attempts": 5})
        self.s3 = boto3.client("s3", region_name=region, config=config)
        self.table = _Table(boto3.client("dynamodb", region_name=region, config=config), table)

    def _query_index(self, partition, limit=None, filter_kind=None):
        """Yield gsi1 items newest first."""
        from boto3.dynamodb.conditions import Attr, Key

        kwargs = {"IndexName": "gsi1", "KeyConditionExpression": Key("gsi1pk").eq(partition),
                  "ScanIndexForward": False}
        if filter_kind:
            kwargs["FilterExpression"] = Attr("kind").eq(filter_kind)
        if limit and not filter_kind:
            kwargs["Limit"] = limit
        while True:
            page = self.table.query(**kwargs)
            yield from page["Items"]
            if "LastEvaluatedKey" not in page:
                return
            kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]

    # runs: body in S3 first, then the index item, so an index item never points at nothing
    def save_run(self, result):
        run_id, created = result["run_id"], timestamp()
        key = f"runs/{run_id}.json.gz"
        self.s3.put_object(Bucket=self.bucket, Key=key, Body=gzip.compress(json.dumps(result).encode()),
                           ContentType="application/json", ContentEncoding="gzip")
        self.table.put_item(Item={
            "pk": f"RUN#{run_id}", "sk": "META", "s3_key": key, "as_of": result.get("as_of", ""),
            "created_at": created, "gsi1pk": "RUN", "gsi1sk": f"{created}#{run_id}",
        })

    def _load_run(self, item):
        body = self.s3.get_object(Bucket=self.bucket, Key=item["s3_key"])["Body"].read()
        return json.loads(gzip.decompress(body) if item["s3_key"].endswith(".gz") else body)

    def latest_run(self):
        item = next(self._query_index("RUN", limit=1), None)
        return self._load_run(item) if item else None

    def get_run(self, run_id):
        item = self.table.get_item(Key={"pk": f"RUN#{run_id}", "sk": "META"}).get("Item")
        return self._load_run(item) if item else None

    # reviews
    def register_review(self, review_id, snapshot):
        # Same rule as SqliteStore (UPSERT_REVIEW): a new review is inserted; re-registering a
        # pending review refreshes only its display costs (action_points); a decided review and
        # the rest of the snapshot are left exactly as they were.
        from botocore.exceptions import ClientError

        key = {"pk": f"REVIEW#{review_id}", "sk": "META"}
        try:
            self.table.put_item(
                Item={**key, "decision": json.dumps(snapshot), "status": "pending",
                      "decision_status": snapshot.get("status", "")},
                ConditionExpression="attribute_not_exists(pk)",
            )
            return
        except ClientError as error:
            if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
                raise
        points = snapshot.get("action_points") or []
        for _ in range(3):  # retry if another writer changed the decision between read and write
            item = self.table.get_item(Key=key).get("Item")
            if not item or item.get("status") != "pending":
                return
            decision = json.loads(item["decision"])
            if decision.get("action_points") == points:
                return
            try:
                self.table.update_item(
                    Key=key,
                    UpdateExpression="SET decision = :new",
                    ConditionExpression="#s = :pending AND decision = :old",
                    ExpressionAttributeNames={"#s": "status"},
                    ExpressionAttributeValues={":new": json.dumps({**decision, "action_points": points}),
                                               ":old": item["decision"], ":pending": "pending"},
                )
                return
            except ClientError as error:
                if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
                    raise

    def register_reviews(self, reviews):
        # Each write stays a conditional update, so an existing review is never reset.
        # BatchWriteItem cannot express that, so overlap the round trips instead.
        with ThreadPoolExecutor(max_workers=16) as pool:
            list(pool.map(lambda item: self.register_review(*item), reviews))

    def get_review(self, review_id):
        from boto3.dynamodb.conditions import Key

        items, kwargs = [], {"KeyConditionExpression": Key("pk").eq(f"REVIEW#{review_id}")}
        while True:
            page = self.table.query(**kwargs)
            items += page["Items"]
            if "LastEvaluatedKey" not in page:
                break
            kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]
        meta = next((item for item in items if item["sk"] == "META"), None)
        if meta is None:
            raise LookupError("Review record not found.")
        feedback = sorted((item for item in items if item["sk"].startswith("FEEDBACK#")),
                          key=lambda item: item["sk"], reverse=True)
        return {
            "review_id": review_id, "decision": json.loads(meta["decision"]), "status": meta["status"],
            "reviewer": meta.get("reviewer"), "reason": meta.get("reason"), "reviewed_at": meta.get("reviewed_at"),
            "feedback": [{"id": item["feedback_id"], "recorded_at": item["recorded_at"], **json.loads(item["data"])}
                         for item in feedback],
        }

    def record_review(self, review_id, status, reviewer, reason):
        from botocore.exceptions import ClientError

        reviewed_at = timestamp()
        try:
            self.table.update_item(
                Key={"pk": f"REVIEW#{review_id}", "sk": "META"},
                UpdateExpression="SET #s = :s, reviewer = :r, reason = :why, reviewed_at = :at, "
                                 "kind = :k, gsi1pk = :h, gsi1sk = :hs",
                ConditionExpression="attribute_exists(pk) AND #s = :pending",
                ExpressionAttributeNames={"#s": "status"},
                ExpressionAttributeValues={":s": status, ":r": reviewer, ":why": reason, ":at": reviewed_at,
                                           ":k": "review", ":h": "HISTORY", ":hs": f"{reviewed_at}#1#{review_id}",
                                           ":pending": "pending"},
            )
        except ClientError as error:
            if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
                raise
            self.get_review(review_id)  # raises LookupError when the review does not exist
            raise ValueError("This recommendation already has a review decision.") from error
        return self.get_review(review_id)

    def add_feedback(self, review_id, data):
        record = self.get_review(review_id)
        recorded_at, feedback_id = timestamp(), uuid4().hex
        self.table.put_item(Item={
            "pk": f"REVIEW#{review_id}", "sk": f"FEEDBACK#{recorded_at}#{feedback_id}",
            "feedback_id": feedback_id, "recorded_at": recorded_at, "data": json.dumps(data),
            "decision": json.dumps(record["decision"]), "kind": "feedback",
            "gsi1pk": "HISTORY", "gsi1sk": f"{recorded_at}#2#{feedback_id}",
        })
        return self.get_review(review_id)

    def list_history(self, kind="all", limit=20, offset=0):
        # The dashboard pages by offset; history is small, so skip offset items in the query.
        wanted, entries = offset + limit + 1, []
        for item in self._query_index("HISTORY", filter_kind=None if kind == "all" else kind):
            entries.append(item)
            if len(entries) >= wanted:
                break
        page = entries[offset:offset + limit]
        result = []
        for item in page:
            review_id = item["pk"].removeprefix("REVIEW#")
            snapshot = json.loads(item["decision"])
            if item["kind"] == "review":
                result.append(history_entry("review", review_id, snapshot, item["reviewed_at"], item["status"],
                                            item.get("reviewer"), item.get("reason")))
            else:
                result.append(history_entry("feedback", review_id, snapshot, item["recorded_at"],
                                            feedback=json.loads(item["data"])))
        return {"entries": result, "has_more": len(entries) > offset + limit}

    # live watch
    def save_live_scan(self, scan):
        self.table.put_item(Item={"pk": "LIVE_WATCH", "sk": "LATEST", "result": json.dumps(scan),
                                  "saved_at": timestamp()})

    def latest_live_scan(self):
        item = self.table.get_item(Key={"pk": "LIVE_WATCH", "sk": "LATEST"}).get("Item")
        return json.loads(item["result"]) if item else None

    # manual signals
    def save_manual_signal(self, signal):
        self.table.put_item(
            Item={"pk": f"SIGNAL#{signal['signal_id']}", "sk": "META", "signal": json.dumps(signal),
                  "gsi1pk": "SIGNAL", "gsi1sk": f"{signal['captured_at']}#{signal['signal_id']}"},
            ConditionExpression="attribute_not_exists(pk)",
        )

    def list_manual_signals(self, limit=100):
        return [{**json.loads(item["signal"]), "analyzed": "analysis" in item}
                for _, item in zip(range(limit), self._query_index("SIGNAL", limit=limit))]

    def get_manual_signal(self, signal_id):
        item = self.table.get_item(Key={"pk": f"SIGNAL#{signal_id}", "sk": "META"}).get("Item")
        if item is None:
            raise LookupError("Manual signal not found.")
        return {**json.loads(item["signal"]), "analysis": json.loads(item["analysis"]) if "analysis" in item else None}

    def save_manual_analysis(self, signal_id, analysis):
        self.table.update_item(Key={"pk": f"SIGNAL#{signal_id}", "sk": "META"},
                               UpdateExpression="SET analysis = :a",
                               ConditionExpression="attribute_exists(pk)",
                               ExpressionAttributeValues={":a": json.dumps(analysis)})

    # reasoning cache (expired items are removed by the table's TTL)
    def cache_get(self, key):
        item = self.table.get_item(Key={"pk": f"CACHE#{key}", "sk": "META"}).get("Item")
        if not item or int(item.get("expires_at", 0)) < time.time():
            return None
        return json.loads(item["result"])

    def cache_put(self, key, value):
        self.table.put_item(Item={"pk": f"CACHE#{key}", "sk": "META", "result": json.dumps(value),
                                  "expires_at": int(time.time()) + CACHE_TTL_SECONDS})


# --------------------------------------------------------------------------- selection


def store_from_env(sqlite_path: Path | None = None) -> Store:
    backend = os.getenv("NXT24_STORE", "").strip().lower() or "dynamodb"
    if backend not in STORES:
        raise ValueError(f"NXT24_STORE must be one of {STORES}, not {backend!r}")
    if backend == "sqlite":
        return SqliteStore(sqlite_path or Path(os.getenv("NXT24_RUN_DB", str(DEFAULT_SQLITE_PATH))))
    return DynamoStore(
        os.getenv("NXT24_DYNAMODB_TABLE", "").strip() or DEFAULT_DYNAMODB_TABLE,
        os.getenv("NXT24_RUNS_BUCKET", "").strip() or DEFAULT_RUNS_BUCKET,
        os.getenv("NXT24_AWS_REGION", "").strip() or DEFAULT_AWS_REGION,
    )


def as_store(value: "Store | Path | str") -> Store:
    """Accept a Store or, for older callers and tests, a SQLite file path."""
    return SqliteStore(Path(value)) if isinstance(value, (str, Path)) else value
