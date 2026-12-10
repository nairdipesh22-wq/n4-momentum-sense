import { createLocalStore, useLocalStore } from '../../state/localStore';
import { takeSeq } from '../drafts/draftStore';
import { markStep, skipStep } from '../demo/journey';

/**
 * Decisions that do not become a draft: accepting a Hold / Monitor outcome, or choosing Do Nothing (A00)
 * over a recommendation. Drafts keep their own event history. Both appear together on the History page.
 */
export type LoggedChoice = 'hold_monitor' | 'do_nothing_instead';
export const CHOICE_LABEL: Record<LoggedChoice, string> = { hold_monitor: 'Hold / Monitor accepted', do_nothing_instead: 'Do Nothing chosen instead' };

export interface LoggedDecision {
  id: string; seq: number; offerId: string; competitorName: string; signalSummary: string;
  engineOutcome: string; engineActionId: string | null; choice: LoggedChoice; note: string; role: string;
}
export interface DecisionLogState { version: 1; next: number; entries: LoggedDecision[] }

const initial: DecisionLogState = { version: 1, next: 1, entries: [] };
const valid = (v: unknown): v is DecisionLogState => !!v && typeof v === 'object' && (v as DecisionLogState).version === 1 && Array.isArray((v as DecisionLogState).entries);
export const decisionLogStore = createLocalStore<DecisionLogState>('momentum-sense.decisions.v1', initial, valid);
export const useDecisionLog = () => useLocalStore(decisionLogStore);

export function logDecision(i: Omit<LoggedDecision, 'id' | 'seq'>): LoggedDecision {
  const seq = takeSeq();
  const n = decisionLogStore.get().next;
  const entry: LoggedDecision = { ...i, id: `DEC-${String(n).padStart(3, '0')}`, seq, note: i.note.trim() };
  decisionLogStore.set(s => ({ ...s, next: s.next + 1, entries: [...s.entries, entry] }));
  // Nothing is drafted for these choices, so the draft step is skipped and the decision itself is the approval-stage record.
  skipStep('draft');
  markStep('approval');
  return entry;
}
