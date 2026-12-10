import type { CompetitorsFile, Offer, OffersFile, Poster, PostersFile, RegionsMetrosFile, Signal, SignalChannel, SignalsFile } from '../../types';
import { AS_OF_ISO, formatDateTimeIst } from '../../utils';
import { categoryOf } from '../overview/classify';


export type SignalStatusKey = 'live' | 'upcoming' | 'teaser' | 'ended' | 'recurring' | 'open' | 'unknown';
export interface SignalStatus { key: SignalStatusKey; label: string; tone: 'ok' | 'info' | 'accent' | 'neutral' | 'warn'; detail: string }

/** Lifecycle of the competitor offer relative to the dataset snapshot (day granularity, IST). */
export function signalStatus(o: Offer, asOf = AS_OF_ISO): SignalStatus {
  const today = asOf.slice(0,10);
  const daysFromAsOf = (day: string) => (Date.parse(day.slice(0,10)) - Date.parse(today)) / 86_400_000;
  const { from, to, recurrence } = o.validity;
  if (recurrence) return { key: 'recurring', label: 'Recurring', tone: 'accent', detail: recurrence };
  if (o.isTeaser && (!from || from > today)) return { key: 'teaser', label: 'Teaser', tone: 'accent', detail: 'Announced early; final terms come later' };
  if (from && to) {
    if (today < from) return { key: 'upcoming', label: 'Upcoming', tone: 'info', detail: `Starts in ${daysFromAsOf(from)} days` };
    if (today > to) return { key: 'ended', label: 'Ended', tone: 'neutral', detail: `Ended ${-daysFromAsOf(to)} days before snapshot` };
    return { key: 'live', label: 'Active at snapshot', tone: 'ok', detail: daysFromAsOf(to) === 0 ? 'Ends today' : `Ends in ${daysFromAsOf(to)} days` };
  }
  if (from) return from > today
    ? { key: 'upcoming', label: 'Upcoming', tone: 'info', detail: `Starts in ${daysFromAsOf(from)} days; end not stated` }
    : { key: 'open', label: 'Open-ended', tone: 'info', detail: 'Started; end date not stated' };
  if (to) return to < today
    ? { key: 'ended', label: 'Ended', tone: 'neutral', detail: 'Start date not stated' }
    : { key: 'open', label: 'Open window', tone: 'info', detail: `Ends in ${daysFromAsOf(to)} days; start not stated` };
  return { key: 'unknown', label: 'Dates not stated', tone: 'neutral', detail: 'Messages give no validity dates' };
}

export type EvidenceLevel = 'corroborated' | 'repeated' | 'single';
export interface EvidenceStatus { level: EvidenceLevel; label: string; tone: 'ok' | 'info' | 'warn'; detail: string }

/**
 * Evidence status from what the data supports. Evidence tiers are not defined in the source,
 * so none is assigned. Corroboration = same offer seen on 2+ channels (guardrail R09 treats these as one signal).
 */
export function evidenceStatus(o: Offer): EvidenceStatus {
  const ch = o.channels.length;
  if (ch >= 2) return { level: 'corroborated', label: `Corroborated · ${ch} channels`, tone: 'ok', detail: `${o.messageCount} messages across ${ch} channels` };
  if (o.messageCount >= 2) return { level: 'repeated', label: 'Repeated on one channel', tone: 'info', detail: `${o.messageCount} messages, all ${o.channels[0]}` };
  return { level: 'single', label: 'Single message', tone: 'warn', detail: 'One message only; not corroborated' };
}

export interface Coverage {
  observedMetros: { id: string; regionId: string; regionName: string }[];
  availableNotObserved: string[];
  regionNames: string[];
}
export interface Check { id: string; label: string; passed: boolean; detail: string }

export interface SignalView {
  offer: Offer;
  evidence: Signal[]; // every original message, never dropped
  poster: Poster | null;
  category: { id: string; label: string; family: string };
  status: SignalStatus;
  evidenceStatus: EvidenceStatus;
  coverage: Coverage;
  checks: Check[];
  description: string | null;
  isSynthetic: boolean;
  hasReal: boolean;
  searchText: string;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);

function describe(evidence: Signal[]): string | null {
  const email = evidence.find(e => e.channel === 'email' && e.content.preheader);
  const text = email?.content.preheader ?? evidence.find(e => e.content.messageText)?.content.messageText ?? evidence[0]?.content.subject ?? null;
  return text ? clip(text, 160) : null;
}

export function buildSignalViews(
  offers: OffersFile, signals: SignalsFile, posters: PostersFile, competitors: CompetitorsFile, geo: RegionsMetrosFile,
): SignalView[] {
  const regionName = new Map(geo.regions.map(r => [r.id, r.name]));
  const posterById = new Map(posters.posters.map(p => [p.id, p]));
  const byId = new Map(signals.signals.map(s => [s.id, s]));
  const seedByMetro = new Map(competitors.seedAccounts.map(s => [s.metroId, s]));

  return offers.offers.map(offer => {
    const evidence = offer.evidence.map(e => byId.get(e.signalId)).filter((s): s is Signal => Boolean(s));
    const poster = offer.posterId ? posterById.get(offer.posterId) ?? null : null;
    const observed = offer.observedMetroIds.map(id => {
      const regionId = seedByMetro.get(id)?.regionId ?? '';
      return { id, regionId, regionName: regionName.get(regionId) ?? regionId };
    });
    const available = competitors.seedAccounts.filter(s => s.brandIdsAvailable.includes(offer.brandId)).map(s => s.metroId);
    const coverage: Coverage = {
      observedMetros: observed,
      availableNotObserved: available.filter(m => !offer.observedMetroIds.includes(m)),
      regionNames: [...new Set(observed.map(o => o.regionName))],
    };
    const posterRefs = evidence.map(e => e.posterId);
    const checks: Check[] = [
      { id: 'all-evidence', label: 'Every grouped message is attached', passed: evidence.length === offer.messageCount, detail: `${evidence.length} of ${offer.messageCount} records resolved` },
      { id: 'before-snapshot', label: 'All messages received before the snapshot', passed: evidence.every(e => new Date(e.receivedAt) <= new Date(signals._meta.asOf)), detail: 'Compared with ' + formatDateTimeIst(signals._meta.asOf) },
      { id: 'brand-in-metros', label: 'Competitor has a seed presence in every observed metro', passed: evidence.every(e => e.receivedInSeedMetros.every(m => seedByMetro.get(m)?.brandIdsAvailable.includes(offer.brandId))), detail: 'Checked against seed account brand availability' },
      { id: 'poster-consistent', label: 'Poster reference is consistent across messages', passed: new Set(posterRefs).size <= 1, detail: poster ? `All messages reference ${poster.id}` : 'No message references a poster' },
    ];
    const category = categoryOf(offer);
    const searchText = [
      offer.id, offer.brandName, offer.summary, category.label, offer.validity.recurrence,
      ...evidence.flatMap(e => [e.id, e.content.subject, e.content.preheader, e.content.bodyText, e.content.messageText, e.content.buttonsRaw]),
      ...offer.observedMetroIds,
    ].filter(Boolean).join(' ').toLowerCase();
    return {
      offer, evidence, poster, category, status: signalStatus(offer, signals._meta.asOf), evidenceStatus: evidenceStatus(offer), coverage, checks,
      description: describe(evidence), isSynthetic: offer.provenance.includes('SYNTHETIC'), hasReal: offer.provenance.includes('REAL'), searchText,
    };
  });
}

export const channelsOf = (v: SignalView): SignalChannel[] => v.offer.channels;
