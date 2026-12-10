import { createLocalStore, useLocalStore } from '../../state/localStore';

/**
 * Progress through the guided demo journey. Steps are marked by the pages when the user actually does the thing,
 * so the bar reflects real use, not a script.
 */
export const JOURNEY_STEPS = [
  { id: 'overview', label: 'Overview', short: 'Overview' },
  { id: 'signals', label: 'Signal Intelligence', short: 'Signals' },
  { id: 'details', label: 'Signal details', short: 'Details' },
  { id: 'analyse', label: 'Analyse', short: 'Analyse' },
  { id: 'studio', label: 'Decision Studio', short: 'Studio' },
  { id: 'constraints', label: 'Constraint validation', short: 'Constraints' },
  { id: 'recommendation', label: 'Recommendation', short: 'Recommend' },
  { id: 'draft', label: 'Draft creation', short: 'Draft' },
  { id: 'approval', label: 'Approval', short: 'Approval' },
  { id: 'history', label: 'Decision history', short: 'History' },
  { id: 'feedback', label: 'Feedback', short: 'Feedback' },
] as const;
export type StepId = (typeof JOURNEY_STEPS)[number]['id'];

export interface JourneyState {
  version: 1;
  scenario: { offerId: string; key: string; label: string } | null;
  done: StepId[];
  skipped: StepId[];
}
const initial: JourneyState = { version: 1, scenario: null, done: [], skipped: [] };
const valid = (v: unknown): v is JourneyState => !!v && typeof v === 'object' && (v as JourneyState).version === 1 && Array.isArray((v as JourneyState).done);

export const journeyStore = createLocalStore<JourneyState>('momentum-sense.journey.v1', initial, valid);
export const useJourney = () => useLocalStore(journeyStore);

export function markStep(id: StepId): void {
  if (journeyStore.get().done.includes(id)) return;
  journeyStore.set(s => ({ ...s, done: [...s.done, id] }));
}
export function skipStep(id: StepId): void {
  if (journeyStore.get().skipped.includes(id)) return;
  journeyStore.set(s => ({ ...s, skipped: [...s.skipped, id] }));
}
export function startScenario(scenario: NonNullable<JourneyState['scenario']>): void {
  journeyStore.set(() => ({ ...initial, scenario, done: ['overview'] }));
}
