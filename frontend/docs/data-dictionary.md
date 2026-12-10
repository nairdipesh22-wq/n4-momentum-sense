# Momentum Sense: Mock Data Dictionary

Step 2 deliverable. Describes the normalized JSON fixtures in `src/mocks/`. Read `docs/data-inventory.md` first for the source data and its limitations.

## 1. Ground rules

- **All data is synthetic.** "Now" is fixed at `2026-12-10T07:00:00+05:30`. Every file carries this in `_meta.asOf`. Do not use the system clock.
- **Currency is INR.** Every `*Inr` field is a plain rupee number. `*Text` fields keep the source wording (for example "Rs 5,00,000").
- **Original IDs are kept as `id`.** Every record that came from a worksheet also has `source` = `{ workbook, sheet, row, id }`. `row` is the 1-based Excel row.
- **Generated IDs are marked.** Where the source has no ID, the fixture uses a generated one (`BV-01`, `TEAM-01`, `APR-01`, `BUD-2026-12`, `ECON-01`, `TPL-M01`) and the note in the file says so. Brand id `CP` (Chai Point) is also generated.
- **Missing is `null`.** Unavailable data is `null`, an empty array, or an explicit `status: "unavailable"` / `"no_data_supplied"`. Nothing is estimated or invented.
- **Data class is explicit.** `_meta.dataClass` is one of `synthetic` (default), `real_reference` (`references.json`) or `demo_simulated` (`feedback.json`). Each signal and offer also carries the source `provenance` (`SYNTHETIC` / `REAL`). Only `EML-007` (offer `SB07`) is `REAL`.
- **ID collisions need `uid`.** `R01-R16` rewards vs `R01-R34` guardrails, `T01-T13` terms vs `T01-T32` triggers. Records with a collision risk also carry `uid` (`reward:R01`, `guardrail:R01`, `term:T01`, `trigger:T01`, `earn:E01`, `expiry:X01`, `mechanic:M01`, `action:A01`). Cross-references use typed fields (for example `blockedByGuardrailIds`) so the meaning is unambiguous.
- Dates in `YYYY-MM-DD`. Timestamps are ISO-8601 with `+05:30`. Source text dates are also preserved where parsing changed them (`startText`, `endText`).

Every file has this header:

```
_meta: { schemaVersion, asOf, asOfNote, currency, dataClass, dataClassNote, generatedBy, sourceSheets? }
```

## 2. Files

| File | Top-level keys | Records | Source sheets |
|---|---|---|---|
| `brand.json` | `brand`, `datasetNotice`, `profile[]`, `menu[]`, `systems[]`, `partners[]`, `timeCriticalNotes` | 28 profile, 31 menu | README, 1.1, 1.4, 1.8, 2.10 |
| `brandVoice.json` | `entries[]` | 19 | 1.5 |
| `regionsMetros.json` | `regions[]`, `metros[]` | 4, 12 | 1.2, 1.3 |
| `segments.json` | `segments[]`, `sampleMembers[]` | 16, 10 | 1.6, 2.12 |
| `approvals.json` | `teams[]`, `approvalMatrix[]` | 13, 8 | 1.7 |
| `loyalty.json` | `program`, `rates`, `overview[]`, `benefits[]`, `earnRules[]`, `rewards[]`, `expiryRules[]`, `economics[]`, `mechanics[]`, `channels[]`, `journeys[]`, `terms[]`, `alwaysOn[]` | see below | 2.1-2.9, 2.13, 3.1, README |
| `guardrails.json` | `guardrails[]`, `evidenceTiers` | 34 | 2.14 |
| `budgets.json` | `reactivePool[]`, `relatedFacts[]` | 3 | 2.15, 1.1, 2.6 |
| `campaignCalendar.json` | `entries[]`, `keyDatesReadmeText` | 18 | 3.2, README |
| `campaignHistory.json` | `records[]` | 69 (55 + 14) | 3.3 |
| `creativeTemplates.json` | `templates[]` | 12 | 3.4 |
| `actions.json` | `costModel`, `actions[]` | 18 | 4.1, README |
| `triggers.json` | `triggers[]`, `evaluability` | 32 | 4.2 |
| `competitors.json` | `brands[]`, `seedAccounts[]` | 7, 8 | Competitor_Info 1_Brands, 2_Loyalty_Programs; Seed_Accounts |
| `signals.json` | `signals[]`, `unavailableSources[]` | 66 (29 email, 23 SMS, 14 WhatsApp) | Emails, SMS, WhatsApp |
| `offers.json` | `offers[]` | 31 (derived) | Emails, SMS, WhatsApp |
| `posters.json` | `posters[]` | 14 | 14 images + `related_poster_id` |
| `references.json` | `references[]` | 13 | Real_References |
| `feedback.json` | `label`, `records[]`, `outcomes[]` | 3 demo, 0 outcomes | none (demo) |

