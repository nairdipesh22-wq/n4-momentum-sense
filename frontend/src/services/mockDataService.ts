import type { DataService } from './dataService';

/** Loads fixtures lazily (one chunk per file) and caches the promise. */
const load = <T>(importer: () => Promise<{ default: unknown }>): (() => Promise<T>) => {
  let cached: Promise<T> | null = null;
  return () => (cached ??= importer().then(m => m.default as T));
};

export const mockDataService: DataService = {
  kind: 'mock',
  getBrand: load(() => import('../mocks/brand.json')),
  getBrandVoice: load(() => import('../mocks/brandVoice.json')),
  getRegionsMetros: load(() => import('../mocks/regionsMetros.json')),
  getSegments: load(() => import('../mocks/segments.json')),
  getApprovals: load(() => import('../mocks/approvals.json')),
  getLoyalty: load(() => import('../mocks/loyalty.json')),
  getGuardrails: load(() => import('../mocks/guardrails.json')),
  getBudgets: load(() => import('../mocks/budgets.json')),
  getCampaignCalendar: load(() => import('../mocks/campaignCalendar.json')),
  getCampaignHistory: load(() => import('../mocks/campaignHistory.json')),
  getCreativeTemplates: load(() => import('../mocks/creativeTemplates.json')),
  getActions: load(() => import('../mocks/actions.json')),
  getTriggers: load(() => import('../mocks/triggers.json')),
  getCompetitors: load(() => import('../mocks/competitors.json')),
  getSignals: load(() => import('../mocks/signals.json')),
  getOffers: load(() => import('../mocks/offers.json')),
  getPosters: load(() => import('../mocks/posters.json')),
  getReferences: load(() => import('../mocks/references.json')),
  getFeedback: load(() => import('../mocks/feedback.json')),
};
