import type { Action } from '../../../types';
import { formatInr } from '../../../utils/format';
import { AS_OF_ISO } from '../../../utils/asOf';
import { approvalPath } from './approval';
import { estimateAudience } from './audience';
import { buildBenchmark } from './benchmark';
import { assessConfidence } from './confidence';
import { ENGINE_VERSION, EVIDENCE_ASSUMPTION, HOLDOUT_PCT } from './config';
import { checkEvidence } from './evidence';
import { extractFacts } from './facts';
import { assessRelevance } from './relevance';
import { countChecks, evaluateRules } from './rules';
import { estimateCost } from './cost';
import { fmtDate } from './time';
import { matchTrigger } from './trigger';
import { planWindow } from './window';
import type { CandidateEvaluation, Confidence, DecisionData, DecisionResult, EvidenceCheck, Outcome, SignalFacts, TriggerMatch } from './types';

function evaluateCandidate(action: Action, role: CandidateEvaluation['role'], facts: SignalFacts, match: TriggerMatch, evidence: EvidenceCheck, data: DecisionData): CandidateEvaluation {
  const audience = estimateAudience(action, match.trigger, facts, data);
  const cost = estimateCost(action, audience);
  const window = planWindow(action, facts);
  const approval = approvalPath(action, cost, facts, data);
  const checks = evaluateRules({ data, facts, match, evidence, action, audience, cost, window, approval });
  const blockingRules = checks.filter(c => c.status === 'fail').map(c => c.ruleId);
  return { action, role, audience, cost, window, approval, benchmark: buildBenchmark(action, data), checks, counts: countChecks(checks), blockingRules, blocked: blockingRules.length > 0 };
}

const NO_CONFIDENCE: Confidence = { level: 'n/a', factors: [], note: 'No action is recommended, so there is nothing to rate. Do nothing (A00) remains a valid outcome.' };

/**
 * Deterministic demo decision. Same input always gives the same output. No AI model is used.
 * It only ever proposes actions that exist in the Action Library, and it never approves or publishes anything.
 */
