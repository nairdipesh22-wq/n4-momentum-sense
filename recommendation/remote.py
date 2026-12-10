"""Run the recommendation stage on a deployed Bedrock AgentCore runtime.

``AgentCoreRecommendationGraph`` has the same ``invoke(state)`` interface as the
compiled LangGraph workflow, so the replay pipeline, manual signals and the
evaluate endpoint use it without other changes. Enable it with
``AGENTCORE_RUNTIME_ARN`` (see ``workflow.configured_recommendation_graph``).
"""

import json
import logging
import threading
import time
from typing import Any
from uuid import uuid4

log = logging.getLogger("nxt24.remote")

# Rotate before the runtime's 900 s idle timeout so a stopped session is never reused.
SESSION_IDLE_ROTATE_SECONDS = 600
SESSION_MAX_AGE_SECONDS = 3600


class AgentCoreRecommendationGraph:
    def __init__(self, runtime_arn: str, qualifier: str = "live", client: Any = None):
        self.runtime_arn = runtime_arn
        self.qualifier = qualifier
        if client is None:
            import boto3

            region = runtime_arn.split(":")[3]
            client = boto3.client("bedrock-agentcore", region_name=region)
        self._client = client
        self._lock = threading.Lock()
        self._idle: list[tuple[str, float, float]] = []  # (session_id, started, last_used)

    def _fresh(self, started: float, last_used: float, now: float) -> bool:
        return now - last_used <= SESSION_IDLE_ROTATE_SECONDS and now - started <= SESSION_MAX_AGE_SECONDS

    def _acquire(self) -> tuple[str, float]:
        """Borrow a warm session. AgentCore rejects concurrent calls on one session,
        so each in-flight call gets its own; idle ones are reused to stay warm."""
        now = time.monotonic()
        with self._lock:
            while self._idle:
                session_id, started, last_used = self._idle.pop()
                if self._fresh(started, last_used, now):
                    return session_id, started
        return f"nxt24-session-{uuid4()}", now  # AgentCore requires >= 33 chars

    def _release(self, session_id: str, started: float) -> None:
        with self._lock:
            self._idle.append((session_id, started, time.monotonic()))

    def invoke(self, state: dict[str, Any], *_, **__) -> dict[str, Any]:
        from botocore.exceptions import BotoCoreError, ClientError

        packet = state["recommendation_input"]
        payload = json.dumps(packet, ensure_ascii=False).encode("utf-8")
        session_id, started = self._acquire()
        try:
            for attempt in range(4):
                try:
                    response = self._client.invoke_agent_runtime(
                        agentRuntimeArn=self.runtime_arn,
                        qualifier=self.qualifier,
                        runtimeSessionId=session_id,
                        contentType="application/json",
                        accept="application/json",
                        payload=payload,
                    )
                    body = response["response"].read()
                    break
                except ClientError as error:
                    code = error.response.get("Error", {}).get("Code", "")
                    if code in {"RetryableConflictException", "ThrottlingException"} and attempt < 3:
                        time.sleep(0.5 * 2 ** attempt)
                        continue
                    log.warning("AgentCore invocation failed: %s %s", code, error)
                    if code == "ValidationException":
                        raise ValueError(f"AgentCore rejected the packet: {error}") from error
                    raise OSError(f"AgentCore runtime unavailable ({code or 'error'})") from error
                except BotoCoreError as error:
                    raise OSError(f"AgentCore runtime unavailable: {error}") from error
        finally:
            self._release(session_id, started)

        status = response.get("statusCode", 200)
        decision = json.loads(body)
        if status == 422:
            raise ValueError(f"AgentCore rejected the packet: {decision.get('detail', decision)}")
        if status >= 400:
            raise OSError(f"AgentCore runtime returned HTTP {status}")
        if decision.get("review_id") is None:
            # Reviews are recorded by the local app, not by the stateless runtime.
            decision.pop("review_id", None)
        return {**state, "recommendation": decision}
