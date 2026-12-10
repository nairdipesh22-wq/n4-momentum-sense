# Momentum Sense: Reference Data Inventory

Step 1 deliverable (data discovery). Nothing in `reference-data/` was modified. No React code and no JSON fixtures exist yet.

## 0. Read this first

**The data is synthetic.** The company workbook README states: *"All data is synthetic. Treat 'now' as Thursday, December 10, 2026, 07:00 IST."* Roast Republic is labelled fictional (`1.1 Company_Profile`).

- **As-of time:** `2026-12-10T07:00:00+05:30`. The app must use this fixed instant as "now", never the system clock.
- **Competitor brands are real names, with mostly synthetic content.** The signals workbook is named `..._Real_Brands.xlsx` and uses real brand names (Starbucks India, Cafe Coffee Day, Third Wave Coffee, Chaayos, Chai Sutta Bar, Zepto Cafe). However, 65 of 66 messages carry `provenance = SYNTHETIC`, sender domains end in `.example`, and every poster image is watermarked "SYNTHETIC SAMPLE: staged image, not a real photo or ad". Only `EML-007` (offer `SB07`) is flagged `REAL`.
- **`Real_References` is the only real-world layer.** It lists 13 publicly reported facts with source URLs. Several are undated or marked "confirm". It is context, not signal evidence.
- **Preserve the distinction in the UI.** Show a persistent "Synthetic data" indicator and a per-record provenance chip (`SYNTHETIC` / `REAL` / `REFERENCE`).

Files read (all content, all sheets, all 14 images):

| File | Sheets | Notes |
|---|---|---|
| `01 Company brief/NXT24_N5_India_Part1_Company_Loyalty_Campaigns_Actions.xlsx` | 30 | Company, loyalty, campaigns, actions |
| `02 .../NXT24_N5_India_Part2_Competitor_Info.xlsx` | 2 | Competitor profiles |
| `02 .../NXT24_N5_India_Part2_Competitor_Signals_Real_Brands.xlsx` | 9 (4 empty) | Competitor emails, SMS, WhatsApp, reference facts |
| `02 .../Posters/PST-01_photo.jpg` to `PST-14_photo.jpg` | 14 images | Staged scenes containing a poster |
| `01 Company brief/~$NXT24_N5_...xlsx` | n/a | Excel owner-lock file (165 bytes), not data. See §9. |

No sheet is hidden. No formulas, cell comments or merged cells exist. The only defined names are auto-filters. Numeric cells are true numbers (display formatting such as `1,200,000` is cosmetic).

---

## 1. Workbook A: Company, loyalty, campaigns, actions (30 sheets)

"Records" means populated data rows, excluding the header row.

### 1.1 Company information

| Sheet | Records | Columns | Purpose, identifiers, relationships, gaps |
|---|---|---|---|
| `README` | 15 lines | single column | Dataset framing. Defines **as-of time**, synthetic status, rupee conventions, **cost formula**, blended send cost, key dates. Says 55 reactive plays and 14 baseline promotions (verified: 55 + 14). |
| `1.1 Company_Profile` | 28 | `item`, `detail` | Key-value company facts: Roast Republic Foods Pvt Ltd (fictional), 480 company-operated stores, 22 cities, Rs 1,360 cr FY25-26 net sales, 1.2 M active members (66% of transactions), core competitors, mission, **four brand pillars**, festive traffic index, reactive budget Rs 1 cr/month. All values are free text. |
| `1.2 Regions_Stores` | 4 | `region_code`, `region`, `states`, `stores`, `active_members`, `share_of_members_pct`, `members_per_store` | Regions **N, S, E, W**. Stores sum to 480, members to 1,200,000 (verified). Key `region_code`. |
| `1.3 Metros` | 12 | `metro`, `region_code`, `states`, `stores`, `active_members` | 8 named metros plus 4 "Rest of ..." buckets. Stores sum to 480, members to 1,200,000 (verified). FK `region_code` to 1.2. **Join key to competitor `Seed_Accounts.metro`** (8 named metros match exactly). |
| `1.4 Menu_Pricing` | 31 | `item`, `category`, `size_and_price_inr`, `diet`, `seasonality`, `availability`, `reward_eligible_id`, `margin_tier` | Menu with dates for seasonal items (Gingerbread Latte to Jan 5, Kesar Pistachio to Feb 28, Jaggery Cappuccino to Feb 15, Plum Cake to Jan 3). `reward_eligible_id` references `2.4 Burn_Catalog.reward_id` (R01 to R07). Protein Cold Foam is pilot-only (60 stores). Prices are **text** (`"R Rs 210 / T Rs 250 / G Rs 290"`). `E-gift voucher` has no reward id (1 empty). |
| `1.5 Brand_Voice` | 19 | `type`, `guidance_or_example`, `note` | Pillars (4), tone, punctuation limits (max 1 "!" and 1 emoji per WhatsApp), words used/avoided, languages, **channel style limits** (WhatsApp <300 chars; SMS <160 English / 70 Unicode; email subject <45, preheader <90; social max 3 hashtags), 3 on-brand and 3 off-brand examples. Notes cite guardrails (R12, R14, R17, R34). 9 empty `note` cells (expected). |
| `1.6 Segments` | 16 | `segment_id`, `name`, `definition`, `members`, `push_optin_pct`, `email_optin_pct`, `sms_optin_pct`, `whatsapp_optin_pct`, `avg_weekly_visits`, `avg_ticket_inr`, `primary_daypart`, `mobile_order_share_pct` | **S01 to S16.** Audience sizes and per-channel consent rates. S02+S03+S04 = S01 = 1,200,000 (a partition). S05 and S06 (lapsing/lapsed) total 237,000. **Segments overlap** (S07 to S16 are cross-cuts). Referenced by Action_Library, Triggers, Campaign_History, Sample_Members. |
| `1.7 Org_Approvals` | 13 teams + 8 matrix rows | `team`, `role_or_approver`, `responsibility`, `size` | **Two tables in one sheet.** Rows 2-14: teams (13). Row 15 is a title ("Approval matrix"), row 16 is a sub-header (`decision`, `approver`, `turnaround`), rows 17-24 are the matrix. Approval tiers: under Rs 5 L Loyalty Marketing Manager (4 business hours for P1); Rs 5-25 L Director of Marketing (1 business day); over Rs 25 L VP Marketing + Finance (2 business days). Special approvers: Legal 72 h for points match, Brand and Inclusion 5 working days for festivals, Finance for price comms, Operations for service notices, Compliance + Campaign Ops for DLT/WhatsApp templates, CX up to 300 points goodwill. 10 empty `size` cells and the title row's empties are structural. |
| `1.8 Systems` | 13 | `capability`, `system`, `notes` | StoreLine POS, RepublicCore (loyalty engine), MemberHub (CDP), ChatBridge (WhatsApp), TextRoute (SMS, sender IDs **RSTREP, RSTRPC**), MailPilot, NotifyHub, Listenwell, Insightboard, ZoomEats, PayBridge. Descriptive only. 8 competitor seed phones/mailboxes in 8 metros. |

