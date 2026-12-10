import type { Action } from '../../../types';
import { formatInr } from '../../../utils/format';
import type { AudienceEstimate, CostEstimate } from './types';

const n0 = (v: number | null) => v ?? 0;

/**
 * README cost model: fixed + audience x send / 1,000 + audience x participation x reward + media.
 * The estimate uses the participation midpoint and the media midpoint. The range uses the low and high ends.
 */
export function estimateCost(action: Action, aud: AudienceEstimate): CostEstimate {
  const c = action.cost;
  const a = aud.audience;
  const fixed = n0(c.fixedInr);
  const send = (a * n0(c.sendCostPer1000Inr)) / 1000;
  const partMid = (n0(c.participationLowPct) + n0(c.participationHighPct)) / 2 / 100;
  const reward = a * partMid * n0(c.rewardCostPerParticipantInr);
  const mediaLow = n0(c.mediaBudgetLowInr), mediaHigh = n0(c.mediaBudgetHighInr);
  const mediaMid = (mediaLow + mediaHigh) / 2;
  const appliesMedia = mediaHigh > 0;
  const rewardAt = (p: number) => a * (p / 100) * n0(c.rewardCostPerParticipantInr);
  const lines = [
    { label: 'Fixed cost', formula: 'From Action Library', amountInr: fixed },
    { label: 'Send cost', formula: `${a.toLocaleString('en-IN')} audience x ${formatInr(n0(c.sendCostPer1000Inr))} per 1,000`, amountInr: send },
    { label: 'Reward cost', formula: `${a.toLocaleString('en-IN')} x ${(partMid * 100).toFixed(1)}% participation (midpoint) x ${formatInr(n0(c.rewardCostPerParticipantInr))}`, amountInr: reward },
    ...(appliesMedia ? [{ label: 'Media budget', formula: `Midpoint of ${formatInr(mediaLow)} to ${formatInr(mediaHigh)}`, amountInr: mediaMid }] : []),
  ].map(l => ({ ...l, amountInr: Math.round(l.amountInr) }));
  const total = lines.reduce((s, l) => s + l.amountInr, 0);
  return {
    lines, totalInr: total, appliesMedia,
    lowInr: Math.round(fixed + send + rewardAt(n0(c.participationLowPct)) + mediaLow),
    highInr: Math.round(fixed + send + rewardAt(n0(c.participationHighPct)) + mediaHigh),
    assumptions: [
      'Participation uses the midpoint of the Action Library range (README).',
      'Audience is targeted members before the 10% holdout, so send cost is counted for the holdout too (conservative).',
      `Send cost is the Action Library rate (${formatInr(n0(c.sendCostPer1000Inr))} per 1,000; blended rate per R23).`,
      'Reward cost per participant is taken from the Action Library. For points, R22 values a point at Rs 0.20.',
      ...(appliesMedia ? ['Media spend is a free range in the library; the midpoint is used for the estimate.'] : []),
      'Reference accuracy: the formula reproduced past play costs within about -11% to +23% for non-media actions.',
    ],
  };
}
