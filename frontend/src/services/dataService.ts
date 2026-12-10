import type {
  ActionsFile, ApprovalsFile, BrandFile, BrandVoiceFile, BudgetsFile, CampaignCalendarFile, CampaignHistoryFile,
  CompetitorsFile, CreativeTemplatesFile, FeedbackFile, GuardrailsFile, LoyaltyFile, OffersFile, PostersFile,
  ReferencesFile, RegionsMetrosFile, SegmentsFile, SignalsFile, TriggersFile,
} from '../types';

/**
 * Data access contract. UI code depends on this interface only.
 * Today: MockDataService (src/mocks). Later: a remote implementation with the same shape.
 * No backend endpoints are assumed.
 */
export interface DataService {
  readonly kind: 'mock' | 'remote';
  getBrand(): Promise<BrandFile>;
  getBrandVoice(): Promise<BrandVoiceFile>;
  getRegionsMetros(): Promise<RegionsMetrosFile>;
  getSegments(): Promise<SegmentsFile>;
  getApprovals(): Promise<ApprovalsFile>;
  getLoyalty(): Promise<LoyaltyFile>;
  getGuardrails(): Promise<GuardrailsFile>;
  getBudgets(): Promise<BudgetsFile>;
  getCampaignCalendar(): Promise<CampaignCalendarFile>;
  getCampaignHistory(): Promise<CampaignHistoryFile>;
  getCreativeTemplates(): Promise<CreativeTemplatesFile>;
  getActions(): Promise<ActionsFile>;
  getTriggers(): Promise<TriggersFile>;
  getCompetitors(): Promise<CompetitorsFile>;
  getSignals(): Promise<SignalsFile>;
  getOffers(): Promise<OffersFile>;
  getPosters(): Promise<PostersFile>;
  getReferences(): Promise<ReferencesFile>;
  getFeedback(): Promise<FeedbackFile>;
}