### 1.2 Loyalty setup (Republic Club, no tiers)

| Sheet | Records | Columns | Purpose, identifiers, relationships, gaps |
|---|---|---|---|
| `2.1 Loyalty_Overview` | 25 | `item`, `detail` | Program id `PRG-REPUBLIC`, currency RPT. **8 points per Rs 100, no tiers.** 1 point = Rs 0.50 member value, ~Rs 0.20 cost to Roast Republic. Expiry 12 months, balance cap 17,500, average balance ~600. Opt-in rates WhatsApp 58 / SMS 64 / push 48 / email 41. NPS 49 and complaint themes. Redemption mix. |
| `2.2 Member_Benefits` | 8 | `benefit_id`, `benefit`, `type`, `limit`, `estimated_cost_inr` | **B01 to B08.** Always-on member benefits. |
| `2.4 Burn_Catalog` | 16 | `reward_id`, `reward_name`, `points_cost`, `face_value_inr`, `estimated_cost_to_roast_republic_inr`, `max_per_day`, `notes` | **R01 to R16** (rewards). Tab order places 2.4 *before* 2.3. R14 is not a points redemption (cost 0). R08 is a donation. 6 empty `notes` (expected). |
| `2.3 Earn_Rules` | 18 | `rule_id`, `name`, `applies_to`, `formula`, `value`, `cap`, `stackable`, `notes` | **E01 to E18.** E14 (campaign multiplier: 1.5x to 3x, window max 7 days, max 3x total, highest applies) and E15 (campaign bonus 100-600, 3,000/month cap, expires within 14 days) govern reactive plays. E05 birthday 2X does not stack with E14. |
| `2.5 Expiry_Rules` | 11 | `rule_id`, `rule`, `detail` | **X01 to X11.** Expiry nightly 02:00 IST, warnings at 60/30/7 days (service messages), balance cap, redemption controls, 30-day change notice. |
| `2.6 Economics` | 15 | `metric`, `value`, `note` | Liability about Rs 14.4 cr, redemption cost about Rs 11.4 cr, baseline promos about Rs 3.4 cr/year, **incremental margin 30%** (for ROI), breakage about 20%. Values are text. |
| `2.7 Promo_Mechanics` | 11 | `mechanic_id`, `name`, `description`, `parameters_json`, `linked_action_id`, `rule_refs` | **M01 to M11.** `parameters_json` is a JSON string (e.g. multiplier options, window hours, caps). `linked_action_id` references Action_Library. `rule_refs` mixes **E-ids and R-ids that refer to guardrails**. See ID collision in §6. |
| `2.8 Channels_Comms` | 8 | `channel`, `provider`, `opt_in_rule`, `frequency_rule`, `allowed_hours_ist`, `send_cost_per_1000_inr`, `avg_open_or_view_rate_pct`, `avg_click_or_response_rate_pct`, `notes` | WhatsApp 800, SMS 200, push 15, email 60, in-app 15 per 1,000 sends (blended 350). Promotional window 9am to 9pm for WhatsApp/SMS/push. In-app is not counted in the weekly cap. 3 rows have empty open/click rates (paid social, organic, in-store: not applicable). |
| `2.9 Lifecycle_Journeys` | 10 | `journey_id`, `name`, `trigger`, `sequence`, `incentive`, `success_measure`, `owner` | **J01 to J10.** Always-on journeys. J02/J06 relate to S16; J03/J04 to S05/S06; J08 expiry warnings are service messages. |
| `2.10 Partners` | 11 | `partner`, `role`, `relationship`, `notes` | **Time-critical live notes:** ZoomEats zero-fee weekend Dec 11-13, **opt-in closes Dec 10 at noon IST**; oat milk constraint in the South through Dec 22; Western bakery delay until Dec 14; StreamBox proposals due Dec 18 (3-week lead). No partner id column. |
| `2.11 Data_Model` | 11 | `entity`, `fields` | **Target schema** (Member, Account, LedgerEvent, Reward, Campaign, Offer, Segment, ConsentRecord, Template, Signal, Store). Most entities have no data in the workbooks (see §6). |
| `2.12 Sample_Members` | 10 | `member_id`, `region_code`, `metro`, `whatsapp_opt_in`, `sms_opt_in`, `push_opt_in`, `point_balance`, `last_visit`, `visits_last_12m`, `points_expiring_60d`, `segments` | **M000101 to M000110.** `segments` is a pipe-delimited string (`S01|S02|S07|S09`). Dates are text (`YYYY-MM-DD`). No email consent column (the data model has one). |
| `2.13 Terms` | 13 | `term_id`, `summary` | **T01 to T13** program terms. (Prefix `T` also used by triggers; see §6.) |
| `2.14 Guardrails` | 34 | `rule_id`, `category`, `rule`, `strength` | **R01 to R34.** 30 Hard, 4 Soft (R09, R11, R29, R30). Governance, frequency, calendar, measurement (10% holdout), evidence (tiering), timing, confidence, brand safety, pricing, offers, costing, legal, consent, partners, capacity, TRAI/DLT, ASCI, FSSAI, national symbols. **Core of the DECIDE logic.** |
| `2.15 Budget` | 3 | `month`, `pool`, `budget_inr`, `committed_inr`, `remaining_inr`, `note` | Dec 2026 remaining Rs 70 L (30 L committed), Jan 2027 Rs 85 L (15 L committed), Feb 2027 Rs 1 cr. `remaining_inr` is derived (checked). |

