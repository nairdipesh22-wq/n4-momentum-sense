"""Embeddable LangGraph workflow for the Decide recommendation stage."""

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
