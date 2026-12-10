/** Interfaces for the normalized fixtures in src/mocks/. See docs/data-dictionary.md. */

export type DataClass = 'synthetic' | 'real' | 'real_reference' | 'demo_simulated' | 'mixed_contains_real';
export type Provenance = 'SYNTHETIC' | 'REAL';
export type SignalChannel = 'email' | 'sms' | 'whatsapp';

export interface SourceRef {
  workbook: string;
  sheet: string;
  row: number;
  id: string | null;
}

export interface FixtureMeta {
  schemaVersion: string;
  asOf: string;
  asOfNote: string;
  currency: 'INR';
  dataClass: DataClass;
  dataClassNote: string;
  generatedBy: string;
  sourceSheets?: string[];
}

export interface Fixture<T> {
  _meta: FixtureMeta;
  data: T;
}

/* ---------- Roast Republic ---------- */
export interface BrandInfo {
  id: string;
  name: string;
  legalName: string;
  fictional: boolean;
  loyaltyProgramId: string;
  loyaltyProgramName: string;
  storesTotal: number;
  activeMembersTotal: number;
}
export interface KeyValue { key: string; value: string | null; source: SourceRef }
export interface MenuItem {
  id: string; name: string; category: string | null; priceText: string | null;
  prices: { size: string; priceInr: number }[] | null; diet: string | null; seasonality: string | null;
  availability: string | null; rewardEligibleRewardId: string | null; marginTier: string | null; source: SourceRef;
}
export interface Partner { partner: string; role: string | null; relationship: string | null; notes: string | null; source: SourceRef }
export interface BrandFile {
  _meta: FixtureMeta;
  brand: BrandInfo;
  profile: KeyValue[];
  menu: MenuItem[];
  systems: { capability: string; system: string | null; notes: string | null; source: SourceRef }[];
  partners: Partner[];
  timeCriticalNotes: { note: string; items: { partner: string; text: string; source: SourceRef }[] };
}

export interface BrandVoiceEntry { id: string; type: string; text: string | null; note: string | null; guardrailRefs: string[]; source: SourceRef }
export interface BrandVoiceFile { _meta: FixtureMeta; entries: BrandVoiceEntry[] }

export interface Region {
  id: string; name: string; states: string | null; stores: number; activeMembers: number;
  shareOfMembersPct: number | null; membersPerStore: number | null; source: SourceRef;
}
export interface Metro { id: string; name: string; regionId: string; states: string | null; stores: number; activeMembers: number; isNamedMetro: boolean; source: SourceRef }
export interface RegionsMetrosFile { _meta: FixtureMeta; regions: Region[]; metros: Metro[] }

export interface Segment {
  id: string; name: string; definition: string | null; members: number;
  optInPct: { push: number | null; email: number | null; sms: number | null; whatsapp: number | null };
  avgWeeklyVisits: number | null; avgTicketInr: number | null; primaryDaypart: string | null;
  mobileOrderSharePct: number | null; source: SourceRef;
}
export interface SampleMember {
  id: string; regionId: string; metroId: string;
  optIn: { whatsapp: unknown; sms: unknown; push: unknown; email: null };
  pointBalance: number | null; lastVisit: string | null; visitsLast12m: number | null;
  pointsExpiring60d: number | null; segmentIds: string[]; source: SourceRef;
}
export interface SegmentsFile { _meta: FixtureMeta; segments: Segment[]; sampleMembers: SampleMember[] }

export interface ApprovalTeam { id: string; team: string; roleOrApprover: string | null; responsibility: string | null; size: string | null; source: SourceRef }
export interface ApprovalRule {
  id: string; kind: 'spend_tier' | 'special'; decision: string; approver: string | null; turnaround: string | null;
  minInr: number | null; maxInr: number | null; boundaryNote: string | null; source: SourceRef;
}
export interface ApprovalsFile { _meta: FixtureMeta; teams: ApprovalTeam[]; approvalMatrix: ApprovalRule[] }

