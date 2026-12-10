import { RELEVANCE_THRESHOLDS } from './config';
import type { DecisionData, Relevance, SignalFacts } from './types';

/** Brand relevance: is the competitor a named rival, and do Roast Republic stores and members sit where the offer was seen? */
export function assessRelevance(f: SignalFacts, data: DecisionData): Relevance {
  const profile = data.brand.profile.find(p => /core competitors/i.test(p.key))?.value ?? '';
  const nameKey = f.offer.brandName.toLowerCase();
  const coreCompetitor = profile.toLowerCase().includes(nameKey);
  const metros = f.metroIds.map(id => data.geo.metros.find(m => m.id === id)).filter((m): m is NonNullable<typeof m> => Boolean(m));
  const stores = metros.reduce((a, m) => a + m.stores, 0);
  const members = metros.reduce((a, m) => a + m.activeMembers, 0);
  const memberShare = members / data.brand.brand.activeMembersTotal;
  const storeShare = stores / data.brand.brand.storesTotal;
  const level = !coreCompetitor ? 'Low' : memberShare >= RELEVANCE_THRESHOLDS.high ? 'High' : memberShare >= RELEVANCE_THRESHOLDS.medium ? 'Medium' : 'Low';
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return {
    level, coreCompetitor, observedMetros: metros.map(m => ({ id: m.id, stores: m.stores, members: m.activeMembers })),
    stores, members, memberShare, storeShare,
    explanation: [
      coreCompetitor ? `${f.offer.brandName} is listed as a core competitor in the company profile.` : `${f.offer.brandName} is not listed as a core competitor in the company profile.`,
      `Seen in ${metros.length} metro${metros.length === 1 ? '' : 's'} where Roast Republic runs ${stores} of ${data.brand.brand.storesTotal} stores (${pct(storeShare)}) and has ${members.toLocaleString('en-IN')} active members (${pct(memberShare)}).`,
      `Relevance is ${level}. Demo thresholds (not from the workbook): High at ${pct(RELEVANCE_THRESHOLDS.high)} of members or more, Medium at ${pct(RELEVANCE_THRESHOLDS.medium)} or more.`,
    ],
  };
}
