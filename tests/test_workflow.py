import os
import json
import unittest
from pathlib import Path

from langgraph.graph import END, START, StateGraph

os.environ["RECOMMENDATION_ENGINE"] = "local"  # keep tests off AWS
os.environ["NXT24_STORE"] = "sqlite"  # keep tests off AWS

from recommendation.model import build_model_selector
from recommendation.workflow import RecommendationState, build_recommendation_graph


class RecommendationWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.packet = json.loads(
            (Path(__file__).parents[1] / "examples" / "ccd-weekend.json").read_text()
        )

    def test_compiled_subgraph_runs_inside_parent(self):
        parent = StateGraph(RecommendationState)
        parent.add_node("recommendation_stage", build_recommendation_graph())
        parent.add_edge(START, "recommendation_stage")
        parent.add_edge("recommendation_stage", END)
        result = parent.compile().invoke({"recommendation_input": self.packet})
        self.assertEqual(result["recommendation"]["action_id"], "A00")

    def test_configured_model_runs_through_graph(self):
        self.packet["candidates"][0].update(status="allowed", checks=[])

        class ChatModel:
            def with_structured_output(self, schema):
                self.schema = schema
                return self

            def invoke(self, messages):
                return self.schema(candidate_id="default-A06", justification="Use the eligible baseline action.")

        graph = build_recommendation_graph(build_model_selector(ChatModel()))
        result = graph.invoke({"recommendation_input": self.packet})["recommendation"]
        self.assertEqual(result["selection_mode"], "ai")
        self.assertEqual(result["total_cost_inr"], 180000)
