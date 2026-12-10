"""Embeddable LangGraph workflow for the Decide recommendation stage."""

import logging
import os
from functools import partial
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph

from .agent import Selector, recommendation_node
from .reasoning import PROMPT_VERSION, Reasoner, explain, reasoner_from_env


class RecommendationState(TypedDict, total=False):
    recommendation_input: dict[str, Any]
    recommendation: dict[str, Any]


def explain_node(state: RecommendationState, *, reasoner: Reasoner) -> dict[str, Any]:
    return {"recommendation": explain(state["recommendation_input"], state["recommendation"], reasoner)}


def build_recommendation_graph(selector: Selector | None = None, reasoner: Reasoner | None = None):
    """Compile a standalone graph or a node for a parent sharing these state keys.

    select_recommendation applies the policy decision. When a reasoner is given,
    explain_recommendation then adds a short analyst note without changing the decision.
    """
    graph = StateGraph(RecommendationState)
    graph.add_node("select_recommendation", partial(recommendation_node, selector=selector))
    graph.add_edge(START, "select_recommendation")
    if reasoner is None:
        graph.add_edge("select_recommendation", END)
    else:
        graph.add_node("explain_recommendation", partial(explain_node, reasoner=reasoner))
        graph.add_edge("select_recommendation", "explain_recommendation")
        graph.add_edge("explain_recommendation", END)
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

    In AgentCore mode, candidate selection and the reasoning step run in the
    runtime with its own model settings, so a local selector or REASONING_MODEL_ID
    is ignored.
    """
    log = logging.getLogger("uvicorn.error.nxt24.workflow")
    if recommendation_engine() == "local":
        reasoner = reasoner_from_env()
        log.info("Recommendation stage runs locally (reasoning %s)", "on" if reasoner else "off")
        return build_recommendation_graph(selector, reasoner)
    from .remote import AgentCoreRecommendationGraph

    runtime_arn = os.getenv("AGENTCORE_RUNTIME_ARN", "").strip() or DEFAULT_AGENTCORE_RUNTIME_ARN
    qualifier = os.getenv("AGENTCORE_QUALIFIER", "").strip() or "live"
    log.info("Recommendation stage runs on AgentCore %s (qualifier %s)", runtime_arn, qualifier)
    return AgentCoreRecommendationGraph(runtime_arn, qualifier)


def engine_identity() -> str:
    """Describe where decisions and notes come from, for cache keys.

    PROMPT_VERSION is shared by the local code and the deployed image, which are
    built from the same repository.
    """
    if recommendation_engine() == "local":
        source = "local|" + os.getenv("REASONING_MODEL_ID", "").strip() + "|" + os.getenv("REASONING_EFFORT", "").strip()
    else:
        arn = os.getenv("AGENTCORE_RUNTIME_ARN", "").strip() or DEFAULT_AGENTCORE_RUNTIME_ARN
        source = "agentcore|" + arn + "|" + (os.getenv("AGENTCORE_QUALIFIER", "").strip() or "live")
    return f"{source}|prompt-{PROMPT_VERSION}"
