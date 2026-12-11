"""Request and response schemas for the recommendation stage."""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field

Identifier = Annotated[str, Field(min_length=1, max_length=120, pattern=r"\S")]
CheckText = Annotated[str, Field(min_length=1, max_length=500, pattern=r"\S")]


class RuleCheck(BaseModel):
    rule_id: Identifier
    reason: CheckText


class Candidate(BaseModel):
    candidate_id: Identifier
    action_id: Identifier
    role: Literal["default", "alternative", "monitor"]
    status: Literal["allowed", "blocked", "needs_data"]
    total_cost_inr: Annotated[int, Field(strict=True, ge=0)]
    summary: Annotated[str, Field(max_length=1000)] = ""
    checks: list[RuleCheck] = Field(default_factory=list, max_length=40)
    required_approver: str | None = None
    next_review_at: str | None = None


ShortText = Annotated[str, Field(max_length=300)]


class SignalEvidence(BaseModel):
    id: Identifier
    channel: ShortText = ""
    received_at: str | None = None
    title: str | None = Field(default=None, max_length=500)
    text: str = Field(default="", max_length=8000)


class TriggerDefinition(BaseModel):
    trigger_id: Identifier
    name: ShortText = ""
    condition_text: str = Field(default="", max_length=1000)


class ReturnBand(BaseModel):
    low: float
    expected: float
    high: float


class ActionReturn(BaseModel):
    """Return estimate for one action option, computed in code (playbook.estimate_return)."""
    action_id: Identifier
    role: ShortText = ""
    name: ShortText = ""
    option_status: ShortText = ""
    total_cost_inr: Annotated[int, Field(ge=0)] = 0
    return_status: Literal["estimated", "not_applicable"]
    reason: ShortText = ""
    past_plays: Annotated[int, Field(ge=0)] = 0
    margin_pct: float | None = None
    break_even_revenue_per_cost: float | None = None
    confidence: Literal["low", "medium"] | None = None
    revenue_per_cost: ReturnBand | None = None
    incremental_revenue_inr: ReturnBand | None = None
    net_return_inr: ReturnBand | None = None
    roi_pct: ReturnBand | None = None


class RecommendationInput(BaseModel):
    event_id: Identifier
    trigger_id: Identifier
    signal_summary: Annotated[str, Field(max_length=2000)] = ""
    evidence_ids: list[Identifier] = Field(default_factory=list, max_length=40)
    candidates: list[Candidate] = Field(min_length=1, max_length=20)
    # Optional context for the reasoning step. The decision does not use these fields.
    brand: ShortText = ""
    as_of: str | None = None
    offer_window: list[str] = Field(default_factory=list, max_length=2)
    metros: list[ShortText] = Field(default_factory=list, max_length=40)
    trigger_name: ShortText = ""
    signals: list[SignalEvidence] = Field(default_factory=list, max_length=40)
    trigger_catalog: list[TriggerDefinition] = Field(default_factory=list, max_length=80)
    action_returns: list[ActionReturn] = Field(default_factory=list, max_length=10)


class RejectedCandidate(BaseModel):
    candidate_id: Identifier
    action_id: Identifier
    status: Literal["blocked", "needs_data"]
    checks: list[RuleCheck]


class OfferReasoningOutput(BaseModel):
    summary: str
    reasoning: str
    watch_next: list[str]
    suggested_trigger_id: str | None
    suggested_trigger_conditions: list[dict[str, Any]]
    return_summary: str = ""
    confidence: Literal["low", "medium", "high"]
    model: str | None
    mode: Literal["ai"]


class RecommendationOutput(BaseModel):
    event_id: Identifier
    trigger_id: Identifier
    candidate_id: Identifier
    action_id: Identifier
    status: Literal["monitor", "recommend"]
    approval_status: Literal["not_required", "pending"]
    required_approver: str | None
    total_cost_inr: int
    evidence_ids: list[Identifier]
    checks: list[RuleCheck]
    rejected_candidates: list[RejectedCandidate]
    next_review_at: str | None
    justification: str
    selection_mode: Literal["rules", "ai", "fallback"]
    review_id: str | None = None
    reasoning: OfferReasoningOutput | None = None
