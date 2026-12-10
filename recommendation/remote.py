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
        self._session_id = ""
        self._session_started = self._last_used = 0.0

    def _session(self) -> str:
        """Reuse one session (a warm microVM) across calls, rotating before it expires."""
        now = time.monotonic()
        with self._lock:
            if (not self._session_id
                    or now - self._last_used > SESSION_IDLE_ROTATE_SECONDS
                    or now - self._session_started > SESSION_MAX_AGE_SECONDS):
                self._session_id = f"nxt24-session-{uuid4()}"  # AgentCore requires >= 33 chars
                self._session_started = now
            self._last_used = now
            return self._session_id

    def invoke(self, state: dict[str, Any], *_, **__) -> dict[str, Any]:
        from botocore.exceptions import BotoCoreError, ClientError

        packet = state["recommendation_input"]
        try:
            response = self._client.invoke_agent_runtime(
                agentRuntimeArn=self.runtime_arn,
                qualifier=self.qualifier,
                runtimeSessionId=self._session(),
                contentType="application/json",
                accept="application/json",
                payload=json.dumps(packet, ensure_ascii=False).encode("utf-8"),
            )
            body = response["response"].read()
        except ClientError as error:
            code = error.response.get("Error", {}).get("Code", "")
            log.warning("AgentCore invocation failed: %s %s", code, error)
            if code == "ValidationException":
                raise ValueError(f"AgentCore rejected the packet: {error}") from error
            raise OSError(f"AgentCore runtime unavailable ({code or 'error'})") from error
        except BotoCoreError as error:
            raise OSError(f"AgentCore runtime unavailable: {error}") from error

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
