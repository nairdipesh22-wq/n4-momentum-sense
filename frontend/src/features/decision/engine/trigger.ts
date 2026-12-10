import { CULTURAL_TERMS } from './config';
import { addDays, fmtDate, NOW_DATE } from './time';
import type { Clause, DecisionData, SignalFacts, TriggerMatch } from './types';

interface Matcher { triggerId: string; test: (f: SignalFacts) => 'direct' | 'interpretive' | null; why: string }

const has = (f: SignalFacts, re: RegExp) => re.test((f.offer.summary ?? '').toLowerCase());

/**
 * Library triggers that a competitor offer can raise. First hit wins; the others are listed as "also considered".
 * Only triggers that exist in the Triggers sheet are used. Interpretive matches are flagged for manual confirmation.
 */
const MATCHERS: Matcher[] = [
  { triggerId: 'T11', why: 'Offer is a gift voucher or e-gift card promotion', test: f => (has(f, /e-?gift|gift card|gift voucher/) ? 'direct' : null) },
  { triggerId: 'T28', why: 'Offer is a time-boxed points or loyalty promotion', test: f => (has(f, /\b(stars?|beans?|points?)\b|streak/) ? 'direct' : null) },
  { triggerId: 'T02', why: 'Offer is a discount, price cut or fee waiver', test: f => (has(f, /\d+%\s*off|rs\s*[\d,]+\s*off|\bflat\b/) ? 'direct' : has(f, /free delivery|no surge/) ? 'interpretive' : null) },
  { triggerId: 'T21', why: 'Offer gives a free item', test: f => (has(f, /\bfree\b|complimentary|buy \d.*get/) ? 'direct' : null) },
  { triggerId: 'T22', why: 'Offer is a menu or product launch', test: f => (has(f, /\bmenu\b/) ? 'direct' : has(f, /winter combo/) ? 'interpretive' : null) },
];

function triggerClauses(id: string, f: SignalFacts, data: DecisionData, strength: 'direct' | 'interpretive'): Clause[] {
  const cl: Clause[] = [];
  const typeOk: Record<string, string> = { T11: 'competitor_promo / gift_voucher', T28: 'competitor_promo / festival_points', T02: 'competitor_pricing / price_cut', T21: 'competitor_promo / free_item_or_daypart', T22: 'competitor_product' };
  cl.push({
    label: 'Signal type', expected: typeOk[id] ?? 'n/a',
    observed: strength === 'direct' ? 'Offer text fits this type' : 'Offer text only loosely fits this type',
    status: strength === 'direct' ? 'pass' : 'manual',
  });
  if (id === 'T28') {
    const d = f.startsInDays;
    cl.push({
      label: 'Competitor offer starts within 21 days', expected: 'start_within_days <= 21',
      observed: d == null ? 'Start date not stated' : d < 0 ? `Started ${-d} days ago` : `Starts in ${d} days (${fmtDate(f.start)})`,
      status: d == null ? 'manual' : d <= 21 ? 'pass' : 'fail',
    });
    cl.push({ label: 'Seen in more than one channel (ideal)', expected: 'two channels preferred', observed: `${f.channels.length} channel${f.channels.length === 1 ? '' : 's'}`, status: f.channels.length >= 2 ? 'pass' : 'info' });
  }
  if (id === 'T02') cl.push({ label: 'Overlaps a region with Roast Republic stores', expected: 'overlap_regions_min >= 1', observed: `${f.metroIds.length} metros with stores`, status: f.metroIds.length >= 1 ? 'pass' : 'fail' });
  if (id === 'T22') {
    const seasonal = data.brand.menu.filter(m => m.seasonality && /seasonal|winter/i.test(m.seasonality));
    cl.push({
      label: 'Roast Republic has an equivalent product', expected: 'roast_republic_equivalent = true',
      observed: seasonal.length ? `${seasonal.length} seasonal menu items (${seasonal.slice(0, 3).map(m => m.name).join(', ')})` : 'No seasonal menu items listed',
      status: seasonal.length ? 'pass' : 'manual',
    });
  }
  if (f.startsInDays != null && f.startsInDays > 21 && id !== 'T28') cl.push({ label: 'Timing', expected: 'Informational', observed: 'Competitor offer starts in ' + f.startsInDays + ' days, so launch is planned that far ahead. Revisit closer to the date.', status: 'info' });
  if (id === 'T11') cl.push({ label: 'Audience', expected: 'S11 (gift voucher buyers)', observed: 'Default audience from trigger', status: 'info' });
  return cl;
}

export function matchTrigger(f: SignalFacts, data: DecisionData): TriggerMatch {
  const hits = MATCHERS.map(m => ({ m, strength: m.test(f) })).filter(h => h.strength !== null);
  const byId = new Map(data.triggers.triggers.map(t => [t.id, t]));
  const first = hits.find(h => byId.has(h.m.triggerId));
  if (!first) {
    return {
      status: 'no_match', trigger: null, strength: null, alsoConsidered: [], clauses: [], reviewDate: null,
      rationale: 'No trigger in the library describes this kind of competitor offer (for example a bundle, gift box or party pack). Nothing is invented, so the outcome is to log and monitor.',
    };
  }
  const trigger = byId.get(first.m.triggerId)!;
  const strength = first.strength as 'direct' | 'interpretive';
  const clauses = triggerClauses(trigger.id, f, data, strength);
  const failing = clauses.find(c => c.status === 'fail');
  let reviewDate: string | null = null;
  if (failing && trigger.id === 'T28' && f.start) {
    const d = addDays(f.start, -21);
    reviewDate = d > NOW_DATE ? d : null;
  }
  return {
    status: failing ? 'conditions_not_met' : 'matched', trigger, strength,
    rationale: `${first.m.why}${f.culturalMoments.length ? `; mentions ${f.culturalMoments.join(', ')}` : ''}.`,
    clauses,
    alsoConsidered: hits.filter(h => h !== first && byId.has(h.m.triggerId)).map(h => ({ id: h.m.triggerId, name: byId.get(h.m.triggerId)!.name, reason: h.m.why })),
    reviewDate,
  };
}

export const mentionsCulturalMoment = (f: SignalFacts): boolean => CULTURAL_TERMS.test(f.text);
