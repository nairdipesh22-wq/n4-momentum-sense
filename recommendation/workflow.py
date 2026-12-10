"""Embeddable LangGraph workflow for the Decide recommendation stage."""

import logging
import os
from functools import partial
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph

from .agent import Selector, recommendation_node


class RecommendationState(TypedDict, total=False):
    recommendation_input: dict[str, Any]
    recommendation: dict[str, Any]


def build_recommendation_graph(selector: Selector | None = None):
    """Compile a standalone graph or a node for a parent sharing these state keys."""
    graph = StateGraph(RecommendationState)
    graph.add_node("select_recommendation", partial(recommendation_node, selector=selector))
    graph.add_edge(START, "select_recommendation")
    graph.add_edge("select_recommendation", END)
    return graph.compile(name="nxt24_recommendation")



# Runtime deployed by infra/terraform/envs/dev (us-west-2). Override with AGENTCORE_RUNTIME_ARN.
DEFAULT_AGENTCORE_RUNTIME_ARN = (
    "arn:aws:bedrock-agentcore:us-west-2:881904536864:runtime/nxt24_recommendation_dev-JVjvtUBd4x"
)
ENGINES = ("agentcore", "local")


def recommendation_engine() -> str:
    """Read RECOMMENDATION_ENGINE: "agentcore" (default) or "local"."""
    engine = os.getenv("RECOMMENDATION_ENGINE", "").strip().lower() or "agentcore"
    if engine not in ENGINES:
        raise ValueError(f"RECOMMENDATION_ENGINE must be one of {ENGINES}, not {engine!r}")
    return engine


def configured_recommendation_graph(selector: Selector | None = None):
    """Run the recommendation stage on AgentCore (default) or in-process.

    In AgentCore mode, candidate selection (deterministic or Bedrock model)
    happens in the runtime, so a local selector is ignored.
    """
    log = logging.getLogger("uvicorn.error.nxt24.workflow")
    if recommendation_engine() == "local":
        log.info("Recommendation stage runs locally")
        return build_recommendation_graph(selector)
    from .remote import AgentCoreRecommendationGraph

    runtime_arn = os.getenv("AGENTCORE_RUNTIME_ARN", "").strip() or DEFAULT_AGENTCORE_RUNTIME_ARN
    qualifier = os.getenv("AGENTCORE_QUALIFIER", "").strip() or "live"
    log.info("Recommendation stage runs on AgentCore %s (qualifier %s)", runtime_arn, qualifier)
    return AgentCoreRecommendationGraph(runtime_arn, qualifier)