export function analyseOffer(offerId: string, data: DecisionData): DecisionResult | null {
  const offer = data.offers.offers.find(o => o.id === offerId);
  if (!offer) return null;
  const actions = new Map(data.actions.actions.map(a => [a.id, a]));
  const a00 = actions.get('A00');
  if (!a00) throw new Error('Action Library has no A00. The engine cannot run without it.');

  const facts = extractFacts(offer, data);
  const match = matchTrigger(facts, data);
  const evidence = checkEvidence(facts, match);
  const relevance = assessRelevance(facts, data);
  const doNothing = evaluateCandidate(a00, 'do_nothing', facts, match, evidence, data);
  const t = match.trigger;
  const libraryActions = { defaultId: t?.defaultActionId ?? null, alternativeId: t?.alternativeActionId ?? null };

  let candidates: CandidateEvaluation[] = [];
  let outcome: Outcome;
  let recommended: CandidateEvaluation | null = null;
  const holdBase = 'Hold / Monitor (A00)';

  if (match.status === 'no_match') {
    outcome = { kind: 'hold_monitor', headline: holdBase, reason: 'No trigger in the library matches this offer, so no action can be proposed. Log it and keep monitoring.', reviewDate: null };
  } else if (evidence.status === 'not_met') {
    outcome = { kind: 'hold_monitor', headline: holdBase, reason: `Minimum evidence for ${t!.id} is not met (${evidence.requirement}). Log as WATCH (trigger T27).`, reviewDate: null };
  } else if (match.status === 'conditions_not_met') {
    const bad = match.clauses.filter(c => c.status === 'fail').map(c => `${c.label}: ${c.observed}`).join('; ');
    outcome = { kind: 'hold_monitor', headline: holdBase, reason: `${t!.id} ${t!.name} matches, but its condition is not met (${bad}).${match.reviewDate ? ` Re-evaluate on ${fmtDate(match.reviewDate)}.` : ''}`, reviewDate: match.reviewDate };
  } else if (relevance.level === 'Low') {
    outcome = { kind: 'hold_monitor', headline: holdBase, reason: `Brand relevance is Low. ${relevance.explanation[0]}`, reviewDate: null };
  } else {
    const def = actions.get(t!.defaultActionId);
    const alt = t!.alternativeActionId ? actions.get(t!.alternativeActionId) : undefined;
    if (!def) throw new Error(`Trigger ${t!.id} points to ${t!.defaultActionId}, which is not in the Action Library.`);
    candidates = [evaluateCandidate(def, 'default', facts, match, evidence, data)];
    if (alt) candidates.push(evaluateCandidate(alt, 'alternative', facts, match, evidence, data));
    const pick = candidates.find(c => !c.blocked && c.action.id !== 'A00' && c.action.id !== 'A17');
    if (pick) {
      recommended = pick;
      const first = pick.role === 'default';
      outcome = {
        kind: first ? 'recommend' : 'recommend_alternative',
        headline: `${pick.action.id} ${pick.action.name}`,
        reason: first
          ? `${t!.id} ${t!.name} matches and its default action passes every hard check that can be evaluated.${pick.counts.manual ? ` ${pick.counts.manual} check${pick.counts.manual === 1 ? '' : 's'} still need a person.` : ''}`
          : `The default action ${def.id} is blocked by ${candidates[0].blockingRules.join(', ')}. The trigger's alternative ${pick.action.id} passes.${pick.counts.manual ? ` ${pick.counts.manual} check${pick.counts.manual === 1 ? '' : 's'} still need a person.` : ''}`,
        reviewDate: null,
      };
    } else {
      outcome = {
        kind: 'hold_monitor', headline: holdBase,
        reason: `${candidates.map(c => `${c.action.id} is blocked by ${c.blockingRules.join(', ')}`).join('; ')}. No allowed action remains, so the outcome is to hold and monitor.`,
        reviewDate: null,
      };
    }
  }

  const basis = recommended ?? candidates[0] ?? null;
  const confidence = recommended ? assessConfidence(recommended, evidence, relevance, match) : NO_CONFIDENCE;

  const assumptions = [
    `Evidence tiers are not defined in the data. ${EVIDENCE_ASSUMPTION.source}.`,
    `Relevance thresholds are demo values, not workbook values.`,
    'Play timeline: earliest launch = snapshot + minimum lead time, moved into allowed send hours, and aligned to the competitor offer start when later.',
    'Spend is booked to the month of launch for the reactive budget check.',
    'Segment members are assumed to be spread in proportion to active members when a regional trigger scales the audience.',
    `The ${HOLDOUT_PCT}% holdout is part of the plan but is not removed from the cost estimate.`,
    'Member-level send counts, product stock, template registration and Legal status are not in the data, so related checks are Manual Review.',
  ];

  const hold = outcome.kind === 'hold_monitor';
  const steps: DecisionResult['steps'] = [
    { n: 1, title: 'Signal', result: `${offer.brandName} ${offer.id}: ${offer.summary ?? 'untitled'}; ${offer.messageCount} message${offer.messageCount === 1 ? '' : 's'}, ${offer.channels.length} channel${offer.channels.length === 1 ? '' : 's'}`, status: 'info' },
    { n: 2, title: 'Trigger', result: t ? `${t.id} ${t.name} (${match.strength} fit)${match.status === 'conditions_not_met' ? ', condition not met' : ''}` : 'No library trigger matches', status: !t ? 'fail' : match.status === 'conditions_not_met' ? 'fail' : match.strength === 'interpretive' ? 'manual' : 'pass' },
    { n: 3, title: 'Minimum evidence', result: !t ? 'Not assessed (no trigger)' : evidence.status === 'met' ? 'Met' : evidence.status === 'met_assumed' ? 'Met, assuming own-channel = Tier 1' : 'Not met', status: !t ? 'info' : evidence.status === 'met' ? 'pass' : evidence.status === 'met_assumed' ? 'manual' : 'fail' },
    { n: 4, title: 'Brand relevance', result: `${relevance.level}: ${Math.round(relevance.memberShare * 100)}% of members in observed metros`, status: relevance.level === 'Low' ? 'fail' : relevance.level === 'Medium' ? 'manual' : 'pass' },
    { n: 5, title: 'Audience and cost', result: basis ? `${basis.audience.audience.toLocaleString('en-IN')} members, ${formatInr(basis.cost.totalInr)} estimated` : 'Not computed (no action proposed)', status: basis ? 'info' : 'info' },
    { n: 6, title: 'Constraints', result: basis ? `${basis.counts.pass} pass, ${basis.counts.fail} fail, ${basis.counts.manual} manual review` : 'Not run (no action proposed)', status: basis ? (basis.counts.fail ? 'fail' : basis.counts.manual ? 'manual' : 'pass') : 'info' },
    { n: 7, title: 'Outcome', result: outcome.headline, status: hold ? 'manual' : 'pass' },
  ];

  return {
    engine: { kind: 'deterministic_demo', version: ENGINE_VERSION, aiGenerated: false, asOf: AS_OF_ISO },
    libraryActions, facts, triggerMatch: match, evidence, relevance, outcome, recommended, candidates, doNothing, confidence, assumptions, steps,
  };
}
