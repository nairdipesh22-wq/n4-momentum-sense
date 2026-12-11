import type { DataService } from './dataService';
import { mockDataService } from './mockDataService';
import { api, currentReplay } from './nxt24';
import type { BudgetsFile, CampaignCalendarFile, CompetitorsFile, Offer, Signal, SignalChannel } from '../types';

const channels: Record<string, SignalChannel> = { Emails: 'email', SMS: 'sms', WhatsApp: 'whatsapp' };
const names = (value: string) => value.split(',').map(name => name.trim()).filter(Boolean);

/** The workbook references fill presentation metadata; replay owns messages, grouping and dates. */
async function currentSignals() {
  const [run, reference, offers, competitors] = await Promise.all([
    currentReplay(), mockDataService.getSignals(), mockDataService.getOffers(), mockDataService.getCompetitors(),
  ]);
  const originals = new Map(reference.signals.map(signal => [signal.id, signal]));
  const offerReference = new Map(offers.offers.map(offer => [offer.id, offer]));
  const brands = new Map(competitors.brands.map(brand => [brand.name, brand.id]));
  const signals: Signal[] = [];
  const mappedOffers: Offer[] = [];
  for (const event of run.events) {
    const original = offerReference.get(event.offer_id);
    const brandId = original?.brandId || brands.get(event.brand) || event.brand;
    const evidence = event.evidence.flatMap((row): Signal[] => {
      const channel = channels[row.channel];
      if (!channel) return [];
      const prior = originals.get(row.id);
      return [{ id: row.id, channel, receivedAt: row.received_at, brandId, brandName: event.brand,
        offerId: event.offer_id, triggerMapping: row.trigger_mapping && {id: row.trigger_mapping.trigger_id, status: row.trigger_mapping.status}, posterId: row.poster_id, language: prior?.language ?? null,
        receivedInSeedMetros: prior?.receivedInSeedMetros ?? names(row.metros), provenance: row.provenance === 'REAL' ? 'REAL' : 'SYNTHETIC',
        dataClass: row.provenance === 'REAL' ? 'real' : 'synthetic',
        sender: prior?.sender ?? {}, content: {
          ...(prior?.content ?? {}), subject: row.title ?? prior?.content.subject,
          ...(channel === 'email' ? {bodyText: row.text} : {messageText: row.text}),
        },
        source: {id: row.id, workbook: row.workbook ?? prior?.source.workbook ?? 'Workbook replay',
          sheet: row.sheet ?? row.channel, row: row.row ?? prior?.source.row ?? 0},
      }];
    });
    signals.push(...evidence);
    const evidenceByChannel = {
      email: evidence.filter(row => row.channel === 'email').map(row => row.id),
      sms: evidence.filter(row => row.channel === 'sms').map(row => row.id),
      whatsapp: evidence.filter(row => row.channel === 'whatsapp').map(row => row.id),
    };
    const seen = evidence.map(row => row.receivedAt).sort();
    mappedOffers.push({
      id: event.offer_id, triggerId: event.decision.trigger_id, brandId, brandName: event.brand, summary: event.insight?.headline ?? original?.summary ?? null,
      isTeaser: original?.isTeaser ?? false,
      validity: {from: event.window[0] ?? null, to: event.window[1] ?? null, recurrence: original?.validity.recurrence ?? null,
        timeOfDayNote: original?.validity.timeOfDayNote ?? null, basis: 'backend_replay', yearInferred: false, note: 'Offer window from Nxt24 replay.'},
      curation: 'backend_replay', channels: [...new Set(evidence.map(row => row.channel))],
      messageCount: evidence.length, evidence: evidence.map(row => ({signalId: row.id, channel: row.channel,
        receivedAt: row.receivedAt, language: row.language, provenance: row.provenance})),
      evidenceByChannel, languages: [...new Set(evidence.flatMap(row => row.language ? [row.language] : []))],
      observedMetroIds: [...new Set(evidence.flatMap(row => row.receivedInSeedMetros))],
      observedRegionIds: original?.observedRegionIds ?? [], firstSeenAt: seen[0] || run.as_of,
      lastSeenAt: seen.at(-1) || run.as_of, posterId: event.poster_ids[0] ?? null,
      provenance: [...new Set(evidence.map(row => row.provenance))],
      dataClass: evidence.some(row => row.dataClass === 'real') ? 'mixed_contains_real' : 'synthetic',
      evidenceTier: {value: null, status: 'unavailable', assumption: 'See the backend recommendation and evidence checks.'},
    });
  }
  return { signals: {...reference, _meta: {...reference._meta, asOf: run.as_of}, signals},
    offers: {...offers, _meta: {...offers._meta, asOf: run.as_of}, offers: mappedOffers} };
}

/** Budget, campaign calendar and competitor brands are read from the workbook on every call. */
const workbookReference = () => api<{budgets: BudgetsFile; calendar: CampaignCalendarFile; competitors: CompetitorsFile}>('/api/workbook/reference');

export const remoteDataService: DataService = {
  ...mockDataService,
  kind: 'remote',
  getSignals: async () => (await currentSignals()).signals,
  getOffers: async () => (await currentSignals()).offers,
  getBudgets: async () => (await workbookReference()).budgets,
  getCampaignCalendar: async () => (await workbookReference()).calendar,
  getCompetitors: async () => ({...(await mockDataService.getCompetitors()), brands: (await workbookReference()).competitors.brands}),
};