/* ---------- Loyalty ---------- */
export interface Reward { id: string; uid: string; name: string; pointsCost: number | null; faceValueInr: number | null; estimatedCostToRoastRepublicInr: number | null; maxPerDay: string | number | null; notes: string | null; source: SourceRef }
export interface Mechanic {
  id: string; uid: string; name: string; description: string | null; parameters: Record<string, unknown> | null;
  linkedActionId: string | null; earnRuleIds: string[]; guardrailIds: string[]; source: SourceRef;
}
export interface ChannelInfo {
  id: string; channel: string; provider: string | null; optInRule: string | null; frequencyRule: string | null;
  allowedHoursIst: string | null; sendCostPer1000Inr: number | null; avgOpenOrViewRatePct: number | null;
  avgClickOrResponseRatePct: number | null; notes: string | null; source: SourceRef;
}
export interface LoyaltyFile {
  _meta: FixtureMeta;
  program: { id: string; name: string; currency: string; tiers: boolean };
  rates: { pointsPer100Inr: number; memberValuePerPointInr: number; costToRoastRepublicPerPointInr: number; blendedSendCostPer1000Inr: number };
  overview: KeyValue[];
  benefits: { id: string; name: string; type: string | null; limit: string | number | null; estimatedCostInr: number | null; source: SourceRef }[];
  earnRules: { id: string; uid: string; name: string; appliesTo: string | null; formula: string | null; value: string | number | null; cap: string | number | null; stackable: string | null; notes: string | null; source: SourceRef }[];
  rewards: Reward[];
  expiryRules: { id: string; uid: string; rule: string; detail: string | null; source: SourceRef }[];
  economics: { id: string; metric: string; valueText: string | null; note: string | null; source: SourceRef }[];
  mechanics: Mechanic[];
  channels: ChannelInfo[];
  journeys: { id: string; name: string; trigger: string | null; sequence: string | null; incentive: string | null; successMeasure: string | null; owner: string | null; source: SourceRef }[];
  terms: { id: string; uid: string; summary: string; source: SourceRef }[];
  alwaysOn: { id: string; name: string; audience: string | null; mechanic: string | null; channels: string | null; timing: string | null; scale: string | null; annualCostEstimateText: string | null; source: SourceRef }[];
}

/* ---------- Rules ---------- */
export interface Guardrail { id: string; uid: string; category: string; rule: string; strength: 'Hard' | 'Soft'; isHard: boolean; source: SourceRef }
export interface GuardrailsFile { _meta: FixtureMeta; guardrails: Guardrail[]; evidenceTiers: { status: 'unavailable'; note: string; definitions: null } }

export interface BudgetMonth {
  id: string; month: string; periodStart: string; periodEnd: string; pool: string; budgetInr: number;
  committedInr: number; remainingInr: number; remainingMatchesBudgetMinusCommitted: boolean; note: string | null; source: SourceRef;
}
export interface BudgetsFile { _meta: FixtureMeta; reactivePool: BudgetMonth[] }

export interface CalendarEntry {
  id: string; name: string; startDate: string | null; endDate: string | null; startText: string | null; endText: string | null;
  status: string; mechanicOrType: string | null; audienceText: string | null; segmentIds: string[]; channelsText: string | null;
  notes: string | null; guardrailRefs: string[]; confidential: boolean; isConstraint: boolean; source: SourceRef;
}
export interface CampaignCalendarFile { _meta: FixtureMeta; entries: CalendarEntry[] }

export interface CampaignRecord {
  id: string; kind: 'reactive_play' | 'baseline_promotion'; type: string; name: string; startDate: string | null; endDate: string | null;
  actionId: string | null; segmentId: string | null; regionScope: string | null; audienceSize: number | null; holdoutPct: number | null;
  channels: string[]; costInr: number | null; primaryKpi: string | null; liftVsHoldoutPct: number | null;
  incrementalRevenueInr: number | null; revenuePerCostRupee: number | null; signalToLaunchHours: number | null; source: SourceRef;
}
export interface CampaignHistoryFile { _meta: FixtureMeta; records: CampaignRecord[] }

export interface CreativeTemplate {
  id: string; refType: 'action' | 'mechanic'; refId: string; name: string; whatsappText: string | null; smsText: string | null;
  pushBody: string | null; inAppCard: string | null; hasHardCodedDates: boolean; source: SourceRef;
}
export interface CreativeTemplatesFile { _meta: FixtureMeta; templates: CreativeTemplate[] }

/* ---------- Actions and triggers ---------- */
export interface ActionCostInputs {
  fixedInr: number | null; sendCostPer1000Inr: number | null; rewardCostPerParticipantInr: number | null;
  participationLowPct: number | null; participationHighPct: number | null; mediaBudgetLowInr: number | null; mediaBudgetHighInr: number | null;
}
export interface Action {
  id: string; uid: string; name: string; category: string | null; description: string | null; whenToUse: string | null;
  triggerIds: { primary: string[]; alternatives: string[] }; triggersRaw: string | null;
  eligibleSegmentIds: string[]; eligibleSegmentsText: string | null; channels: string[];
  minLeadTimeHours: number | null; typicalDurationDays: number | null; costModelText: string | null;
  cost: ActionCostInputs; legalReviewRequired: boolean; restrictionsText: string | null;
  guardrailRefs: string[]; earnRuleRefs: string[]; primaryKpi: string | null;
  history: { pastPlaysN: number | null; liftP25Pct: number | null; liftMedianPct: number | null; liftP75Pct: number | null };
  example: string | null; mainRisk: string | null; source: SourceRef;
}
export interface ActionsFile {
  _meta: FixtureMeta;
  costModel: { formulaText: string; formula: string; participation: string; mediaApplicableActions: string[]; blendedSendCostPer1000Inr: number; accuracyNote: string; source: SourceRef };
  actions: Action[];
}

