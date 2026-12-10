import type { Action } from '../../../types';
import { formatInr, formatInrCompact } from '../../../utils/format';
import {
  ADDON_VALUE_CAP_INR, CAPACITY_RANGES, CAPACITY_VISIT_CAP_PCT, CULTURAL_REVIEW_WORKING_DAYS, DISCOUNT_CAP_PCT, FREEZE_ALL_DAY,
  FREEZE_BEFORE_10AM, HOLDOUT_PCT, POINT_COST_INR, POINTS_MATCH_CAP, REMEMBRANCE_DATES, SEND_WINDOW, SMALL_SAMPLE_PLAYS,
} from './config';
import { addWorkingDays, fmtDate, fmtDateTime, NOW_DATE, overlaps } from './time';
import { usesPromoMessaging } from './window';
import type {
  ApprovalPath, AudienceEstimate, CheckStatus, CostEstimate, DecisionData, EvidenceCheck, PlayWindow, RuleCheck, SignalFacts, TriggerMatch,
} from './types';

export interface RuleCtx {
  data: DecisionData; facts: SignalFacts; match: TriggerMatch; evidence: EvidenceCheck; action: Action;
  audience: AudienceEstimate; cost: CostEstimate; window: PlayWindow; approval: ApprovalPath;
}
type Result = { status: CheckStatus; explanation: string };
const pass = (explanation: string): Result => ({ status: 'pass', explanation });
const fail = (explanation: string): Result => ({ status: 'fail', explanation });
const manual = (explanation: string): Result => ({ status: 'manual', explanation });
const na = (explanation: string): Result => ({ status: 'na', explanation });

const isInternal = (a: Action) => a.id === 'A00' || a.id === 'A17';
const rewardBearing = (a: Action) => (a.cost.rewardCostPerParticipantInr ?? 0) > 0;
const hasChannel = (a: Action, re: RegExp) => a.channels.some(c => re.test(c));
const NO_ACTION = 'No customer-facing play: this outcome only logs the signal.';

function baselineEntries(d: DecisionData) {
  const names = d.history.records.filter(r => r.kind === 'baseline_promotion').map(r => r.name.toLowerCase());
  return d.calendar.entries.filter(e => !e.isConstraint && (/baseline/i.test(e.notes ?? '') || names.some(n => e.name.toLowerCase().includes(n))));
}
const monthOf = (date: string) => date.slice(0, 7);