`loyalty.json` counts: 8 benefits (B), 18 earn rules (E), 16 rewards (R), 11 expiry rules (X), 11 mechanics (M), 8 channels, 10 journeys (J), 13 terms (T), 9 always-on (AO), 15 economics rows, 25 overview rows.

Sheets not converted, on purpose: `2.11 Data_Model` (target schema, no data), `1.8`/`2.10` kept only as context lists, and the four empty signal sheets (`Social_Posts`, `Posters`, `Influencer_Posts`, `Blog_Posts`), recorded in `signals.unavailableSources` with `status: "no_data_supplied"`.

## 3. Schemas of the core entities

Types: `string`, `number`, `boolean`, `null` = absent in source. `[]` = array.

### 3.1 Signal (`signals.json`): one original message

```
id            "EML-001" | "SMS-001" | "WAM-001"     original ID
channel       "email" | "sms" | "whatsapp"
receivedAt    ISO with +05:30                         receipt time on a seed account, not proven send time
brandId       "SB" | "TW" | "CH" | "CS" | "CC" | "ZC"   offer_id prefix
brandName     as in source
offerId       "CC01"                                  grouping key
posterId      "PST-05" | null
language      "English" | "Hinglish" | "Hindi"
receivedInSeedMetros  string[]                        metro names, join to regionsMetros.metros.id
provenance    "SYNTHETIC" | "REAL"                    as in source
dataClass     "synthetic" | "real"
sender        email: { name, address } | sms: { header, dltTemplateId } | whatsapp: { businessProfile, templateCategory }
content       email: { subject, preheader, bodyText, callToAction }
              sms: { messageText, characters }       characters as supplied (SMS-022 and -023 exceed 70 Unicode)
              whatsapp: { messageText, buttons[], buttonsRaw }
source        { workbook, sheet, row, id }
```

### 3.2 Offer (`offers.json`): derived group of signals

Grouped only by `offer_id`. Not deduplicated by text.

```
id, brandId, brandName
summary             string | null      curated one-line reading of the message text
isTeaser            boolean            final terms announced later
validity            { from, to, recurrence, timeOfDayNote, basis:"message_text", yearInferred:true, note }
                    from/to ISO dates or null. null = not stated in messages.
curation            "manual_summary_from_message_text"  summary + validity are curated, everything else is computed
channels            ("email"|"sms"|"whatsapp")[]
messageCount        number
evidence            [{ signalId, channel, receivedAt, language, provenance }]   ALL original messages
evidenceByChannel   { email[], sms[], whatsapp[] }                                signal IDs
languages           string[]
observedMetroIds    string[]           union over messages, ordered as seed accounts
observedRegionIds   string[]           N | S | E | W
firstSeenAt, lastSeenAt
posterId            "PST-nn" | null
provenance          string[]           distinct source provenance values
dataClass           "synthetic" | "mixed_contains_real"
evidenceTier        { value:null, status:"unavailable", assumption }
```

### 3.3 Poster (`posters.json`)

```
id "PST-05", offerId, brandId, brandName, fileName, sourcePath
widthPx, heightPx, orientation "landscape" | "portrait"
headline, keyTerms, hasHindiLine, altText
syntheticOverlay "SYNTHETIC SAMPLE", provenance "SYNTHETIC"
linkedSignalIds   string[]     messages carrying this related_poster_id (38 in total)
metadataBasis     "visual_transcription"    the source Posters sheet is empty
finePrintLegible  boolean      false for the four landscape images
```

