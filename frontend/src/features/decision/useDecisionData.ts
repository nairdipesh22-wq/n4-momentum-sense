import { useServiceQuery } from '../../hooks';
import type { DecisionData } from './engine';

/** Loads every fixture the decision engine reads. */
export function useDecisionData() {
  return useServiceQuery<DecisionData>(async s => {
    const [actions, triggers, guardrails, segments, calendar, budgets, approvals, brand, geo, history, offers, signals, competitors] = await Promise.all([
      s.getActions(), s.getTriggers(), s.getGuardrails(), s.getSegments(), s.getCampaignCalendar(), s.getBudgets(), s.getApprovals(),
      s.getBrand(), s.getRegionsMetros(), s.getCampaignHistory(), s.getOffers(), s.getSignals(), s.getCompetitors(),
    ]);
    return { actions, triggers, guardrails, segments, calendar, budgets, approvals, brand, geo, history, offers, signals, competitors };
  });
}
