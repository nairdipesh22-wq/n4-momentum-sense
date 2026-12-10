"""Request and response schemas for the recommendation stage."""

from typing import Annotated, Literal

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


class RecommendationInput(BaseModel):
    event_id: Identifier
    trigger_id: Identifier
    signal_summary: Annotated[str, Field(max_length=2000)] = ""
    evidence_ids: list[Identifier] = Field(default_factory=list, max_length=40)
    candidates: list[Candidate] = Field(min_length=1, max_length=20)


class RejectedCandidate(BaseModel):
    candidate_id: Identifier
    action_id: Identifier
    status: Literal["blocked", "needs_data"]
    checks: list[RuleCheck]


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