`sourcePath` points into `reference-data/`. Images are not copied. Copy to `public/` when the app is scaffolded.

### 3.4 Action (`actions.json`)

```
id "A01", uid "action:A01", name, category, description, whenToUse
triggerIds        { primary: T##[], alternatives: T##[] }   parsed from text; triggersRaw keeps source
eligibleSegmentIds S##[]   (+ eligibleSegmentsText, e.g. "Any ... except Rule R29")
channels          string[]
minLeadTimeHours, typicalDurationDays
cost              { fixedInr, sendCostPer1000Inr, rewardCostPerParticipantInr,
                    participationLowPct, participationHighPct, mediaBudgetLowInr, mediaBudgetHighInr }
legalReviewRequired boolean
restrictionsText, guardrailRefs R##[] (guardrails), earnRuleRefs E##[]
primaryKpi
history           { pastPlaysN, liftP25Pct, liftMedianPct, liftP75Pct }   null lift = not supplied
example, mainRisk
```

`costModel` (top level) holds the README formula as text and as an expression, the A05/A08 media rule, and the accuracy note. The fixture stores inputs only. It does not store estimated costs.

### 3.5 Trigger (`triggers.json`)

```
id "T01", uid "trigger:T01", name, signalFamily, channelsThatCanRaiseIt[]
conditionText, condition (parsed JSON object), conditionRaw
minEvidenceText         e.g. "Tier 1, or Tier 2 with attribution"; tiers are NOT defined
defaultActionId, alternativeActionId (null for T06, T27, T30)
defaultAudienceText, defaultAudienceSegmentIds
cooldownDays, checksBeforeRecommending
blockedByGuardrailIds   R## (guardrails)
```

`evaluability.noDataTriggerIds` lists triggers with no data in this reference set (T05, T07, T10, T12, T15, T24, T25). Show "cannot evaluate: no data supplied".

### 3.6 Guardrail (`guardrails.json`)

`{ id, uid, category, rule, strength: "Hard"|"Soft", isHard }`. `evidenceTiers` is `{ status: "unavailable", definitions: null }` by design.

### 3.7 Campaign history (`campaignHistory.json`)

```
id "PP-001" | "BP-2026-12-FG"
kind "reactive_play" | "baseline_promotion"
type, name, startDate, endDate, actionId (null for baselines), segmentId, regionScope
audienceSize, holdoutPct, channels[], costInr, primaryKpi,
liftVsHoldoutPct, incrementalRevenueInr, revenuePerCostRupee, signalToLaunchHours
```

Values are recorded results inside the synthetic dataset. Baseline rows have null cost, revenue and ROI by design. Names do not match dates for many plays: use for action performance only.

### 3.8 Other entities

| Entity | Key fields |
|---|---|
| `brand.profile[]` | `key`, `value` (source text), `source` |
| `brand.menu[]` | `id`=item name, `priceText`, `prices[{size,priceInr}]` or null, `seasonality`, `rewardEligibleRewardId` |
| `brandVoice.entries[]` | `type` (Pillar, Tone, Punctuation, Words we use/avoid, Languages, Channel style: WhatsApp/SMS/email/social, On-brand, Off-brand), `text`, `note`, `guardrailRefs` |
| `regions[]`, `metros[]` | metro `id` = metro name; `regionId` N/S/E/W; `isNamedMetro` false for the four "Rest of" buckets |
| `segments[]` | `members`, `optInPct{push,email,sms,whatsapp}`, `avgWeeklyVisits`, `avgTicketInr`, `primaryDaypart` |
| `sampleMembers[]` | `segmentIds[]`, `optIn{whatsapp,sms,push,email:null}`, `pointBalance` |
| `approvals.approvalMatrix[]` | `kind` "spend_tier" or "special", `minInr`, `maxInr` (null = no bound), `approver`, `turnaround` |
| `budgets.reactivePool[]` | `month`, `periodStart/End`, `budgetInr`, `committedInr`, `remainingInr` |
| `campaignCalendar.entries[]` | `startDate`, `endDate`, `status`, `confidential`, `isConstraint`, `segmentIds`, `guardrailRefs` |
| `creativeTemplates.templates[]` | `refType` "mechanic"/"action", `refId`, per-channel copy, `hasHardCodedDates` |
| `loyalty.mechanics[]` | `parameters` (parsed JSON), `linkedActionId`, `earnRuleIds`, `guardrailIds` |
| `loyalty.channels[]` | `sendCostPer1000Inr`, `allowedHoursIst`, `frequencyRule`; the cost source for actions |
| `competitors.brands[]` | `id` (SB..ZC, CP), `loyaltyProgram{name,status}`, `unverifiedFlag`, `hasSignals` |
| `competitors.seedAccounts[]` | `metroId`, `regionId`, `brandIdsAvailable[]` |
| `references.references[]` | `statement`, `sourceUrl`, `dateOrBasis`, `undated`; context only, not signal evidence |
| `feedback.records[]` | `simulated: true`, `metrics: null`; `outcomes` is empty on purpose |

