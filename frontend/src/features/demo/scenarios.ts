import type { DecisionResult } from '../decision/engine';

/**
 * Demo scenarios are CHOSEN from engine output, never fixed in advance. If the data changes, the picks change.
 *  - allowed: an unblocked recommendation on the library default action, backed by the most channels and the fewest Manual Reviews.
 *  - hold_guardrail: the trigger matches but every candidate action is blocked by a hard rule.
 *  - hold_timing: the trigger matches but its own timing condition is not met yet.
 */
export type ScenarioKey = 'allowed' | 'hold_guardrail' | 'hold_timing';
export interface Scenario { key: ScenarioKey; label: string; blurb: string; offerId: string; result: DecisionResult; evidence: string[] }

const channels = (r: DecisionResult) => r.facts.channels.length;
const manual = (r: DecisionResult) => r.recommended?.counts.manual ?? 99;
const byId = (a: DecisionResult, b: DecisionResult) => a.facts.offer.id.localeCompare(b.facts.offer.id);

function evidenceLines(r: DecisionResult): string[] {
  const o = r.facts.offer;
  return [
    `${o.brandName}: ${o.summary ?? 'no summary'}`,
    `${r.facts.evidence.length} messages on ${channels(r)} channel${channels(r) > 1 ? 's' : ''}`,
    r.triggerMatch.trigger ? `Trigger ${r.triggerMatch.trigger.id} ${r.triggerMatch.trigger.name}: ${r.triggerMatch.status.replace(/_/g, ' ')}` : 'No trigger matches',
    `Relevance ${r.relevance.level}`,
    r.outcome.reason,
  ];
}

export function chooseScenarios(results: DecisionResult[]): Scenario[] {
  const out: Scenario[] = [];
  const pick = (key: ScenarioKey, label: string, blurb: string, pool: DecisionResult[], sort: (a: DecisionResult, b: DecisionResult) => number) => {
    const r = [...pool].sort(sort)[0];
    if (r) out.push({ key, label, blurb, offerId: r.facts.offer.id, result: r, evidence: evidenceLines(r) });
  };
  const direct = results.filter(r => r.outcome.kind === 'recommend');
  const allowed = direct.length ? direct : results.filter(r => r.outcome.kind === 'recommend_alternative');
  pick('allowed', 'A response can be considered', 'The rules allow an action. Follow it through draft, approval, history and feedback.', allowed,
    (a, b) => channels(b) - channels(a) || manual(a) - manual(b) || byId(a, b));
  pick('hold_guardrail', 'Hold: a guardrail blocks every action', 'The signal matches a trigger, but hard rules block each candidate. Do Nothing stays valid.',
    results.filter(r => r.outcome.kind === 'hold_monitor' && r.triggerMatch.status === 'matched'), (a, b) => channels(b) - channels(a) || byId(a, b));
  pick('hold_timing', 'Hold: too early to act', 'The trigger matches but its timing condition is not met yet. Monitor and review later.',
    results.filter(r => r.outcome.kind === 'hold_monitor' && r.triggerMatch.status === 'conditions_not_met'), (a, b) => channels(b) - channels(a) || byId(a, b));
  return out;
}