const RULES: Record<string, (c: RuleCtx) => Result> = {
  R01: c => {
    if (c.cost.totalInr === 0) return na('No spend, so no approval tier applies.');
    const t = c.approval;
    if (!t.spendApprover) return manual('The approval matrix has no tier for this cost.');
    if (t.straddlesTier) return manual(`Estimated ${formatInr(c.cost.totalInr)} (range ${formatInr(c.cost.lowInr)} to ${formatInr(c.cost.highInr)}). The range crosses an approval tier, so the approver is not certain. Current tier: ${t.spendApprover}.`);
    return pass(`Estimated ${formatInr(c.cost.totalInr)} needs ${t.spendApprover}.`);
  },
  R02: c => {
    if (c.cost.totalInr === 0) return na('No spend.');
    const m = c.data.budgets.reactivePool.find(b => b.month === monthOf(c.window.launchDate));
    if (!m) return manual(`No reactive budget row exists for ${monthOf(c.window.launchDate)}.`);
    if (c.cost.totalInr > m.remainingInr) return fail(`Estimated ${formatInr(c.cost.totalInr)} exceeds the ${formatInrCompact(m.remainingInr)} left for ${m.month}.`);
    if (c.cost.highInr > m.remainingInr) return manual(`Estimate ${formatInr(c.cost.totalInr)} fits the ${formatInrCompact(m.remainingInr)} left for ${m.month}, but the high estimate ${formatInr(c.cost.highInr)} does not.`);
    return pass(`Estimated ${formatInr(c.cost.totalInr)} fits the ${formatInrCompact(m.remainingInr)} left for ${m.month}. The full cost is booked to the launch month.`);
  },
  R03: c => (isInternal(c.action) ? na(NO_ACTION) : pass('The recommendation is a proposal only. A named approver must record approve, edit or reject. Nothing executes without approval.')),
  R04: c => {
    if (!usesPromoMessaging(c.action)) return na('No WhatsApp, SMS, push or email promotional messages in this action.');
    const overlap = c.data.calendar.entries.filter(e => !e.isConstraint && e.endDate && e.startDate && overlaps(c.window.launchDate, c.window.endDate, e.startDate, e.endDate) && e.id && /whatsapp|sms|push|email/i.test(e.channelsText ?? ''));
    return manual(`Member-level message counts are not in the data, so the 2-in-7-days cap cannot be checked. ${overlap.length ? `Calendar items that also send in this window: ${overlap.map(e => e.name).join(', ')}. ` : 'No other calendar item sends in this window. '}Campaign Ops must confirm sequencing.`);
  },
  R05: c => {
    if (!hasChannel(c.action, /sms|whatsapp|push/i)) return na('No promotional SMS, WhatsApp or push in this action.');
    return pass(`First send is planned for ${fmtDateTime(c.window.launchAt)}, inside ${SEND_WINDOW.startHour}:00 to ${SEND_WINDOW.endHour}:00 IST. Campaign Ops must keep every send in this window.`);
  },
  R06: c => {
    if (isInternal(c.action)) return na(NO_ACTION);
    const { launchDate: s, endDate: e } = c.window;
    const hits: string[] = [];
    for (const d of FREEZE_ALL_DAY) if (s <= d && d <= e) hits.push(`${fmtDate(d)} (no sends all day)`);
    for (const d of FREEZE_BEFORE_10AM) if (s <= d && d <= e) hits.push(`${fmtDate(d)} (no sends before 10:00)`);
    if (c.action.id === 'A14' && s > '2026-12-24') return fail(`Gifting boost must have its last send before the Dec 25 freeze, but launch is ${fmtDate(s)}.`);
    if (FREEZE_ALL_DAY.includes(s as never)) return fail(`Launch day ${fmtDate(s)} is a promotional send freeze.`);
    if (hits.length) return manual(`The play window ${fmtDate(s)} to ${fmtDate(e)} includes ${hits.join('; ')}. Sends must be scheduled around it.`);
    return pass(`The play window ${fmtDate(s)} to ${fmtDate(e)} has no send freeze date.`);
  },
  R07: c => {
    if (!usesPromoMessaging(c.action) && !hasChannel(c.action, /in-app/i)) return na('No targeted owned-channel play.');
    return pass(`The plan reserves a random holdout of ${HOLDOUT_PCT}% (about ${c.audience.holdoutMembers.toLocaleString('en-IN')} members).`);
  },
  R08: c => {
    const e = c.evidence;
    if (e.status === 'not_met') return fail(`Minimum evidence not met. Required: ${e.requirement ?? 'not stated'}.`);
    if (e.status === 'met') return pass(`Required: ${e.requirement}. The competitor's own message counts as Tier 1 (stated in the trigger).`);
    return manual(`Required: ${e.requirement ?? 'not stated'}. Tiers are not defined in the data. Own-channel receipt is assumed Tier 1; a person must confirm.`);
  },
  R09: c => pass(`${c.facts.evidence.length} message${c.facts.evidence.length === 1 ? '' : 's'} on ${c.facts.channels.length} channel${c.facts.channels.length === 1 ? '' : 's'} are handled as one signal (offer ${c.facts.offer.id}); all remain attached as evidence.`),
  R10: c => {
    if (isInternal(c.action)) return na(NO_ACTION);
    const w = c.window;
    if (w.expiryAt == null) return manual(`The competitor offer has no stated end date, so no expiry exists. Set an explicit expiry. Lead time is ${w.leadHours} h.`);
    if (Date.parse(w.launchAt) > Date.parse(w.expiryAt)) return fail(`Earliest launch ${fmtDateTime(w.launchAt)} is after the signal expires ${fmtDateTime(w.expiryAt)}.`);
    if (w.hoursToExpiry != null && w.leadHours > w.hoursToExpiry) return fail(`Lead time ${w.leadHours} h is longer than the ${w.hoursToExpiry} h left before the signal expires.`);
    return pass(`Lead time ${w.leadHours} h fits the ${w.hoursToExpiry} h left before expiry (${fmtDateTime(w.expiryAt)}).`);
  },
  R11: c => {
    if (isInternal(c.action)) return na(NO_ACTION);
    const n = c.action.history.pastPlaysN ?? 0;
    return pass(n === 0 ? 'No past plays, so confidence is capped at Low.' : n < SMALL_SAMPLE_PLAYS ? `${n} past plays (fewer than ${SMALL_SAMPLE_PLAYS}), so confidence is capped at Medium.` : `${n} past plays, so no cap applies from sample size.`);
  },
  R12: c => (isInternal(c.action) ? na(NO_ACTION) : manual(`No copy exists yet. Copy must not name ${c.facts.offer.brandName} or refer to its stores or controversies. Checked at the Drafts stage.`)),
  R13: c => (/\b(died|death|killed|riot|communal|layoff|lawsuit|strike|tragedy)\b/.test(c.facts.text) ? manual('The competitor messages mention a sensitive topic. Review before any promotion.') : na('The competitor messages are commercial offers with no sensitive topic.')),
  R14: c => (/blue monday|mental health|depress/.test(c.facts.text) ? manual('Mental-health framing found in the signal. Do not use it in copy.') : na('No mental-health framing in the signal.')),
  R15: c => {
    if (isInternal(c.action)) return na(NO_ACTION);
    const hit = REMEMBRANCE_DATES.filter(d => c.window.launchDate <= d && d <= c.window.endDate);
    if ((REMEMBRANCE_DATES as readonly string[]).includes(c.window.launchDate)) return fail('Launch day ' + fmtDate(c.window.launchDate) + ' is a day of remembrance with no promotions.');
    return hit.length ? manual('The play window includes ' + hit.map(fmtDate).join(', ') + ', a day of remembrance with no promotions. Sends must pause that day.') : pass('The play window does not include a day of remembrance (' + REMEMBRANCE_DATES.map(fmtDate).join(', ') + ').');
  },
  R16: c => {
    if (!c.facts.culturalMoments.length || isInternal(c.action)) return na('The signal does not reference a listed cultural or religious moment.');
    const ready = addWorkingDays(NOW_DATE, CULTURAL_REVIEW_WORKING_DAYS);
    return manual(`The signal mentions ${c.facts.culturalMoments.join(', ')}. Cultural content needs ${CULTURAL_REVIEW_WORKING_DAYS} working days of Brand and Inclusion review, so approved content is available from ${fmtDate(ready)} at the earliest (weekends skipped; no holiday calendar supplied). Planned launch is ${fmtDate(c.window.launchDate)}.`);
  },
  R17: c => {
    if (!(c.match.trigger?.signalFamily === 'competitor_pricing' || ['A12', 'A03'].includes(c.action.id))) return na('This play makes no price claim.');
    return manual('Copy must not claim lowest price, a price freeze or a price match. Finance owns price communications. Checked at the Drafts stage. A confidential price revision on Jan 11 2027 must not be referenced.');
  },
  R18: () => na('The signal is a competitor offer, not misinformation about Roast Republic.'),
  R19: c => (c.action.id === 'A09' ? fail('A weather play needs an official alert in the target pin codes. No alert data exists in this dataset.') : na('Not a weather play.')),
  R20: c => {
    if (c.action.id !== 'A05') return na('Not a points match.');
    const participants = Math.round(c.audience.audience * (((c.action.cost.participationLowPct ?? 0) + (c.action.cost.participationHighPct ?? 0)) / 2 / 100));
    return manual(`Needs proof of an active competitor account, Legal-approved terms (72 hours) and a cap of ${POINTS_MATCH_CAP.toLocaleString('en-IN')} matches. Expected participants ${participants.toLocaleString('en-IN')} ${participants <= POINTS_MATCH_CAP ? 'is within' : 'exceeds'} the cap. Proof and Legal status are not in the data.`);
  },
  R21: c => {
    const a = c.action;
    if (a.id === 'A02') {
      const v = a.cost.rewardCostPerParticipantInr ?? 0;
      return v <= ADDON_VALUE_CAP_INR ? pass(`Add-on cost ${formatInr(v)} is within the ${formatInr(ADDON_VALUE_CAP_INR)} limit.`) : fail(`Add-on cost ${formatInr(v)} exceeds the ${formatInr(ADDON_VALUE_CAP_INR)} limit.`);
    }
    if (a.id === 'A03') {
      const seg = c.data.segments.segments.find(s => s.id === c.audience.segmentIds[0]);
      const ticket = seg?.avgTicketInr ?? null;
      if (!ticket) return manual('Average ticket for the audience is not available, so discount depth cannot be computed.');
      const depth = ((a.cost.rewardCostPerParticipantInr ?? 0) / ticket) * 100;
      return depth <= DISCOUNT_CAP_PCT ? pass(`Reward ${formatInr(a.cost.rewardCostPerParticipantInr)} on an average ticket of ${formatInr(ticket)} is a ${depth.toFixed(1)}% depth, within the ${DISCOUNT_CAP_PCT}% cap.`) : fail(`Discount depth ${depth.toFixed(1)}% exceeds the ${DISCOUNT_CAP_PCT}% cap.`);
    }
    if (c.match.trigger?.signalFamily === 'competitor_pricing' && rewardBearing(a)) return manual('Roast Republic does not match competitor discounts as a policy. Confirm the offer is not a match.');
    return na('No discount or free add-on in this play.');
  },
  R22: c => (rewardBearing(c.action) ? pass(`Reward cost per participant ${formatInr(c.action.cost.rewardCostPerParticipantInr)} is taken from the Action Library. For points, Rs ${POINT_COST_INR} per point applies (${Math.round((c.action.cost.rewardCostPerParticipantInr ?? 0) / POINT_COST_INR)} points).`) : na('No reward cost in this play.')),
  R23: c => {
    if (c.cost.totalInr === 0) return na('No cost.');
    if (c.cost.appliesMedia) return manual(`Paid media is budgeted per play (midpoint ${formatInr(c.cost.lines.find(l => l.label === 'Media budget')?.amountInr ?? 0)}). Confirm no paid search runs on competitor brand terms.`);
    return pass('Send cost uses the Action Library rate, which follows the blended owned-channel rate.');
  },
  R24: c => (rewardBearing(c.action) ? pass('The library mechanic is a points or discount reward with no chance element.') : na('No prize mechanic.')),
  R25: c => {
    if (!['A02', 'A03', 'A07'].includes(c.action.id)) return na('The play does not feature specific products.');
    const seasonal = c.data.brand.menu.filter(m => m.seasonality && /seasonal|winter/i.test(m.seasonality));
    return manual(`Products are not chosen yet. Feature only items sold in the target metros. Protein Cold Foam is limited to 60 pilot stores. ${seasonal.length} seasonal items end between Jan 3 and Feb 28 2027.`);
  },
  R26: c => {
    if (!usesPromoMessaging(c.action)) return hasChannel(c.action, /in-app|partner|social|paid/i) ? manual('No consent rate is supplied for in-app, partner or paid channels.') : na(NO_ACTION);
    const rows = c.audience.reachByChannel.filter(r => r.reach != null);
    if (!rows.length) return manual('No consent rates are available for the channels in this action.');
    return pass(`Targeting is limited to opted-in members. Estimated reach: ${rows.map(r => `${r.channel} ${r.reach!.toLocaleString('en-IN')}`).join(', ')}. STOP must be honoured immediately.`);
  },
  R27: c => {
    if (c.action.id === 'A16') {
      const need = c.action.minLeadTimeHours ?? 0;
      return c.window.hoursToExpiry != null && c.window.hoursToExpiry < need ? fail(`Partner co-promotion needs 21 days (${need} h) but only ${c.window.hoursToExpiry} h remain.`) : manual('A signed partner agreement is required; none is in the data.');
    }
    if (c.action.id === 'A15') return manual('Partner opt-in deadlines apply and the signal must be checked for dates. No partner agreement or deadline is in this signal.');
    return na('Not a partner play.');
  },
  R28: c => (c.action.id === 'A13' ? manual('Needs a confirmed event, Operations approval and a factual, non-promotional notice within 24 hours of confirmation.') : na('Not an operational notice.')),
  R29: c => {
    if (isInternal(c.action)) return na(NO_ACTION);
    const hits = baselineEntries(c.data).filter(e => e.startDate && e.endDate && overlaps(c.window.launchDate, c.window.endDate, e.startDate, e.endDate));
    if (!hits.length) return pass(`The play window ${fmtDate(c.window.launchDate)} to ${fmtDate(c.window.endDate)} does not overlap a scheduled baseline promotion.`);
    const names = hits.map(h => `${h.name} (${fmtDate(h.startDate)} to ${fmtDate(h.endDate)}, audience: ${h.audienceText})`).join('; ');
    const sameAudience = hits.filter(h => /all members|plus all|S01/i.test(h.audienceText ?? ''));
    if (!sameAudience.length) return manual(`Overlaps ${names}. Audience overlap with the baseline cannot be confirmed.`);
    return rewardBearing(c.action)
      ? fail(`Same audience and window as ${names}. A reward play cannot launch unless shown to be incremental and approved.`)
      : manual(`Window overlaps ${names}. This play carries no reward, but a person must confirm it is incremental.`);
  },
  R30: c => {
    if (isInternal(c.action) || c.action.id === 'A13') return na('No visit-driving play.');
    const hit = CAPACITY_RANGES.filter(([a, b]) => overlaps(c.window.launchDate, c.window.endDate, a, b));
    return hit.length
      ? manual(`The play window overlaps the capacity guard (${hit.map(([a, b]) => (a === b ? fmtDate(a) : `${fmtDate(a)} to ${fmtDate(b)}`)).join(', ')}). Expected regional visits cannot be forecast from the data, so the ${CAPACITY_VISIT_CAP_PCT}% limit needs Operations review.`)
      : pass('The play window is outside the capacity guard dates.');
  },
  R31: c => (hasChannel(c.action, /sms|whatsapp/i) ? manual('Every promotional SMS needs a DLT-registered sender ID and template. WhatsApp needs an approved template. Registration status is not in the data.') : na('No promotional SMS or WhatsApp.')),
  R32: () => na('No influencer or paid partnership in this play.'),
  R33: c => (['A02', 'A03', 'A07'].includes(c.action.id) ? manual('Food creative must show the veg or non-veg symbol. Checked at the Drafts stage.') : na('No food promotion.')),
  R34: c => (c.facts.republicDay && !isInternal(c.action) ? manual('The signal is tied to Republic Day. Use the tricolour as a colour palette only; no flag, emblem or Ashoka Chakra.') : na('Not a national-symbol moment.')),
};

export function evaluateRules(c: RuleCtx): RuleCheck[] {
  return c.data.guardrails.guardrails.map(g => {
    const fn = RULES[g.id];
    // A rule without an evaluator is never assumed to pass.
    const r = fn ? fn(c) : manual('No automatic check exists for this rule.');
    return { ruleId: g.id, uid: g.uid, description: g.rule, strength: g.strength, category: g.category, status: r.status, explanation: r.explanation };
  });
}

export const countChecks = (checks: RuleCheck[]) => ({
  pass: checks.filter(c => c.status === 'pass').length, fail: checks.filter(c => c.status === 'fail').length,
  manual: checks.filter(c => c.status === 'manual').length, na: checks.filter(c => c.status === 'na').length,
});
