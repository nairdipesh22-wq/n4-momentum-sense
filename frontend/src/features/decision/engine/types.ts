import type {
  Action, ActionsFile, ApprovalsFile, BrandFile, BudgetsFile, CampaignCalendarFile, CampaignHistoryFile, CompetitorsFile,
  GuardrailsFile, Offer, OffersFile, RegionsMetrosFile, SegmentsFile, Signal, SignalChannel, SignalsFile, Trigger, TriggersFile,
} from '../../../types';

export interface DecisionData {
  actions: ActionsFile; triggers: TriggersFile; guardrails: GuardrailsFile; segments: SegmentsFile; calendar: CampaignCalendarFile;
  budgets: BudgetsFile; approvals: ApprovalsFile; brand: BrandFile; geo: RegionsMetrosFile; history: CampaignHistoryFile;
  offers: OffersFile; signals: SignalsFile; competitors: CompetitorsFile;
}

export type CheckStatus = 'pass' | 'fail' | 'manual' | 'na';

export interface RuleCheck {
  ruleId: string; uid: string; description: string; strength: 'Hard' | 'Soft'; category: string;
  status: CheckStatus; explanation: string;
}

export interface SignalFacts {
  offer: Offer; evidence: Signal[]; text: string; start: string | null; end: string | null;
  startsInDays: number | null; endsInDays: number | null; festivals: string[]; culturalMoments: string[]; republicDay: boolean;
  channels: SignalChannel[]; metroIds: string[]; hasReal: boolean;
}

export type ClauseStatus = 'pass' | 'fail' | 'manual' | 'info';
export interface Clause { label: string; expected: string; observed: string; status: ClauseStatus }

export interface TriggerMatch {
  status: 'matched' | 'conditions_not_met' | 'no_match';
  trigger: Trigger | null;
  strength: 'direct' | 'interpretive' | null;
  rationale: string;
  clauses: Clause[];
  alsoConsidered: { id: string; name: string; reason: string }[];
  reviewDate: string | null;
}

export interface EvidenceCheck {
  status: 'met' | 'met_assumed' | 'not_met';
  requirement: string | null;
  assumedTier: number;
  supportedByTriggerText: boolean;
  channels: number; messages: number; corroborated: boolean;
  notes: string[];
}

export interface Relevance {
  level: 'High' | 'Medium' | 'Low';
  coreCompetitor: boolean;
  observedMetros: { id: string; stores: number; members: number }[];
  stores: number; members: number; memberShare: number; storeShare: number;
  explanation: string[];
}

export interface AudienceEstimate {
  segmentIds: string[]; segmentNames: string[];
  baseMembers: number; geoShare: number; regional: boolean; audience: number;
  overlapUpperBound: boolean;
  reachByChannel: { channel: string; reach: number | null; note: string }[];
  holdoutMembers: number;
  notes: string[];
}

export interface CostLine { label: string; formula: string; amountInr: number }
export interface CostEstimate {
  lines: CostLine[]; totalInr: number; lowInr: number; highInr: number;
  assumptions: string[]; appliesMedia: boolean;
}

export interface PlayWindow {
  earliestLaunchAt: string; launchAt: string; launchDate: string; endDate: string; leadHours: number;
  expiryAt: string | null; hoursToExpiry: number | null; notes: string[];
}

export interface ApprovalStep { name: string; approver: string; basis: string; turnaround: string | null; required: boolean }
export interface ApprovalPath { spendApprover: string | null; spendTierId: string | null; straddlesTier: boolean; steps: ApprovalStep[]; note: string }

export interface Benchmark {
  actionId: string; pastPlaysN: number | null; lift: { p25: number | null; median: number | null; p75: number | null; kpi: string | null };
  recorded: { plays: number; costMinInr: number | null; costMedianInr: number | null; costMaxInr: number | null; roiMedian: number | null; signalToLaunchMedianHours: number | null };
  smallSample: boolean; caveats: string[];
}

export interface CandidateEvaluation {
  action: Action; role: 'default' | 'alternative' | 'do_nothing';
  audience: AudienceEstimate; cost: CostEstimate; window: PlayWindow; approval: ApprovalPath; benchmark: Benchmark;
  checks: RuleCheck[];
  counts: { pass: number; fail: number; manual: number; na: number };
  blockingRules: string[]; blocked: boolean;
}

export interface Confidence { level: 'High' | 'Medium' | 'Low' | 'n/a'; factors: { label: string; effect: string; cap: 'High' | 'Medium' | 'Low' | null }[]; note: string }

export type OutcomeKind = 'recommend' | 'recommend_alternative' | 'hold_monitor';
export interface Outcome { kind: OutcomeKind; headline: string; reason: string; reviewDate: string | null }

export interface DecisionResult {
  engine: { kind: 'deterministic_demo'; version: string; aiGenerated: false; asOf: string };
  libraryActions: { defaultId: string | null; alternativeId: string | null };
  facts: SignalFacts;
  triggerMatch: TriggerMatch; evidence: EvidenceCheck; relevance: Relevance;
  outcome: Outcome;
  recommended: CandidateEvaluation | null;
  candidates: CandidateEvaluation[];
  doNothing: CandidateEvaluation;
  confidence: Confidence;
  assumptions: string[];
  steps: { n: number; title: string; result: string; status: 'pass' | 'fail' | 'manual' | 'info' }[];
}
