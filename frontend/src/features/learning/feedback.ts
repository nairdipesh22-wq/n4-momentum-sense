import { createLocalStore, useLocalStore } from '../../state/localStore';
import { markStep } from '../demo/journey';

/**
 * Decision feedback: what a reviewer did with a recommendation and why.
 * Every record here is SIMULATED DEMO feedback entered in this browser. It is not a measured campaign outcome.
 */
export type FeedbackDecision = 'approved' | 'rejected' | 'modified';
export const DECISION_LABEL: Record<FeedbackDecision, string> = { approved: 'Approved', rejected: 'Rejected', modified: 'Modified' };

export const FEEDBACK_REASONS = [
  'Good brand and signal fit',
  'Evidence not strong enough',
  'Guardrail or compliance concern',
  'Budget or cost concern',
  'Timing or launch window',
  'Audience or segment choice',
  'Copy or creative changes needed',
  'Overlaps another promotion',
  'Other',
] as const;
export type FeedbackReason = (typeof FEEDBACK_REASONS)[number];

export interface FeedbackEntry {
  id: string;
  simulated: true;
  seq: number;
  decision: FeedbackDecision;
  reason: FeedbackReason;
  comment: string;
  offerId: string;
  actionId: string | null;
  draftId: string | null;
  /** Logged decision (DEC-nnn) when the feedback is about a Hold / Do Nothing choice. */
  decisionId?: string | null;
}
export interface FeedbackState { version: 1; next: number; entries: FeedbackEntry[] }

export interface FeedbackInput { decision: FeedbackDecision; reason: FeedbackReason; comment: string; offerId: string; actionId: string | null; draftId: string | null; decisionId?: string | null }

/** Returns a message when the input cannot be recorded. A comment is required for Rejected and Modified. */
export function validateFeedback(i: Partial<FeedbackInput>): string | null {
  if (!i.offerId) return 'Choose what the feedback is about.';
  if (!i.decision) return 'Choose Approved, Rejected or Modified.';
  if (!i.reason) return 'Choose a feedback reason.';
  if (i.decision !== 'approved' && !(i.comment ?? '').trim()) return 'Add a reviewer comment for a Rejected or Modified decision.';
  return null;
}

export function tally(entries: FeedbackEntry[]) {
  const byDecision: Record<FeedbackDecision, number> = { approved: 0, rejected: 0, modified: 0 };
  const byReason = new Map<string, number>();
  for (const e of entries) {
    byDecision[e.decision] += 1;
    byReason.set(e.reason, (byReason.get(e.reason) ?? 0) + 1);
  }
  return { byDecision, byReason: [...byReason.entries()].sort((a, b) => b[1] - a[1]) };
}

const initial: FeedbackState = { version: 1, next: 1, entries: [] };
const valid = (v: unknown): v is FeedbackState => !!v && typeof v === 'object' && (v as FeedbackState).version === 1 && Array.isArray((v as FeedbackState).entries);
export const feedbackStore = createLocalStore<FeedbackState>('momentum-sense.feedback.v1', initial, valid);
export const useFeedback = () => useLocalStore(feedbackStore);

export function recordFeedback(i: FeedbackInput): FeedbackEntry | null {
  if (validateFeedback(i)) return null;
  const s = feedbackStore.get();
  const entry: FeedbackEntry = { id: `MYFB-${String(s.next).padStart(3, '0')}`, simulated: true, seq: s.next, ...i, comment: i.comment.trim() };
  feedbackStore.set(p => ({ ...p, next: p.next + 1, entries: [entry, ...p.entries] }));
  markStep('feedback');
  return entry;
}
export const clearFeedback = () => feedbackStore.reset();
