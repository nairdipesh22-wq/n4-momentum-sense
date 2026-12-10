import { MANUAL_REVIEW_CONFIDENCE_CAP, SMALL_SAMPLE_PLAYS } from './config';
import type { CandidateEvaluation, Confidence, EvidenceCheck, Relevance, TriggerMatch } from './types';

type Level = 'High' | 'Medium' | 'Low';
const order: Level[] = ['Low', 'Medium', 'High'];

/**
 * Rule-based confidence. It is the lowest cap that any factor sets. It is not a statistical probability
 * and not an AI judgement. R11 is applied exactly as written.
 */
export function assessConfidence(c: CandidateEvaluation, ev: EvidenceCheck, rel: Relevance, m: TriggerMatch): Confidence {
  const n = c.action.history.pastPlaysN ?? 0;
  const manual = c.counts.manual;
  const factors: Confidence['factors'] = [
    { label: 'Past plays of this action', effect: n === 0 ? 'No history: capped at Low (R11)' : n < SMALL_SAMPLE_PLAYS ? `${n} past plays, fewer than ${SMALL_SAMPLE_PLAYS}: capped at Medium (R11)` : `${n} past plays: no cap`, cap: n === 0 ? 'Low' : n < SMALL_SAMPLE_PLAYS ? 'Medium' : null },
    { label: 'Evidence', effect: ev.corroborated ? `Seen on ${ev.channels} channels: no cap` : 'One channel only: capped at Medium', cap: ev.corroborated ? null : 'Medium' },
    { label: 'Evidence tier', effect: ev.supportedByTriggerText ? 'Tier 1 stated by the trigger: no cap' : 'Tier is assumed, not defined in the data: capped at Medium', cap: ev.supportedByTriggerText ? null : 'Medium' },
    { label: 'Brand relevance', effect: `${rel.level} relevance`, cap: rel.level === 'High' ? null : rel.level },
    { label: 'Trigger match', effect: m.strength === 'interpretive' ? 'Loose fit to the trigger: capped at Medium' : 'Direct fit: no cap', cap: m.strength === 'interpretive' ? 'Medium' : null },
    { label: 'Open manual-review checks', effect: manual >= MANUAL_REVIEW_CONFIDENCE_CAP ? `${manual} unresolved checks (demo limit ${MANUAL_REVIEW_CONFIDENCE_CAP}): capped at Medium` : `${manual} unresolved checks: no cap`, cap: manual >= MANUAL_REVIEW_CONFIDENCE_CAP ? 'Medium' : null },
  ];
  const level = factors.reduce<Level>((acc, f) => (f.cap && order.indexOf(f.cap) < order.indexOf(acc) ? f.cap : acc), 'High');
  return { level, factors, note: 'Rule-based demo rating: the lowest cap among the factors. It is not a probability of success.' };
}