export interface Trigger {
  id: string; uid: string; name: string; signalFamily: string; channelsThatCanRaiseIt: string[]; conditionText: string | null;
  condition: Record<string, unknown> | null; conditionRaw: string | null; minEvidenceText: string | null;
  defaultActionId: string; alternativeActionId: string | null; defaultAudienceText: string | null;
  defaultAudienceSegmentIds: string[]; cooldownDays: number | null; checksBeforeRecommending: string | null;
  blockedByGuardrailIds: string[]; notes: string | null; source: SourceRef;
}
export interface TriggersFile { _meta: FixtureMeta; triggers: Trigger[]; evaluability: { note: string; noDataTriggerIds: string[]; basis: string } }

/* ---------- Competitors ---------- */
export interface CompetitorBrand {
  id: string; idDerived: boolean; name: string; nameInSource: string; isOptional: boolean; hasSignals: boolean;
  legalEntityOrOperator: string | null; positioning: string | null; footprintReported: string | null;
  loyaltyProgramText: string | null; website: string | null; mobileApp: string | null;
  loyaltyProgram: { name: string | null; status: 'unconfirmed' | 'reported' | 'listed'; rawText: string | null; source: SourceRef } | null;
  unverifiedFlag: boolean; source: SourceRef;
}
export interface SeedAccount { id: string; metroId: string; regionId: string; brandsAvailable: string[]; brandIdsAvailable: string[]; source: SourceRef }
export interface CompetitorsFile { _meta: FixtureMeta; brands: CompetitorBrand[]; seedAccounts: SeedAccount[] }

export interface Signal {
  triggerMapping?: { id: string | null; status: string };
  id: string; channel: SignalChannel; receivedAt: string; brandId: string; brandName: string; offerId: string;
  posterId: string | null; language: string | null; receivedInSeedMetros: string[]; provenance: Provenance;
  dataClass: 'synthetic' | 'real';
  sender: Record<string, string | null>;
  content: { subject?: string | null; preheader?: string | null; bodyText?: string | null; callToAction?: string | null; messageText?: string | null; characters?: number | null; buttons?: string[]; buttonsRaw?: string | null };
  source: SourceRef;
}
export interface SignalsFile { _meta: FixtureMeta; signals: Signal[]; unavailableSources: { sheet: string; records: number; status: 'no_data_supplied' }[] }

export interface Offer {
  triggerId?: string;
  id: string; brandId: string; brandName: string; summary: string | null; isTeaser: boolean;
  validity: { from: string | null; to: string | null; recurrence: string | null; timeOfDayNote: string | null; basis: string; yearInferred: boolean; note: string };
  curation: string; channels: SignalChannel[]; messageCount: number;
  evidence: { signalId: string; channel: SignalChannel; receivedAt: string; language: string | null; provenance: Provenance }[];
  evidenceByChannel: Record<SignalChannel, string[]>; languages: string[]; observedMetroIds: string[]; observedRegionIds: string[];
  firstSeenAt: string; lastSeenAt: string; posterId: string | null; provenance: Provenance[];
  dataClass: 'synthetic' | 'mixed_contains_real';
  evidenceTier: { value: null; status: 'unavailable'; assumption: string };
}
export interface OffersFile { _meta: FixtureMeta; offers: Offer[] }

export interface Poster {
  id: string; offerId: string; brandId: string; brandName: string; fileName: string; sourcePath: string;
  widthPx: number; heightPx: number; orientation: 'landscape' | 'portrait'; headline: string; keyTerms: string;
  hasHindiLine: boolean; altText: string; syntheticOverlay: string; provenance: 'SYNTHETIC'; linkedSignalIds: string[];
  metadataBasis: string; finePrintLegible: boolean;
}
export interface PostersFile { _meta: FixtureMeta; posters: Poster[] }

export interface Reference {
  id: string; brandName: string; brandId: string | null; statement: string; dateOrBasis: string | null;
  sourceUrl: string | null; howItIsUsed: string | null; dataClass: 'real_reference'; undated: boolean; source: SourceRef;
}
export interface ReferencesFile { _meta: FixtureMeta; references: Reference[] }

export interface DemoFeedback { id: string; simulated: true; kind: string; refType: 'offer' | 'action'; refId: string; note: string; metrics: null }
export interface FeedbackFile { _meta: FixtureMeta; label: string; records: DemoFeedback[]; outcomes: never[]; outcomesNote: string }
