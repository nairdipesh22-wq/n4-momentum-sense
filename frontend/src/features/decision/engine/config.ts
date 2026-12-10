/**
 * Constants used by the deterministic demo decision engine.
 * Values quoted from the workbooks cite the rule or sheet. Values marked DEMO are NOT in the data.
 */
export const ENGINE_VERSION = 'demo-rules-1.0';

/** R05: no promotional SMS, WhatsApp or push outside 9am to 9pm IST. */
export const SEND_WINDOW = { startHour: 9, endHour: 21 } as const;
/** R07: every targeted owned-channel play keeps a random holdout of at least 10%. */
export const HOLDOUT_PCT = 10;
/** R06: Dec 25 all day; Jan 1 and Jan 26 before 10am IST. */
export const FREEZE_ALL_DAY = ['2026-12-25'] as const;
export const FREEZE_BEFORE_10AM = ['2027-01-01', '2027-01-26'] as const;
/** R30: capacity limits apply Dec 19 to Dec 24 and Dec 31. */
export const CAPACITY_RANGES: readonly [string, string][] = [['2026-12-19', '2026-12-24'], ['2026-12-31', '2026-12-31']];
export const CAPACITY_VISIT_CAP_PCT = 8;
/** R15: days of remembrance carry no promotions. Jan 30 is named in R15 and the calendar (CC-2701-07). */
export const REMEMBRANCE_DATES = ['2027-01-30'] as const;
/** R16: cultural and religious moments need 5 working days of Brand and Inclusion review. */
export const CULTURAL_REVIEW_WORKING_DAYS = 5;
export const CULTURAL_TERMS = /\b(lohri|makar sankranti|sankranti|pongal|diwali|eid|holi|christmas)\b/i;
/** Terms used to describe a festival or occasion in a competitor message (informational). */
export const FESTIVAL_TERMS = /\b(christmas|new year|nye|republic day|valentine|lohri|sankranti|pongal|diwali|eid|holi|festive|festival)\b/gi;
/** R20, R21, R22, R27 constants. */
export const POINTS_MATCH_CAP = 25_000;
export const DISCOUNT_CAP_PCT = 25;
export const ADDON_VALUE_CAP_INR = 60;
export const POINT_COST_INR = 0.2;
export const PARTNER_LEAD_DAYS = 21;
/** R11: fewer than 5 past plays caps confidence at Medium; none caps at Low. */
export const SMALL_SAMPLE_PLAYS = 5;

/** Channels that count as owned promotional messaging for R04/R05/R26/R31. */
export const PROMO_MESSAGE_CHANNELS = ['whatsapp', 'sms', 'push', 'email'] as const;
/** Opt-in columns exist only for these channels in the Segments sheet. */
export const CONSENT_CHANNELS = ['whatsapp', 'sms', 'push', 'email'] as const;

/**
 * Evidence tiers are NOT defined in the workbooks. Assumption (to be confirmed): a competitor's own-channel
 * message is Tier 1. Trigger T28 states "Tier 1 (competitor message or page)", which supports it for T28 only.
 */
export const EVIDENCE_ASSUMPTION = { ownChannelTier: 1, source: 'Assumption; T28 min_evidence names a competitor message as Tier 1' } as const;

/** DEMO thresholds (not in the workbooks): share of Roast Republic active members living in metros where the offer was seen. */
export const RELEVANCE_THRESHOLDS = { high: 0.35, medium: 0.1 } as const;
/** DEMO: open manual-review checks at or above this count cap confidence at Medium. */
export const MANUAL_REVIEW_CONFIDENCE_CAP = 4;

/** Regional triggers: audience scaled to observed metros. Detected from the trigger default_audience text. */
export const REGIONAL_AUDIENCE_PATTERN = /region|metro|state|trade area|affected|in the region/i;