## 4. Relationships

```
signal.offerId        -> offer.id          (every signal is in exactly one offer)
offer.evidence[]      -> signal.id         (no message dropped)
signal.posterId, offer.posterId <-> poster.id / poster.offerId
signal.brandId, offer.brandId   -> competitors.brands.id
signal.receivedInSeedMetros[]   -> competitors.seedAccounts.metroId -> regionsMetros.metros.id
trigger.defaultActionId / alternativeActionId -> action.id
action.triggerIds.*             -> trigger.id   (reciprocal with trigger defaults)
trigger.blockedByGuardrailIds, action.guardrailRefs, brandVoice.guardrailRefs,
  campaignCalendar.guardrailRefs, loyalty.mechanics[].guardrailIds -> guardrail.id
loyalty.mechanics[].linkedActionId, creativeTemplates.refId        -> action.id / mechanic.id
action.eligibleSegmentIds, trigger.defaultAudienceSegmentIds,
  campaignHistory.segmentId, sampleMembers.segmentIds              -> segment.id
campaignHistory.actionId        -> action.id  (count = action.history.pastPlaysN)
brand.menu.rewardEligibleRewardId -> loyalty.rewards.id
approvals.approvalMatrix        <- cost of an action (computed) selects the tier
budgets.reactivePool            <- cost of an action (computed) is checked against remaining
```

There is no mapping from a signal to a trigger in the source. The logic layer must compute it from `signalFamily`, `condition` and message content.

## 5. What is deliberately not in the fixtures

- Estimated action costs, scores, recommendations, evidence tiers, trigger matches. Compute these in business logic, not in data.
- Social, influencer, blog and poster-sheet records. The source sheets are empty.
- Own-metric time series (earn rate, lapsing growth, burn/earn), weather alerts, support tickets.
- Real campaign outcomes. `feedback.json` is demo only.

## 6. Reproduce and validate

```
NODE_PATH=<dir containing node_modules/xlsx> node scripts/build-mocks.cjs   # regenerates src/mocks/*.json
node scripts/validate-mocks.cjs                                              # checks JSON, counts, IDs, links
```

The project has no `package.json` yet, so `xlsx` is not a project dependency. The build script only reads `reference-data/`. The validator uses no packages. Validation covers: valid JSON; every expected file; record counts against the Step 1 inventory; unique IDs; all foreign keys above; trigger and action reciprocity; `past_plays_n` against history; ROI arithmetic; budget arithmetic; approval tier bounds; every signal attached to exactly one offer; 38 messages linked to 14 posters; poster files exist; only `EML-007` is `REAL`; feedback carries no metrics.

## 7. Known limits carried from Step 1

- `offers.summary` and `offers.validity` are curated readings of message text. Years are inferred from the dataset date.
- Poster headline and key terms are visual transcriptions. Landscape images are hard to read; use message text for terms.
- Evidence tiers are undefined. The assumption that an own-channel message is Tier 1 is not stored as a value.
- `approvals` boundary handling at exact threshold values is not stated in the source.
- History names do not match dates; `BP-2026-12-FG` has a lift value while still running; small-sample actions (n < 5) need a warning in the UI.
- The Excel lock file `~$NXT24...xlsx` indicates the workbook may be open. Fixtures reflect the last saved version.
