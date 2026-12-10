import io
import json
import os
import unittest
from pathlib import Path
from unittest import mock

from botocore.exceptions import ClientError

from recommendation.agent import decide
from recommendation.remote import AgentCoreRecommendationGraph
from recommendation.workflow import DEFAULT_AGENTCORE_RUNTIME_ARN, configured_recommendation_graph

ARN = "arn:aws:bedrock-agentcore:us-west-2:123456789012:runtime/nxt24_recommendation_dev-abc"
PACKET = json.loads((Path(__file__).resolve().parents[1] / "examples" / "ccd-weekend.json").read_text())


class FakeClient:
    def __init__(self, error=None, status=200):
        self.calls, self.error, self.status = [], error, status

    def invoke_agent_runtime(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        decision = {**decide(json.loads(kwargs["payload"])), "review_id": None}
        return {"statusCode": self.status, "response": io.BytesIO(json.dumps(decision).encode())}


class RemoteGraphTests(unittest.TestCase):
    def test_invoke_matches_local_decision(self):
        client = FakeClient()
        graph = AgentCoreRecommendationGraph(ARN, "live", client=client)
        result = graph.invoke({"recommendation_input": PACKET})
        self.assertEqual(result["recommendation"], decide(PACKET))
        call = client.calls[0]
        self.assertEqual((call["agentRuntimeArn"], call["qualifier"]), (ARN, "live"))
        self.assertGreaterEqual(len(call["runtimeSessionId"]), 33)

    def test_session_is_reused_between_calls(self):
        client = FakeClient()
        graph = AgentCoreRecommendationGraph(ARN, client=client)
        graph.invoke({"recommendation_input": PACKET})
        graph.invoke({"recommendation_input": PACKET})
        self.assertEqual(client.calls[0]["runtimeSessionId"], client.calls[1]["runtimeSessionId"])

    def test_concurrent_calls_never_share_a_session(self):
        import threading
        active, overlaps, guard = {}, [], threading.Lock()

        class SlowClient(FakeClient):
            def invoke_agent_runtime(self, **kwargs):
                session = kwargs["runtimeSessionId"]
                with guard:
                    if active.get(session):
                        overlaps.append(session)
                    active[session] = True
                threading.Event().wait(0.05)
                with guard:
                    active[session] = False
                return super().invoke_agent_runtime(**kwargs)

        client = SlowClient()
        graph = AgentCoreRecommendationGraph(ARN, client=client)
        threads = [threading.Thread(target=graph.invoke, args=({"recommendation_input": PACKET},)) for _ in range(6)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(overlaps, [])
        self.assertEqual(len(client.calls), 6)

    def test_conflict_is_retried(self):
        conflict = ClientError({"Error": {"Code": "RetryableConflictException", "Message": "busy"}},
                               "InvokeAgentRuntime")

        class FlakyClient(FakeClient):
            def invoke_agent_runtime(self, **kwargs):
                if not self.calls:
                    self.calls.append(kwargs)
                    raise conflict
                return super().invoke_agent_runtime(**kwargs)

        graph = AgentCoreRecommendationGraph(ARN, client=FlakyClient())
        self.assertEqual(graph.invoke({"recommendation_input": PACKET})["recommendation"]["action_id"], "A00")

    def test_validation_error_becomes_value_error(self):
        error = ClientError({"Error": {"Code": "ValidationException", "Message": "bad"}}, "InvokeAgentRuntime")
        graph = AgentCoreRecommendationGraph(ARN, client=FakeClient(error=error))
        with self.assertRaises(ValueError):
            graph.invoke({"recommendation_input": PACKET})

    def test_throttling_becomes_os_error(self):
        error = ClientError({"Error": {"Code": "ThrottlingException", "Message": "slow"}}, "InvokeAgentRuntime")
        graph = AgentCoreRecommendationGraph(ARN, client=FakeClient(error=error))
        with self.assertRaises(OSError):
            graph.invoke({"recommendation_input": PACKET})

    def test_factory_defaults_to_agentcore_with_built_in_arn(self):
        with mock.patch.dict(os.environ, {"RECOMMENDATION_ENGINE": "", "AGENTCORE_RUNTIME_ARN": "",
                                          "AGENTCORE_QUALIFIER": ""}):
            graph = configured_recommendation_graph()
        self.assertIsInstance(graph, AgentCoreRecommendationGraph)
        self.assertEqual((graph.runtime_arn, graph.qualifier), (DEFAULT_AGENTCORE_RUNTIME_ARN, "live"))

    def test_factory_honours_arn_override(self):
        with mock.patch.dict(os.environ, {"RECOMMENDATION_ENGINE": "agentcore", "AGENTCORE_RUNTIME_ARN": ARN}):
            self.assertEqual(configured_recommendation_graph().runtime_arn, ARN)

    def test_local_flag_runs_in_process(self):
        with mock.patch.dict(os.environ, {"RECOMMENDATION_ENGINE": "local"}):
            self.assertNotIsInstance(configured_recommendation_graph(), AgentCoreRecommendationGraph)

    def test_unknown_engine_is_rejected(self):
        with mock.patch.dict(os.environ, {"RECOMMENDATION_ENGINE": "cloud"}):
            with self.assertRaises(ValueError):
                configured_recommendation_graph()


if __name__ == "__main__":
    unittest.main()