### 1.3 Promotions and campaigns

| Sheet | Records | Columns | Purpose, identifiers, relationships, gaps |
|---|---|---|---|
| `3.1 Always_On` | 9 | `program_id`, `name`, `audience`, `mechanic`, `channels`, `timing`, `scale`, `annual_cost_estimate` | **AO01 to AO09.** Always-on programs. Costs are text ("About Rs 1.1 crore per year"). AO06 points to Member_Benefits. |
| `3.2 Campaign_Calendar` | 18 | `campaign_id`, `name`, `start`, `end`, `status`, `mechanic_or_type`, `audience`, `channels`, `notes` | **CC-YYMM-NN** (Oct 2026 to Mar 2027). Statuses: Completed, Running, Decision pending, Scheduled, Constraint, Operational, Confidential, Planned, In planning. Includes **constraints as calendar rows** (capacity guard, Christmas freeze, Martyrs' Day) and the **confidential Jan 11 price revision**. Dates are **text** in `Mon D, YYYY` format. Sequence gap: `CC-2612-06` does not exist. Notes cite guardrails (R06, R16, R17, R30, R34). |
| `3.3 Campaign_History` | 69 | `campaign_id`, `type`, `name`, `start_date`, `end_date`, `action_id`, `segment_id`, `region_scope`, `audience_size`, `holdout_pct`, `channels`, `cost_inr`, `primary_kpi`, `lift_vs_holdout_pct`, `incremental_revenue_inr`, `revenue_per_cost_rupee`, `signal_to_launch_hours` | **55 reactive plays `PP-001..055`** (action, cost, revenue, ROI, signal-to-launch hours) and **14 baseline promotions `BP-YYYY-MM-XXX`** (no action, cost or revenue). Plays per action: A01 6, A02 3, A03 4, A04 5, A05 2, A06 5, A07 6, A08 4, A09 5, A10 2, A11 3, A12 3, A13 3, A14 2, A15 2 (matches `past_plays_n` in Action_Library for every action). `revenue_per_cost_rupee` = incremental revenue / cost (verified for all rows). Dates are ISO text. |
| `3.4 Creative_Templates` | 12 | `mechanic_or_action`, `name`, `whatsapp_text_under_300`, `sms_text_under_160`, `push_body`, `in_app_card` | Keyed by **mechanic id (M01-M05, M07-M11) or action id (A12, A13)**. English/Hinglish copy with hard-coded dates in some rows (M08 "23 Dec", M11 "11 se 13 Dec", A13 "11 Dec"). No M06 template. A12 has no SMS text (1 empty). SMS prefix is `ROASTR:`, which differs from the sender IDs in 1.8 (see §6). |

### 1.4 Action library

| Sheet | Records | Columns | Purpose, identifiers, relationships, gaps |
|---|---|---|---|
| `4.1 Action_Library` | 18 | `action_id`, `name`, `category`, `description`, `when_to_use`, `triggers`, `eligible_segments`, `channels`, `min_lead_time_hours`, `typical_duration_days`, `cost_model`, `fixed_cost_inr`, `send_cost_per_1000_inr`, `reward_cost_per_participant_inr`, `participation_low_pct`, `participation_high_pct`, `media_budget_low_inr`, `media_budget_high_inr`, `legal_review_required`, `restrictions`, `primary_kpi`, `past_plays_n`, `lift_p25_pct`, `lift_median_pct`, `lift_p75_pct`, `example`, `main_risk` | **A00 to A17.** A00 = do nothing, A17 = hold and escalate. Cost model is defined in the README. Cost check: README formula reproduces historical `cost_inr` within about -11% to +23% for all non-media plays (A08 media plays differ by -10% to +87% because media spend is a free range). `triggers` is a **text field** (`"T03, T09, T24 (alt: T01, T10, T12)"`) that must be parsed; A02, A11, A16 have a blank primary list (only "alt"), A03 is null. Lift percentiles empty for A00, A16, A17. `legal_review_required` true for A05 and A16. A16 has `past_plays_n = 0` and 504 h (21-day) lead time. |
| `4.2 Triggers` | 32 | `trigger_id`, `name`, `signal_family`, `channels_that_can_raise_it`, `condition_text`, `condition_json`, `min_evidence`, `default_action_id`, `alternative_action_id`, `default_audience`, `cooldown_days`, `checks_before_recommending`, `blocked_if`, `notes` | **T01 to T32.** `condition_json` is a JSON string. `default_action_id` and `alternative_action_id` reference Action_Library (all valid). `blocked_if` lists guardrail ids. Alternative action empty for T06, T27, T30 (all lead to A00). 20 empty `notes` (expected). 14 signal families (competitor_loyalty, competitor_pricing, competitor_ops, competitor_promo, competitor_product, weather, cultural_trend, scheduled_moment, own_data, own_brand, supply_ops, partner_ecosystem, brand_risk, evidence). Cross-check: every trigger's default/alt matches the Action_Library `triggers` text. |

---

## 2. Workbook B: Competitor information (2 sheets)

| Sheet | Records | Columns | Purpose, identifiers, relationships, gaps |
|---|---|---|---|
| `1_Brands` | 7 | `brand`, `legal_entity_or_operator`, `positioning`, `footprint_reported`, `loyalty_program`, `website`, `mobile_app` | Six core competitors plus **Chai Point (optional)**, which has no signals anywhere. Many cells contain "confirm" or "verify" caveats. Key = `brand` (free text). Naming variants: "Cafe Coffee Day (CCD)" here vs "Cafe Coffee Day" in signals. |
| `2_Loyalty_Programs` | 7 | `brand`, `program_name` | Starbucks Rewards, CCD Beans (reported), Zepto Pass, Chai Point Rewards. **Third Wave, Chaayos, Chai Sutta Bar: "Not confirmed".** Same brand key as `1_Brands`. |

---

## 3. Workbook C: Competitor signals (9 sheets, 4 empty)

All timestamps are ISO-8601 with `+05:30`. Range: `2026-12-03T10:12` to `2026-12-09T15:38`, all before the as-of time.

| Sheet | Records | Columns | Purpose, identifiers, relationships, gaps |
|---|---|---|---|
| `Real_References` | 13 | `ref_id`, `brand`, `what_is_publicly_reported`, `date_or_basis`, `source_url`, `how_it_is_used` | **RR01 to RR13.** Real-world reference facts with URLs. `how_it_is_used` says how each seeded synthetic offer is patterned. Some undated ("Not stated"). RR10 forbids "10-minute" delivery claims in copy. Third Wave footprint conflicts (see §6). |
| `Seed_Accounts` | 8 | `seed_id`, `metro`, `region_code`, `brands_available_in_this_metro` | **SEED01 to SEED08**: Delhi NCR, Mumbai, Bengaluru, Hyderabad, Chennai, Pune, Kolkata, Ahmedabad. `metro` and `region_code` join to Metros. Chaayos is absent in Chennai, Pune, Kolkata, Ahmedabad; Third Wave is absent in Ahmedabad. Every message's `received_in_seed_metros` respects this (0 violations). |
| `Emails` | 29 | `email_id`, `received_at`, `brand`, `sender_name`, `sender_address`, `subject`, `preheader`, `body_text`, `call_to_action`, `language`, `received_in_seed_metros`, `offer_id`, `provenance`, `related_poster_id` | **EML-001 to EML-029.** `received_in_seed_metros` is a comma-separated string. `body_text` includes boilerplate footer text. 15 empty `related_poster_id` (no poster). |
| `SMS` | 23 | `sms_id`, `received_at`, `brand`, `sender_header`, `dlt_template_id`, `message_text`, `language`, `characters`, `received_in_seed_metros`, `offer_id`, `provenance`, `related_poster_id` | **SMS-001 to SMS-023.** DLT ids are unique 18-digit strings. `characters` matches actual length (verified). 10 empty poster ids. |
| `WhatsApp` | 14 | `whatsapp_id`, `received_at`, `brand`, `business_profile`, `template_category`, `message_text`, `buttons`, `language`, `received_in_seed_metros`, `offer_id`, `provenance`, `related_poster_id` | **WAM-001 to WAM-014.** All `Marketing` category. `buttons` is a pipe-delimited string. 3 empty poster ids. |
| `Social_Posts` | **0 (header only)** | `post_id`, `platform`, `account`, `brand`, `posted_at`, `post_type`, `language`, `caption_or_text`, `hashtags`, `media_description`, `poster_id`, `likes_or_reactions`, `comments`, `shares_reposts_or_forwards`, `views`, `extra`, `offer_id`, `provenance` | Empty. Header shows the intended schema. |
| `Posters` | **0 (header only)** | `poster_id`, `file_name`, `brand`, `offer`, `offer_id`, `size_px`, `offer_start`, `offer_end`, `status`, `provenance`, `headline`, `hindi_line`, `subline`, `key_terms`, `badge`, `fine_print`, `call_to_action`, `all_text_on_poster`, `photo_file`, `photo_scene` | Empty, but the 14 images exist. Poster metadata must come from the images plus `related_poster_id` on messages (§4). |
| `Influencer_Posts` | **0 (header only)** | `post_id`, `platform`, `creator_handle (synthetic creator)`, `creator_name`, `followers`, `niche`, `posted_at`, `language`, `sponsorship`, `disclosure_tags`, `caption_or_transcript`, `brands_mentioned`, `offer_ids`, `link`, `likes`, `comments`, `views`, `provenance` | Empty. |
| `Blog_Posts` | **0 (header only)** | `blog_id`, `site_name (synthetic)`, `author`, `published_at`, `title`, `url`, `affiliate_links`, `word_count`, `body_text`, `provenance` | Empty. |

**Totals:** 66 competitor messages (29 email, 23 SMS, 14 WhatsApp), 31 offer ids, 6 brands, 14 posters. Brand counts: Starbucks India 14, Chaayos 13, Cafe Coffee Day 11, Chai Sutta Bar 10, Third Wave Coffee 9, Zepto Cafe 9. Languages: email English 20 / Hinglish 9; SMS English 13 / Hinglish 8 / Hindi 2; WhatsApp English 10 / Hinglish 4.

---

## 4. How several messages represent one competitor offer

The key is **`offer_id`**. It is the same value on every email, SMS and WhatsApp message that advertises one competitor offer. The ids use a brand prefix: `SB` Starbucks, `TW` Third Wave, `CH` Chaayos, `CS` Chai Sutta Bar, `CC` Cafe Coffee Day, `ZC` Zepto Cafe (prefix matches brand for all 66 messages).

- **31 distinct offers** map to 66 messages. 22 offers appear in two or more messages. 11 offers appear on all three channels. 9 offers are seen once (`TW01, SB03, SB06, SB07, TW05, ZC05, CC05, CS05, CS04`).
- **Cross-channel copies:** the same offer text is repeated in email body, SMS and WhatsApp with minor rewording. Do **not** deduplicate by text. Deduplicate by `offer_id`.
- **Same-channel language variants:** `CH04` has two SMS (`SMS-013` Hinglish, `SMS-022` Hindi/Unicode). `CS02` has two SMS (`SMS-005` Hinglish, `SMS-023` Hindi/Unicode).
- **Coverage is per message.** `received_in_seed_metros` differs between messages of one offer, so the union across messages gives the offer's observed metro footprint.
- **Poster link:** `related_poster_id` links messages to a poster. It is populated on exactly the 38 messages belonging to the 14 posterised offers, and is **consistent within each offer** (no offer has two different poster ids, and no message of a posterised offer lacks it). Relation: 1 poster to 1 offer, 1 offer to 2-4 messages.
- **Guardrail R09:** several reports of one event are one signal; keep the highest-tier source as primary and record corroboration. Trigger T30 (conflicting terms) says to prefer the competitor's own channel. In this dataset every message is a first-hand receipt from a competitor's own channel on a seed account. No offer has conflicting terms between its messages (checked for dates, multipliers, thresholds). The aggregator-style conflicts that T30 anticipates cannot occur because Social, Influencer and Blog sheets are empty.
- **Evidence tiers are not defined.** R08 and the triggers cite Tier 1 to Tier 4 but no sheet defines them. T28 and T30 imply that a competitor's own message/page is Tier 1. Treat this as an **assumption to confirm**, and keep it in config.

### Offer catalog (31)

Dates read from message text. "Teaser" means the message says final terms follow in January.

| Offer | Brand | What | Window | E / S / W | Poster |
|---|---|---|---|---|---|
| SB01 | Starbucks | 2X Stars, app payment | Dec 24 | 1/1/1 | PST-01 |
| SB02 | Starbucks | Bonus 100 Stars on Rs 2,000+ e-gift cards, limit 2 | Dec 14-23 | 1/1/1 | |
| SB03 | Starbucks | Festive menu | to Jan 5 | 1/0/0 | |
| SB04 | Starbucks | Streak: 5 visits for 150 bonus Stars (opt-in, min Rs 150) | Jan 4-17 | 1/1/1 | PST-02 |
| SB05 | Starbucks | Double Stars Day (teaser) | Jan 26 | 1/1/0 | PST-03 |
| SB06 | Starbucks | 2X Stars for two (teaser) | Feb 13-14 | 1/0/0 | PST-04 |
| SB07 | Starbucks | Complimentary customisations every Monday (**REAL**) | recurring | 1/0/0 | |
| TW01 | Third Wave | Winter menu | open | 1/0/0 | |
| TW02 | Third Wave | Christmas Gift Box Rs 1,499 | to Dec 24 | 1/0/1 | PST-08 |
| TW03 | Third Wave | Rs 100 off app orders above Rs 499 | Dec 21-27 | 1/1/1 | PST-09 |
| TW04 | Third Wave | Open to 1am, free cookie with 2 drinks | Dec 31 | 1/1/0 | |
| TW05 | Third Wave | Valentine's drinks from Rs 305 (teaser) | from Feb 12 | 1/0/0 | |
| CH01 | Chaayos | Buy 2 chai get 1 free (app) | Dec 21-27 | 1/1/1 | PST-10 |
| CH02 | Chaayos | Winter chai hamper Rs 999 | open | 1/0/1 | |
| CH03 | Chaayos | NYE party combo for 4, Rs 699 | Dec 31 | 1/1/0 | |
| CH04 | Chaayos | Lohri chai + gajak Rs 199 (teaser) | Jan 13 | 1/**2**/1 | PST-11 |
| CH05 | Chaayos | Republic Day flat 15% off app orders above Rs 399 (teaser) | Jan 25-26 | 1/1/0 | |
| CS01 | Chai Sutta Bar | Kulhad chai + snack Rs 99, weekdays | Dec 7 - Jan 31 | 1/1/0 | |
| CS02 | Chai Sutta Bar | Party pack 10 kulhad chai Rs 499 | Dec 21-25 | 1/**2**/1 | PST-12 |
| CS03 | Chai Sutta Bar | Lohri bonfire combo Rs 299 (teaser) | Jan 13 | 1/1/0 | |
| CS04 | Chai Sutta Bar | Free snack with 2 kulhad chai | Dec 31 | 0/1/0 | |
| CS05 | Chai Sutta Bar | Chai for two Rs 149 (teaser) | Feb 13-14 | 1/0/0 | |
| CC01 | Cafe Coffee Day | 2X Beans, app payment | Dec 19-20 | 1/1/1 | PST-05 |
| CC02 | Cafe Coffee Day | Rs 2,000 e-gift card, 250 bonus Beans, limit 2 | by Dec 24 | 1/1/0 | |
| CC03 | Cafe Coffee Day | 3X Beans, app payment, max 300 | Dec 31, 6pm-midnight | 1/1/1 | PST-06 |
| CC04 | Cafe Coffee Day | Republic Day combo Rs 199 (teaser) | Jan 25-26 | 1/1/0 | |
| CC05 | Cafe Coffee Day | Couple combo Rs 499 + 2X Beans for two (teaser) | Feb 13-14 | 1/0/0 | PST-07 |
| ZC01 | Zepto Cafe | Free delivery for Zepto Pass, orders above Rs 149 | Dec 21-27 | 1/1/1 | PST-13 |
| ZC03 | Zepto Cafe | No surge fee, open to 1am | Dec 31, 8pm-midnight | 1/1/1 | PST-14 |
| ZC04 | Zepto Cafe | Winter combo, Vietnamese cold coffee + samosa Rs 129 | open | 0/1/1 | |
| ZC05 | Zepto Cafe | Valentine's cafe and gift bundle (teaser) | Feb 12-14 | 1/0/0 | |

`ZC02` does not exist (sequence gap).

---

## 5. Poster images (14)

All are JPEGs of **staged scenes** (subway wall, billboard, bus stop, hanging banner, building wall) containing a synthetic poster, each with a "SYNTHETIC SAMPLE" overlay. The poster text was read visually. In the four landscape images the poster is small and the fine print is not reliably legible; use message text for terms. File name pattern `PST-NN_photo.jpg` matches the empty `Posters.photo_file` column.

| Poster | Offer | Brand | Headline on poster | Key terms | Size (px) |
|---|---|---|---|---|---|
| PST-01 | SB01 | Starbucks India | Double Stars on Christmas Eve | Dec 24 only, pay with app, 2X | 1800x1200 |
| PST-02 | SB04 | Starbucks India | Stars Streak for 2027 | Jan 4-17, 5 visits, 150 bonus Stars, opt in | 1400x1800 |
| PST-03 | SB05 | Starbucks India | Double Stars on Republic Day (Hindi greeting line) | Jan 26, save the date | 1400x1800 |
| PST-04 | SB06 | Starbucks India | 2X Stars for Two | Feb 13-14, save the date | 1400x1800 |
| PST-05 | CC01 | Cafe Coffee Day | 2X Beans This Weekend | Dec 19-20, pay through app | 1800x1200 |
| PST-06 | CC03 | Cafe Coffee Day | 3X Beans Tonight (Hindi greeting line) | Dec 31, 6pm-midnight, max 300 | 1400x1800 |
| PST-07 | CC05 | Cafe Coffee Day | Couple Combo | Rs 499, 2X Beans for two, Feb 13-14 | 1400x1800 |
| PST-08 | TW02 | Third Wave Coffee | The Christmas Gift Box | Rs 1,499, till Dec 24 | 1400x1800 |
| PST-09 | TW03 | Third Wave Coffee | Rs 100 Off App Orders | Above Rs 499, Dec 21-27 | 1800x1200 |
| PST-10 | CH01 | Chaayos | Buy 2 Chai Get 1 Free | Dec 21-27, app only | 1400x1800 |
| PST-11 | CH04 | Chaayos | Lohri Chai + Gajak (Hindi greeting line) | Rs 199, Wed Jan 13, save the date | 1400x1800 |
| PST-12 | CS02 | Chai Sutta Bar | Party Pack 10 Kulhad Chai | Rs 499, Dec 21-25 | 1400x1800 |
| PST-13 | ZC01 | Zepto Cafe | Free Delivery on Cafe Orders | Zepto Pass, above Rs 149, Dec 21-27 | 1400x1800 |
| PST-14 | ZC03 | Zepto Cafe | No Surge Fee on NYE | Dec 31, 8pm-midnight | 1800x1200 |

Poster content agrees with the message text of the same offer in all 14 cases. Starbucks has 4 posters, CCD 3, Third Wave 2, Chaayos 2, Chai Sutta Bar 1, Zepto Cafe 2.

---

## 6. Identifiers and relationships

### 6.1 Identifier registry

| Prefix / format | Meaning | Defined in | Referenced by |
|---|---|---|---|
| `S01`-`S16` | Segment | 1.6 | 2.12, 3.3, 4.1, 4.2, 3.2 (text) |
| `R01`-`R16` | **Reward** | 2.4 | 1.4 `reward_eligible_id` |
| `R01`-`R34` | **Guardrail rule** | 2.14 | 1.5, 2.7 `rule_refs`, 3.2 notes, 4.1 `restrictions`, 4.2 `blocked_if` |
| `E01`-`E18` | Earn rule | 2.3 | 2.7 `rule_refs` |
| `X01`-`X11` | Expiry rule | 2.5 | |
| `B01`-`B08` | Member benefit | 2.2 | 3.1 AO06 (text) |
| `M01`-`M11` | Promo mechanic | 2.7 | 3.4 |
| `J01`-`J10` | Lifecycle journey | 2.9 | |
| `AO01`-`AO09` | Always-on program | 3.1 | |
| `CC-YYMM-NN` | Calendar entry | 3.2 | |
| `PP-001`..`055`, `BP-YYYY-MM-XXX` | Campaign history play / baseline | 3.3 | |
| `A00`-`A17` | Action | 4.1 | 2.7, 3.3, 3.4, 4.2 |
| `T01`-`T32` | **Trigger** | 4.2 | 4.1 `triggers` (text) |
| `T01`-`T13` | **Program term** | 2.13 | |
| `M000101`-`M000110` | Sample member | 2.12 | |
| `SEED01`-`SEED08` | Seed account | Seed_Accounts | |
| `EML-`, `SMS-`, `WAM-` | Competitor message | Emails / SMS / WhatsApp | |
| `SB/TW/CH/CS/CC/ZC` + `NN` | **Competitor offer** | Emails / SMS / WhatsApp | posters |
| `PST-01`-`PST-14` | Poster | image file names | `related_poster_id` |
| `RR01`-`RR13` | Real reference | Real_References | |
| `PRG-REPUBLIC` | Loyalty program | 2.1 | |

**Collisions that need namespacing in code:** (1) **`R##` is both reward (R01-R16) and guardrail (R01-R34).** Context decides: `reward_eligible_id` is a reward, `blocked_if`, `restrictions`, `rule_refs` and brand-voice notes are guardrails. For example, `R04` is "Small filter coffee or chai" as a reward and "max 2 promotional messages in 7 days" as a guardrail. (2) **`T##` is both trigger (T01-T32) and program term (T01-T13).** (3) **`M##` is a mechanic; `M000101` is a member.**

### 6.2 Relationship map

```
Segment (S) ─────────────┬── Action_Library.eligible_segments (text)
                         ├── Triggers.default_audience (text)
                         ├── Campaign_History.segment_id (FK)
                         └── Sample_Members.segments (pipe list)

Trigger (T) ── default_action_id / alternative_action_id ──► Action (A)
Trigger.blocked_if ──► Guardrail (R)          Trigger.condition_json (parsed rule)
Action (A) ◄── Promo_Mechanic.linked_action_id (M)   Creative_Template (keyed by M or A)
Action (A) ◄── Campaign_History.action_id    (past_plays_n = count of PP rows)
Action.restrictions ──► Guardrail (R), Earn rule (E)

Region (N/S/E/W) ◄── Metro.region_code ◄── Seed_Accounts.metro/region_code
Menu.reward_eligible_id ──► Reward (R01-R07)
Calendar (CC) notes ──► Guardrail (R)  ; Calendar rows ~ Baseline promotions (name match only, no FK)

Competitor message (EML/SMS/WAM) ─ offer_id ─► Offer (31)  ─ related_poster_id ─► Poster (14)
Message.received_in_seed_metros ──► Seed_Accounts.metro ──► Metros (Roast Republic)
Competitor brand (free text) ──► 1_Brands / 2_Loyalty_Programs / Real_References
Signal ──(matches condition_json / signal_family)──► Trigger ──► Action ──► checked by Guardrails ──► Approval tier (by cost) ──► Budget
```

Notes on soft links:

- **Calendar to baseline history:** no foreign key. `CC-2612-03` "Double Points Weekend" corresponds to `BP-*-DPW` in history only by name. `CC-2701-02` is New Year Reset (`BP-*-NYR`), `CC-2611-01` is Diwali Fest (`BP-2026-11-DIW`), `CC-2612-01` is Festive Gifting (`BP-2026-12-FG`).
- **Signal to trigger:** no mapping is supplied for competitor messages. It must be computed from `signal_family`, `condition_json` and message content.
- **Cost to approver:** guardrail R01 and the approval matrix define tiers by total estimated cost.

---

## 7. Key topics (as requested)

| Topic | Where | What is there |
|---|---|---|
| Company and brand | 1.1, 1.2, 1.3, 1.4, 2.1 | 480 stores, 12 metro buckets, Republic Club, menu with seasonal end dates. |
| Brand voice | 1.5, 3.4 | Tone, channel limits, avoided words (including competitor names), 6 examples, 12 templates. |
| Customer segments | 1.6, 2.12 | 16 segments with per-channel opt-in and ticket/visit stats; 10 sample members. |
| Competitors | Workbook B, Real_References, Seed_Accounts | 6 core brands (+ Chai Point with no data), loyalty programs, 13 real references. |
| Email, SMS, WhatsApp | Emails, SMS, WhatsApp | 66 messages as in §3, grouped into 31 offers (§4). |
| Offer ids and posters | message `offer_id`, `related_poster_id`; Posters images | See §4 and §5. |
| Action library | 4.1 | A00-A17 with cost model, lead time, lift history. |
| Triggers | 4.2 | T01-T32, `condition_json`, evidence level, blocks, cooldowns. |
| Guardrails | 2.14 | R01-R34, hard/soft. |
| Budget | 2.15, README, Economics | Rs 1 cr/month reactive pool; Dec remaining Rs 70 L; Jan Rs 85 L; Feb Rs 1 cr. |
| Campaign calendar | 3.2 | 18 entries Oct 2026 to Mar 2027, including constraints. |
| Campaign history | 3.3 | 55 reactive plays + 14 baselines with KPIs. |
| Approval hierarchy | 1.7, R01-R03 | Three cost tiers plus special approvers. |

---

## 8. Data limitations and quality issues

### Gaps (data that does not exist)

1. **Four empty sheets:** `Social_Posts`, `Posters`, `Influencer_Posts`, `Blog_Posts`. Triggers that rely on social, trade media or news (T07 trend spike, T01/T04/T20/T32 via newsroom or trade media, T18 community need, T26 incident) have **no supplied signal data**. Only owned-channel competitor messages are present.
2. **No own-data time series.** T09, T10, T24 and T25 need earn-rate, lapsing growth, or burn/earn ratio. Only point-in-time numbers exist: segment sizes (S05 103,000; S06 134,000; S16 96,000), Economics, and the Sample_Members rows. T09 can be evaluated roughly through S16. T10, T24 and T25 cannot be evaluated.
3. **No weather alert feed** for T05; **no support-ticket or social-listening feed** for T12/T15.
4. **No evidence-tier definitions or per-signal confidence.** The Data_Model `Signal` entity has `confidence`, the workbooks have none.
5. **No member ledger, store list, consent records, offer terms table, or template registry** (entities exist in 2.11 only as a field list). Only 10 sample members exist.
6. **No signal-to-trigger mapping:** no sheet states which competitor offer maps to which trigger.
7. **Creative templates missing:** M06 (combo), A07 (menu spotlight), A08 (paid media). A12 has no SMS (consistent with in-app/social-only channels).
8. **No "current signal" for several live items:** the UPI incident implied by template `A13` ("fix due 11 Dec"), and the ZoomEats opt-in (known only from 2.10 and calendar `CC-2612-02`; no partner message record).

### Format issues

9. **Dates are text and inconsistent:** `YYYY-MM-DD` (3.3, 2.12), `Mon D, YYYY` (3.2), full ISO-8601 with `+05:30` (signals), and `2026-12` (Budget `month`). Parse everything to a single typed date in the loader.
10. **Structured data inside text cells:** pipe lists (`segments`, `buttons`), comma lists (`channels`, `received_in_seed_metros`, `eligible_segments`), `triggers` with embedded `(alt: ...)`, JSON strings (`parameters_json`, `condition_json`), price strings (`size_and_price_inr`), cost strings in lakh/crore (`annual_cost_estimate`, Org_Approvals `Rs 5,00,000`).
11. **Two numeric grouping styles** appear in display text: Western (`1,200,000`) and Indian (`1,00,00,000`). Underlying `_inr` and count columns are plain numbers.
12. **Two tables in one sheet:** `1.7 Org_Approvals` (teams + approval matrix).
13. **Tab order:** `2.4 Burn_Catalog` appears before `2.3 Earn_Rules`.
14. **Sequence gaps:** `CC-2612-06` and `ZC02`.

### Semantic and consistency issues

15. **ID collisions** (see §6.1).
16. **Reward cost bases differ.** `2.4` `estimated_cost_to_roast_republic_inr` (e.g. R01 Rs 90 for 500 points) is not points x Rs 0.20 (= Rs 100). R08 donation costs Rs 50 per 100 points (Rs 0.50/point), not Rs 0.20. R22 says to use Rs 0.20 for liability estimation. Choose and label the basis per calculation.
17. **Segments overlap and `S05` is ambiguous.** S01 is "visited in the last 90 days", but `M000108` (last visit 2026-10-22, 49 days ago) is tagged `S05` only and not `S01`. `S06` (61-120 days) extends beyond the 90-day active definition. Do not assume S05/S06 are subsets of S01.
18. **Campaign history names do not match dates.** Examples: `PP-037` "Valentine's Day drink and snack combo" ran Jul 25 - Aug 2, 2026; `PP-012` "New Year fitness resolutions" ran Sep 29 - Oct 4, 2025; `PP-050` "Summer cold coffee trend spike" ran Nov 2026; `PP-025` "Heavy rain alert in Mumbai" ran Feb 2026. History is useful for action performance, **not** for seasonality or scenario inference.
19. **`BP-2026-12-FG`** (Festive Gifting, Dec 1-23, 2026) shows `lift_vs_holdout_pct = 3` although it has not finished at the as-of time. Treat as unrealised or carried over.
20. **Baseline rows are sparse by design** (no action, cost, revenue, ROI, signal-to-launch: 14 rows each). Do not compute ROI for them.
21. **Small-sample lift stats.** Actions with fewer than 5 past plays: A02 (3), A03 (4), A05 (2), A08 (4), A10 (2), A11 (3), A12 (3), A13 (3), A14 (2), A15 (2); A16 has 0. R11 caps confidence at Medium for these (Low with no history). Percentiles for n = 2-4 are order statistics, not distributions.
22. **SMS sender mismatch.** 1.8 lists sender IDs `RSTREP` and `RSTRPC`; templates in 3.4 use the prefix `ROASTR:`. Treat the prefix as copy text only until Compliance confirms.
23. **Creative templates hard-code dates and scenarios**, so they need placeholders when used generatively.
24. **Third Wave footprint conflict.** `1_Brands`: "220+ cafes (2026)"; `RR05`: 250th cafe around autumn 2026. **Chaayos footprint is dated:** `1_Brands` lists Delhi NCR, Mumbai, Chandigarh, Bengaluru, but Seed_Accounts and messages place Chaayos in Hyderabad (`SEED04`, `EML-004`, `EML-018`).
25. **Competitor timing observations (not RR violations).** `SMS-009` and `SMS-010` were received at 08:19 and 08:32 IST, before the 9am TRAI promotional window (R05 applies to Roast Republic, not to them). Twelve emails arrived before 9am (emails have no hour limit). `SMS-022` (71 chars) and `SMS-023` (85 chars) exceed the 70-character Unicode norm in 1.5. These may feed trigger T32 (competitor consent/TRAI breach: `A00` default, never use in copy, R12), but `received_at` is receipt time, not proven send time.
26. **Competitor loyalty program facts are partly unconfirmed.** `1_Brands` and `2_Loyalty_Programs` contain "Not confirmed" for three brands and "confirm" notes for others. Show these as unverified.
27. **Competitor names:** allowed in internal intelligence views, **forbidden in customer-facing copy** (R12, Brand_Voice).

### Time-critical items as of 2026-12-10 07:00 IST (for DECIDE logic)

- **ZoomEats opt-in closes today at 12:00 IST** (5 hours). Action `A15` has a 24-hour minimum lead time, so R10 blocks recommending it; the calendar status is "Decision pending".
- **Confidential price revision Jan 11** (R17): never surface in generated copy.
- **Supply constraints:** oat milk in the South through Dec 22; Western bakery delay (Bun Maska, plum cake) until Dec 14. These conflict with add-on or combo plays in those regions (A02, A03).
- **Dates relative to now:** Dec 19-20 is 9 days away (Double Points Weekend, baseline, R29); Dec 24 is 14 days; Dec 25 send freeze; Dec 31 is 21 days; Jan 4 is 25 days; Jan 13 is 34 days; Jan 26 is 47 days; Feb 14 is 66 days. T28 and T08 use 21-day horizons, so Jan/Feb teasers are outside the window.
- **Competitor offers that overlap Roast Republic windows:** `CC01` (Dec 19-20) overlaps Double Points Weekend; `SB01` (Dec 24) falls in the Dec 19-24 capacity guard; `SB04` (Jan 4-17) overlaps New Year Reset; `SB05` (Jan 26) overlaps the planned Republic Day 2X; `SB02`/`CC02` overlap running Festive Gifting; `CC03`/`ZC03`/`CH03`/`TW04`/`CS04` target Dec 31.

---

## 9. Recommendations for frontend use

**Data layer**

1. Build typed loaders (Step 2) that convert text-encoded fields to structures: dates to ISO instants, pipe/comma lists to arrays, `triggers` text to `{primary[], alternatives[]}`, JSON strings to objects, rupee text to numbers.
2. **Namespace IDs** in code: `reward:R01` vs `guardrail:R01`, `trigger:T01` vs `term:T01`. Reference rules from other records by typed key.
3. Keep `AS_OF = 2026-12-10T07:00:00+05:30` in one config module. All "days to go" and "expires in" values derive from it.
4. Normalize competitor messages into **Offer** (by `offer_id`) with `messages[]`, `channels`, `metro union`, `first_seen`, `last_seen`, `posterId`, `provenance`. Show channel corroboration count (supports R09 and T28's "seen in two channels").
5. Treat evidence tier assignment as **config**, since the data does not define tiers. Document the assumption that a competitor's own channel receipt is Tier 1.
6. Keep all business rules (cost formula, lead-time check R10, approval tier R01, budget R02, holdout R07, frequency R04, windows R05/R06, confidence cap R11) in a rules module, separate from React components. The README cost formula reproduces historical costs within about -11% to +23% for non-media actions (A08 media plays vary more), so it is usable for estimates but not exact.
7. Do **not** invent signals for empty sheets. Social/Influencer/Blog/Posters views should show an explicit "no data in this reference set" state, not placeholders.
8. Do not edit the source workbooks. Generate fixtures from them with a repeatable script and keep fixtures separate from UI code.

**UI behaviour**

9. Show a persistent synthetic-data notice and the as-of time. Show provenance chips; `SB07` is the only `REAL` message.
10. Poster images are large (up to 884 KB each, 14 total, about 9.7 MB). Lazy-load them and show the poster beside its offer. Add alt text from the headline and key terms in §5; add a "Synthetic sample" caption. Use CSS `object-fit` for the two orientations (4 landscape, 10 portrait).
11. A copy checker in the ACT stage should flag competitor names (R12), price/lowest-price/match claims (R17), mental-health framing (R14), flag/national-symbol use (R34), more than one "!" or emoji, and channel length limits (WhatsApp 300, SMS 160/70, email subject 45, preheader 90, social 3 hashtags).
12. Use `Intl.NumberFormat('en-IN')` for rupees and lakh/crore display. Keep raw numbers in state.
13. Show Hindi/Hinglish text with a font that supports Devanagari (SMS-022/023, poster Hindi lines).
14. Where a trigger or action has no data to evaluate (own-data triggers T10/T24/T25, weather T05, social T07), show "Cannot evaluate: no data supplied" rather than a score.
15. Surface small-sample warnings wherever lift history is shown (n < 5).

**Suggested fixture files for Step 2 (not generated)**

`company`, `regions-metros`, `menu-rewards`, `brand-voice`, `segments`, `org-approvals`, `loyalty-rules` (earn, expiry, mechanics, benefits), `guardrails`, `budget`, `calendar`, `campaign-history`, `creative-templates`, `actions`, `triggers`, `competitors` (brands, loyalty programs, real references, seed accounts), `competitor-messages` (66), `competitor-offers` (31, derived), `posters` (14, transcribed from images in §5).

---

## 10. Notes on the discovery process

- Excel lock file `~$NXT24_N5_India_Part1_...xlsx` exists beside the company workbook, dated after the workbook's last save (workbook saved 05:04, lock updated 11:04). The workbook may be open in Excel. The data read here is the last saved version. Exclude the lock file from any copy or build step.
- The folders are OneDrive-synced.
- Scripts used for analysis were run from a scratchpad outside the project. Source files were opened read-only.
