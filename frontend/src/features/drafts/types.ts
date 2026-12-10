import type { CheckStatus } from '../decision/engine';

export type DraftStatus = 'draft' | 'pending_approval' | 'approved' | 'rejected';

export interface CopyBlock {
  /** Channel label from the Action Library, for example "WhatsApp". */
  channel: string;
  /** Where the starting text came from: a supplied template id, or demo-composed. */
  source: string;
  text: string;
  /** The text changed after generation. */
  edited: boolean;
}

export interface ApprovalStepState {
  key: string;
  name: string;
  approver: string;
  basis: string;
  turnaround: string | null;
  kind: 'spend' | 'special';
  decision: null | { outcome: 'approved' | 'rejected'; byRole: string; comment: string; seq: number };
}

export type DraftEventType = 'created' | 'edited' | 'submitted' | 'withdrawn' | 'step_approved' | 'step_rejected' | 'fully_approved' | 'revised';
export interface DraftEvent { seq: number; type: DraftEventType; role: string; note: string }

export interface EngineSnapshot {
  engineVersion: string;
  outcomeKind: string;
  confidence: string;
  counts: { pass: number; fail: number; manual: number; na: number };
  failRuleIds: string[];
  manualRuleIds: string[];
}

export interface Draft {
  id: string;
  version: number;
  offerId: string;
  competitorName: string;
  signalSummary: string;
  actionId: string;
  actionName: string;
  triggerId: string;
  triggerName: string;
  title: string;
  description: string;
  copy: CopyBlock[];
  templateId: string | null;
  templateNote: string;
  hardCodedDates: boolean;
  segment: string;
  channels: string[];
  audience: number;
  costInr: number;
  costLowInr: number;
  costHighInr: number;
  playWindow: { launchDate: string; endDate: string };
  approvalNote: string;
  steps: ApprovalStepState[];
  snapshot: EngineSnapshot;
  /** Submitter confirmed that Manual Review items were looked at. */
  manualAcknowledged: boolean;
  status: DraftStatus;
  creatorRole: string;
  events: DraftEvent[];
}

export interface DraftsState { version: 1; nextSeq: number; nextDraft: number; role: string; drafts: Draft[] }

/** Brand compliance results reuse the constraint-check shape so the same list component renders both. */
export type { CheckStatus };
