/**
 * Builds normalized JSON fixtures in src/mocks/ from the original workbooks.
 * Read-only on reference-data/. Re-runnable.
 *
 * Usage (needs the `xlsx` package resolvable, e.g. NODE_PATH=<dir with node_modules>):
 *   node scripts/build-mocks.cjs
 */
const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const REF = path.join(ROOT, 'reference-data');
const OUT = path.join(ROOT, 'src', 'mocks');
const WB_A = '01 Company brief/NXT24_N5_India_Part1_Company_Loyalty_Campaigns_Actions.xlsx';
const WB_B = '02 Competitor information and sample signals/NXT24_N5_India_Part2_Competitor_Info.xlsx';
const WB_C = '02 Competitor information and sample signals/NXT24_N5_India_Part2_Competitor_Signals_Real_Brands.xlsx';
const POSTER_DIR = '02 Competitor information and sample signals/Posters';

const AS_OF = '2026-12-10T07:00:00+05:30';

const books = {};
function book(rel) {
  if (!books[rel]) books[rel] = XLSX.read(fs.readFileSync(path.join(REF, rel)), { type: 'buffer' });
  return books[rel];
}
/** Returns [{...cols, __row}] for populated rows. Strings trimmed, blanks -> null. */
function rows(rel, sheet) {
  const ws = book(rel).Sheets[sheet];
  if (!ws) throw new Error('missing sheet ' + sheet);
  const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, blankrows: false });
  if (!raw.length) return [];
  const head = raw[0].map(h => (h == null ? null : String(h).trim()));
  const out = [];
  for (let i = 1; i < raw.length; i++) {
    const o = { __row: i + 1 };
    head.forEach((h, c) => {
      if (!h) return;
      let v = raw[i][c];
      if (typeof v === 'string') { v = v.trim(); if (v === '') v = null; }
      o[h] = v === undefined ? null : v;
    });
    if (Object.keys(o).some(k => k !== '__row' && o[k] !== null)) out.push(o);
  }
  return out;
}
function rawRows(rel, sheet) {
  return XLSX.utils.sheet_to_json(book(rel).Sheets[sheet], { header: 1, defval: null, blankrows: false });
}
const src = (wb, sheet, row, id) => ({ workbook: path.basename(wb), sheet, row, id: id ?? null });
const A = (sheet, r, id) => src(WB_A, sheet, r.__row, id);
const B = (sheet, r, id) => src(WB_B, sheet, r.__row, id);
const C = (sheet, r, id) => src(WB_C, sheet, r.__row, id);

// ---------- parsers ----------
const num = v => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
};
const list = (v, sep = ',') => (v == null ? [] : String(v).split(sep).map(s => s.trim()).filter(Boolean));
const ids = (v, re) => (v == null ? [] : [...new Set(String(v).match(re) || [])]);
const json = v => { if (v == null) return null; try { return JSON.parse(v); } catch { return null; } };
const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const pad = n => String(n).padStart(2, '0');
function dateText(v) { // 'Dec 19, 2026' -> '2026-12-19'
  if (v == null) return null;
  const m = String(v).match(/^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),\s*(\d{4})$/);
  if (m && MONTHS[m[1]]) return `${m[3]}-${pad(MONTHS[m[1]])}-${pad(m[2])}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  return null;
}
function rupeesFromText(s) { // 'Rs 5,00,000' -> 500000
  const m = s && String(s).match(/Rs\s*([\d,]+)/g);
  return m ? m.map(x => Number(x.replace(/[^\d]/g, ''))) : [];
}

const meta = (extra = {}) => ({
  schemaVersion: '1.0.0',
  asOf: AS_OF,
  asOfNote: 'Fixed dataset "now": Thursday 10 Dec 2026 07:00 IST. Never use the system clock.',
  currency: 'INR',
  dataClass: 'synthetic',
  dataClassNote: 'All workbook data is synthetic (README). Competitor brand names are real; message content is SYNTHETIC except EML-007/SB07.',
  generatedBy: 'scripts/build-mocks.cjs',
  ...extra,
});
const write = (name, obj) => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(obj, null, 2) + '\n', 'utf8');
  console.log('wrote', name);
};

// ======================================================================
// brand.json
// ======================================================================
const S_PROFILE = '1.1 Company_Profile';
const profile = rows(WB_A, S_PROFILE).map(r => ({ key: r.item, value: r.detail, source: A(S_PROFILE, r, r.item) }));
const regionsRaw = rows(WB_A, '1.2 Regions_Stores');
const metrosRaw = rows(WB_A, '1.3 Metros');
const menu = rows(WB_A, '1.4 Menu_Pricing').map(r => {
  const prices = [];
  String(r.size_and_price_inr || '').replace(/([A-Za-z]+)\s+Rs\s*([\d,]+)/g, (_, s, p) => { prices.push({ size: s, priceInr: num(p) }); return ''; });
  return {
    id: r.item, name: r.item, category: r.category,
    priceText: r.size_and_price_inr, prices: prices.length ? prices : null,
    diet: r.diet, seasonality: r.seasonality, availability: r.availability,
    rewardEligibleRewardId: r.reward_eligible_id, marginTier: r.margin_tier,
    source: A('1.4 Menu_Pricing', r, r.item),
  };
});
const systems = rows(WB_A, '1.8 Systems').map(r => ({ capability: r.capability, system: r.system, notes: r.notes, source: A('1.8 Systems', r, r.capability) }));
const partners = rows(WB_A, '2.10 Partners').map(r => ({ partner: r.partner, role: r.role, relationship: r.relationship, notes: r.notes, source: A('2.10 Partners', r, r.partner) }));
const storesTotal = regionsRaw.reduce((s, r) => s + num(r.stores), 0);
const membersTotal = regionsRaw.reduce((s, r) => s + num(r.active_members), 0);
const readme = rawRows(WB_A, 'README').map(r => r[0]);
write('brand.json', {
  _meta: meta({ sourceSheets: [S_PROFILE, '1.4 Menu_Pricing', '1.8 Systems', '2.10 Partners', 'README'] }),
  brand: {
    id: 'ROAST_REPUBLIC', name: 'Roast Republic', legalName: 'Roast Republic Foods Private Limited (fictional)',
    fictional: true, loyaltyProgramId: 'PRG-REPUBLIC', loyaltyProgramName: 'Republic Club',
    storesTotal, activeMembersTotal: membersTotal,
    note: 'Totals are sums of 1.2 Regions_Stores (verified equal to 480 stores and 1,200,000 members).',
  },
  datasetNotice: { readmeLines: readme, source: src(WB_A, 'README', 1) },
  profile,
  menu,
  systems,
  partners,
  timeCriticalNotes: {
    note: 'Quoted from sources; evaluate against asOf in the logic layer.',
    items: partners.filter(p => /Dec|opt-in|delay|constraint|proposal/i.test(p.notes || '')).map(p => ({ partner: p.partner, text: p.notes, source: p.source })),
  },
});

// ======================================================================
// brandVoice.json
// ======================================================================
const bv = rows(WB_A, '1.5 Brand_Voice');
write('brandVoice.json', {
  _meta: meta({ sourceSheets: ['1.5 Brand_Voice'] }),
  entries: bv.map((r, i) => ({
    id: `BV-${pad(i + 1)}`, type: r.type, text: r.guidance_or_example, note: r.note,
    guardrailRefs: ids(r.note, /\bR\d{2}\b/g), source: A('1.5 Brand_Voice', r),
  })),
  note: 'Entry ids BV-nn are generated sequence ids (source has none); the source row is in `source.row`. Channel limits are entries with a channel-style `type`.',
});

// ======================================================================
// regionsMetros.json
// ======================================================================
write('regionsMetros.json', {
  _meta: meta({ sourceSheets: ['1.2 Regions_Stores', '1.3 Metros'] }),
  regions: regionsRaw.map(r => ({
    id: r.region_code, name: r.region, states: r.states, stores: num(r.stores),
    activeMembers: num(r.active_members), shareOfMembersPct: num(r.share_of_members_pct),
    membersPerStore: num(r.members_per_store), source: A('1.2 Regions_Stores', r, r.region_code),
  })),
  metros: metrosRaw.map(r => ({
    id: r.metro, name: r.metro, regionId: r.region_code, states: r.states, stores: num(r.stores),
    activeMembers: num(r.active_members), isNamedMetro: !/^Rest of/i.test(r.metro),
    source: A('1.3 Metros', r, r.metro),
  })),
  note: 'Metro id = metro name (source has no separate id). Named metros join to competitors.json seedAccounts by name.',
});

// ======================================================================
// segments.json
// ======================================================================
write('segments.json', {
  _meta: meta({ sourceSheets: ['1.6 Segments', '2.12 Sample_Members'] }),
  segments: rows(WB_A, '1.6 Segments').map(r => ({
    id: r.segment_id, name: r.name, definition: r.definition, members: num(r.members),
    optInPct: { push: num(r.push_optin_pct), email: num(r.email_optin_pct), sms: num(r.sms_optin_pct), whatsapp: num(r.whatsapp_optin_pct) },
    avgWeeklyVisits: num(r.avg_weekly_visits), avgTicketInr: num(r.avg_ticket_inr),
    primaryDaypart: r.primary_daypart, mobileOrderSharePct: num(r.mobile_order_share_pct),
    source: A('1.6 Segments', r, r.segment_id),
  })),
  sampleMembers: rows(WB_A, '2.12 Sample_Members').map(r => ({
    id: r.member_id, regionId: r.region_code, metroId: r.metro,
    optIn: { whatsapp: r.whatsapp_opt_in, sms: r.sms_opt_in, push: r.push_opt_in, email: null },
    pointBalance: num(r.point_balance), lastVisit: r.last_visit, visitsLast12m: num(r.visits_last_12m),
    pointsExpiring60d: num(r.points_expiring_60d), segmentIds: list(r.segments, '|'),
    source: A('2.12 Sample_Members', r, r.member_id),
  })),
  note: 'Segments overlap; S02+S03+S04 = S01. Sample member email consent is not in the source (null). M000108 is tagged S05 but not S01 (documented anomaly).',
});

// ======================================================================
// approvals.json
// ======================================================================
const orgRaw = rows(WB_A, '1.7 Org_Approvals');
const split = orgRaw.findIndex(r => r.team === 'Approval matrix');
const teams = orgRaw.slice(0, split), matrix = orgRaw.slice(split + 2); // skip title + sub-header
write('approvals.json', {
  _meta: meta({ sourceSheets: ['1.7 Org_Approvals'] }),
  teams: teams.map((r, i) => ({
    id: `TEAM-${pad(i + 1)}`, team: r.team, roleOrApprover: r.role_or_approver, responsibility: r.responsibility, size: r.size,
    source: A('1.7 Org_Approvals', r, r.team),
  })),
  approvalMatrix: matrix.map((r, i) => {
    const amounts = rupeesFromText(r.team);
    const t = r.team;
    let kind = 'special', minInr = null, maxInr = null;
    if (/^Under Rs/i.test(t)) { kind = 'spend_tier'; minInr = 0; maxInr = amounts[0]; }
    else if (/^Rs .* to Rs/i.test(t)) { kind = 'spend_tier'; minInr = amounts[0]; maxInr = amounts[1]; }
    else if (/^Over Rs/i.test(t)) { kind = 'spend_tier'; minInr = amounts[0]; maxInr = null; }
    return {
      id: `APR-${pad(i + 1)}`, kind, decision: r.team, approver: r.role_or_approver, turnaround: r.responsibility,
      minInr, maxInr, boundaryNote: kind === 'spend_tier' ? 'Source wording: "Under" / "Over" / "X to Y". Edge handling at exact boundaries is not stated; confirm.' : null,
      source: A('1.7 Org_Approvals', r),
    };
  }),
  note: 'Source sheet holds two tables; split at the "Approval matrix" row. In the matrix rows the source columns map as: team col = decision, role_or_approver col = approver, responsibility col = turnaround. Team and matrix ids are generated.',
});

// ======================================================================
// loyalty.json
// ======================================================================
const LO = '2.1 Loyalty_Overview';
const chanRows = rows(WB_A, '2.8 Channels_Comms');
write('loyalty.json', {
  _meta: meta({ sourceSheets: ['README', LO, '2.2 Member_Benefits', '2.3 Earn_Rules', '2.4 Burn_Catalog', '2.5 Expiry_Rules', '2.6 Economics', '2.7 Promo_Mechanics', '2.8 Channels_Comms', '2.9 Lifecycle_Journeys', '2.13 Terms', '3.1 Always_On'] }),
  program: { id: 'PRG-REPUBLIC', name: 'Republic Club', currency: 'RPT', tiers: false },
  rates: {
    pointsPer100Inr: 8, memberValuePerPointInr: 0.5, costToRoastRepublicPerPointInr: 0.2,
    blendedSendCostPer1000Inr: 350,
    source: 'README lines 7 and 13; 2.1 Loyalty_Overview. Values quoted from source text, not computed.',
  },
  overview: rows(WB_A, LO).map(r => ({ key: r.item, value: r.detail, source: A(LO, r, r.item) })),
  benefits: rows(WB_A, '2.2 Member_Benefits').map(r => ({ id: r.benefit_id, name: r.benefit, type: r.type, limit: r.limit, estimatedCostInr: num(r.estimated_cost_inr), source: A('2.2 Member_Benefits', r, r.benefit_id) })),
  earnRules: rows(WB_A, '2.3 Earn_Rules').map(r => ({ id: r.rule_id, uid: 'earn:' + r.rule_id, name: r.name, appliesTo: r.applies_to, formula: r.formula, value: r.value, cap: r.cap, stackable: r.stackable, notes: r.notes, source: A('2.3 Earn_Rules', r, r.rule_id) })),
  rewards: rows(WB_A, '2.4 Burn_Catalog').map(r => ({ id: r.reward_id, uid: 'reward:' + r.reward_id, name: r.reward_name, pointsCost: num(r.points_cost), faceValueInr: num(r.face_value_inr), estimatedCostToRoastRepublicInr: num(r.estimated_cost_to_roast_republic_inr), maxPerDay: r.max_per_day, notes: r.notes, source: A('2.4 Burn_Catalog', r, r.reward_id) })),
  expiryRules: rows(WB_A, '2.5 Expiry_Rules').map(r => ({ id: r.rule_id, uid: 'expiry:' + r.rule_id, rule: r.rule, detail: r.detail, source: A('2.5 Expiry_Rules', r, r.rule_id) })),
  economics: rows(WB_A, '2.6 Economics').map((r, i) => ({ id: `ECON-${pad(i + 1)}`, metric: r.metric, valueText: r.value, note: r.note, source: A('2.6 Economics', r) })),
  mechanics: rows(WB_A, '2.7 Promo_Mechanics').map(r => ({
    id: r.mechanic_id, uid: 'mechanic:' + r.mechanic_id, name: r.name, description: r.description,
    parameters: json(r.parameters_json), parametersRaw: r.parameters_json,
    linkedActionId: r.linked_action_id, ruleRefsRaw: r.rule_refs,
    earnRuleIds: ids(r.rule_refs, /\bE\d{2}\b/g), guardrailIds: ids(r.rule_refs, /\bR\d{2}\b/g),
    source: A('2.7 Promo_Mechanics', r, r.mechanic_id),
  })),
  channels: chanRows.map(r => ({
    id: String(r.channel).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), channel: r.channel, provider: r.provider,
    optInRule: r.opt_in_rule, frequencyRule: r.frequency_rule, allowedHoursIst: r.allowed_hours_ist,
    sendCostPer1000Inr: num(r.send_cost_per_1000_inr), avgOpenOrViewRatePct: num(r.avg_open_or_view_rate_pct),
    avgClickOrResponseRatePct: num(r.avg_click_or_response_rate_pct), notes: r.notes, source: A('2.8 Channels_Comms', r, r.channel),
  })),
  journeys: rows(WB_A, '2.9 Lifecycle_Journeys').map(r => ({ id: r.journey_id, name: r.name, trigger: r.trigger, sequence: r.sequence, incentive: r.incentive, successMeasure: r.success_measure, owner: r.owner, source: A('2.9 Lifecycle_Journeys', r, r.journey_id) })),
  terms: rows(WB_A, '2.13 Terms').map(r => ({ id: r.term_id, uid: 'term:' + r.term_id, summary: r.summary, source: A('2.13 Terms', r, r.term_id) })),
  alwaysOn: rows(WB_A, '3.1 Always_On').map(r => ({ id: r.program_id, name: r.name, audience: r.audience, mechanic: r.mechanic, channels: r.channels, timing: r.timing, scale: r.scale, annualCostEstimateText: r.annual_cost_estimate, source: A('3.1 Always_On', r, r.program_id) })),
  note: 'Namespaced uids avoid ID collisions (reward R01-R16 vs guardrail R01-R34; term T01-T13 vs trigger T01-T32). Economics values and always-on annual cost stay as source text (no numeric column exists).',
});

// ======================================================================
// guardrails.json
// ======================================================================
write('guardrails.json', {
  _meta: meta({ sourceSheets: ['2.14 Guardrails'] }),
  guardrails: rows(WB_A, '2.14 Guardrails').map(r => ({
    id: r.rule_id, uid: 'guardrail:' + r.rule_id, category: r.category, rule: r.rule, strength: r.strength,
    isHard: String(r.strength).toLowerCase() === 'hard', source: A('2.14 Guardrails', r, r.rule_id),
  })),
  evidenceTiers: {
    status: 'unavailable',
    note: 'Tier 1-4 are cited by R08 and triggers but are NOT defined in the data. Do not invent definitions. Assumption to confirm: a competitor own-channel message is Tier 1.',
    definitions: null,
  },
});

// ======================================================================
// budgets.json
// ======================================================================
write('budgets.json', {
  _meta: meta({ sourceSheets: ['2.15 Budget', '1.1 Company_Profile', '2.6 Economics'] }),
  reactivePool: rows(WB_A, '2.15 Budget').map(r => {
    const [y, m] = String(r.month).split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return {
      id: `BUD-${r.month}`, month: r.month, periodStart: `${r.month}-01`, periodEnd: `${r.month}-${pad(last)}`,
      pool: r.pool, budgetInr: num(r.budget_inr), committedInr: num(r.committed_inr), remainingInr: num(r.remaining_inr),
      remainingMatchesBudgetMinusCommitted: num(r.budget_inr) - num(r.committed_inr) === num(r.remaining_inr), note: r.note,
      source: A('2.15 Budget', r, r.month),
    };
  }),
  relatedFacts: profile.filter(p => /reactive/i.test(p.key + ' ' + p.value)).concat(
    rows(WB_A, '2.6 Economics').filter(r => /baseline|liability|margin|breakage|redemption/i.test(r.metric)).map(r => ({ key: r.metric, value: r.value, note: r.note, source: A('2.6 Economics', r) }))),
  note: 'Budget ids BUD-YYYY-MM are generated. Approval thresholds live in approvals.json.',
});

// ======================================================================
// campaignCalendar.json
// ======================================================================
write('campaignCalendar.json', {
  _meta: meta({ sourceSheets: ['3.2 Campaign_Calendar', 'README'] }),
  entries: rows(WB_A, '3.2 Campaign_Calendar').map(r => ({
    id: r.campaign_id, name: r.name, startDate: dateText(r.start), endDate: dateText(r.end), startText: r.start, endText: r.end,
    status: r.status, mechanicOrType: r.mechanic_or_type, audienceText: r.audience, segmentIds: ids(r.audience, /\bS\d{2}\b/g),
    channelsText: r.channels, notes: r.notes, guardrailRefs: ids(r.notes, /\bR\d{2}\b/g),
    confidential: /confidential/i.test(r.status || '') || /confidential/i.test(r.notes || ''),
    isConstraint: ['Constraint', 'Operational'].includes(r.status),
    source: A('3.2 Campaign_Calendar', r, r.campaign_id),
  })),
  keyDatesReadmeText: readme[14] ?? null,
  note: 'Dates parsed from "Mon D, YYYY" text. Confidential entries (price revision) must never reach generated copy (R17). CC-2612-06 does not exist in source.',
});

// ======================================================================
// campaignHistory.json
// ======================================================================
write('campaignHistory.json', {
  _meta: meta({ sourceSheets: ['3.3 Campaign_History'], dataClassNote: 'Recorded results inside the SYNTHETIC dataset. Treat as "historical (dataset)" values, not real-world measurements.' }),
  records: rows(WB_A, '3.3 Campaign_History').map(r => ({
    id: r.campaign_id, kind: r.campaign_id.startsWith('PP-') ? 'reactive_play' : 'baseline_promotion', type: r.type, name: r.name,
    startDate: r.start_date, endDate: r.end_date, actionId: r.action_id, segmentId: r.segment_id, regionScope: r.region_scope,
    audienceSize: num(r.audience_size), holdoutPct: num(r.holdout_pct), channels: list(r.channels), costInr: num(r.cost_inr),
    primaryKpi: r.primary_kpi, liftVsHoldoutPct: num(r.lift_vs_holdout_pct), incrementalRevenueInr: num(r.incremental_revenue_inr),
    revenuePerCostRupee: num(r.revenue_per_cost_rupee), signalToLaunchHours: num(r.signal_to_launch_hours),
    source: A('3.3 Campaign_History', r, r.campaign_id),
  })),
  note: 'Names do not match dates for many reactive plays (e.g. PP-037); use history for action performance only. Baseline rows have null cost/revenue by design. BP-2026-12-FG carries a lift value although still running.',
});

// ======================================================================
// creativeTemplates.json
// ======================================================================
write('creativeTemplates.json', {
  _meta: meta({ sourceSheets: ['3.4 Creative_Templates'] }),
  templates: rows(WB_A, '3.4 Creative_Templates').map(r => ({
    id: 'TPL-' + r.mechanic_or_action, refType: r.mechanic_or_action.startsWith('A') ? 'action' : 'mechanic', refId: r.mechanic_or_action,
    name: r.name, whatsappText: r.whatsapp_text_under_300, smsText: r.sms_text_under_160, pushBody: r.push_body, inAppCard: r.in_app_card,
    hasHardCodedDates: /\b\d{1,2}\s*(Dec|Jan|Feb)|Dec\s*\d|Jan\s*\d|\d{1,2}\s*se\s*\d{1,2}\s*Dec/i.test([r.whatsapp_text_under_300, r.sms_text_under_160, r.push_body, r.in_app_card].join(' ')),
    source: A('3.4 Creative_Templates', r, r.mechanic_or_action),
  })),
  note: 'Template ids TPL-<ref> are generated. No M06, A07, A08 template exists. SMS prefix "ROASTR:" differs from sender IDs in 1.8 (RSTREP, RSTRPC).',
});

// ======================================================================
// actions.json
// ======================================================================
const actionRows = rows(WB_A, '4.1 Action_Library');
function parseTriggers(t) {
  if (t == null) return { primary: [], alternatives: [] };
  const [p, a] = String(t).split(/\(alt:/i);
  return { primary: ids(p, /\bT\d{2}\b/g), alternatives: ids(a, /\bT\d{2}\b/g) };
}
write('actions.json', {
  _meta: meta({ sourceSheets: ['4.1 Action_Library', 'README', '2.8 Channels_Comms'] }),
  costModel: {
    formulaText: 'Cost = fixed cost + audience x send cost per 1,000 / 1,000 + audience x participation rate x reward cost per participant + media budget (A05 and A08 only). Use the midpoint of the participation range.',
    formula: 'fixedInr + audience * sendCostPer1000Inr / 1000 + audience * ((participationLowPct + participationHighPct) / 2 / 100) * rewardCostPerParticipantInr + mediaBudgetInr',
    participation: 'midpoint of low/high',
    mediaApplicableActions: ['A05', 'A08'],
    blendedSendCostPer1000Inr: 350,
    accuracyNote: 'Reproduces historical play costs about -11% to +23% for non-media actions (Step 1 check). Estimates only.',
    source: src(WB_A, 'README', 13),
  },
  actions: actionRows.map(r => {
    const t = parseTriggers(r.triggers);
    return {
      id: r.action_id, uid: 'action:' + r.action_id, name: r.name, category: r.category, description: r.description, whenToUse: r.when_to_use,
      triggerIds: { primary: t.primary, alternatives: t.alternatives }, triggersRaw: r.triggers,
      eligibleSegmentIds: ids(r.eligible_segments, /\bS\d{2}\b/g), eligibleSegmentsText: r.eligible_segments,
      channels: r.channels === 'None' ? [] : list(r.channels),
      minLeadTimeHours: num(r.min_lead_time_hours), typicalDurationDays: num(r.typical_duration_days), costModelText: r.cost_model,
      cost: {
        fixedInr: num(r.fixed_cost_inr), sendCostPer1000Inr: num(r.send_cost_per_1000_inr), rewardCostPerParticipantInr: num(r.reward_cost_per_participant_inr),
        participationLowPct: num(r.participation_low_pct), participationHighPct: num(r.participation_high_pct),
        mediaBudgetLowInr: num(r.media_budget_low_inr), mediaBudgetHighInr: num(r.media_budget_high_inr),
      },
      legalReviewRequired: String(r.legal_review_required).toLowerCase() === 'yes',
      restrictionsText: r.restrictions, guardrailRefs: ids(r.restrictions, /\bR\d{2}\b/g), earnRuleRefs: ids(r.restrictions, /\bE\d{2}\b/g),
      primaryKpi: r.primary_kpi,
      history: { pastPlaysN: num(r.past_plays_n), liftP25Pct: num(r.lift_p25_pct), liftMedianPct: num(r.lift_median_pct), liftP75Pct: num(r.lift_p75_pct) },
      example: r.example, mainRisk: r.main_risk,
      source: A('4.1 Action_Library', r, r.action_id),
    };
  }),
  note: 'A00 = do nothing; A17 = hold and escalate. Null lift = not in source. n < 5 past plays should show a small-sample warning.',
});

// ======================================================================
// triggers.json
// ======================================================================
write('triggers.json', {
  _meta: meta({ sourceSheets: ['4.2 Triggers'] }),
  triggers: rows(WB_A, '4.2 Triggers').map(r => ({
    id: r.trigger_id, uid: 'trigger:' + r.trigger_id, name: r.name, signalFamily: r.signal_family,
    channelsThatCanRaiseIt: list(r.channels_that_can_raise_it), conditionText: r.condition_text,
    condition: json(r.condition_json), conditionRaw: r.condition_json,
    minEvidenceText: r.min_evidence, defaultActionId: r.default_action_id, alternativeActionId: r.alternative_action_id,
    defaultAudienceText: r.default_audience, defaultAudienceSegmentIds: ids(r.default_audience, /\bS\d{2}\b/g),
    cooldownDays: num(r.cooldown_days), checksBeforeRecommending: r.checks_before_recommending,
    blockedByGuardrailIds: ids(r.blocked_if, /\bR\d{2}\b/g), notes: r.notes,
    source: A('4.2 Triggers', r, r.trigger_id),
  })),
  evaluability: {
    note: 'No data supplied for these in the workbooks; the UI must show "cannot evaluate: no data supplied" rather than a score.',
    noDataTriggerIds: ['T05', 'T07', 'T10', 'T12', 'T15', 'T24', 'T25'],
    basis: 'Step 1 data-inventory section 8 gaps 1-3 (weather feed, trend, own-data time series, support/social-listening feeds). T09 is only roughly evaluable via S16 size.',
  },
});

// ======================================================================
// competitors.json
// ======================================================================
const BRAND_CODE = { 'Starbucks India': 'SB', 'Third Wave Coffee': 'TW', 'Chaayos': 'CH', 'Chai Sutta Bar': 'CS', 'Cafe Coffee Day': 'CC', 'Zepto Cafe': 'ZC', 'Chai Point': 'CP' };
const normBrand = b => String(b).replace(/\s*\(.*?\)\s*/g, '').trim();
const progRows = rows(WB_B, '2_Loyalty_Programs');
const seedRows = rows(WB_C, 'Seed_Accounts');
const seedAccounts = seedRows.map(r => ({
  id: r.seed_id, metroId: r.metro, regionId: r.region_code, brandsAvailable: list(r.brands_available_in_this_metro),
  brandIdsAvailable: list(r.brands_available_in_this_metro).map(b => BRAND_CODE[normBrand(b)]),
  source: C('Seed_Accounts', r, r.seed_id),
}));
write('competitors.json', {
  _meta: meta({ sourceSheets: ['1_Brands', '2_Loyalty_Programs', 'Seed_Accounts'], dataClassNote: 'Brand profile text is reference information with many unconfirmed ("confirm"/"verify") caveats; see `unverifiedFlag`.' }),
  brands: rows(WB_B, '1_Brands').map(r => {
    const key = normBrand(r.brand);
    const prog = progRows.find(p => normBrand(p.brand) === key);
    const code = BRAND_CODE[key];
    const text = [r.legal_entity_or_operator, r.footprint_reported, r.loyalty_program].join(' ');
    return {
      id: code, idDerived: code === 'CP', name: key, nameInSource: r.brand, isOptional: /optional/i.test(r.brand),
      hasSignals: code !== 'CP',
      legalEntityOrOperator: r.legal_entity_or_operator, positioning: r.positioning, footprintReported: r.footprint_reported,
      loyaltyProgramText: r.loyalty_program, website: r.website, mobileApp: r.mobile_app,
      loyaltyProgram: prog ? { name: /^Not confirmed/i.test(prog.program_name) ? null : prog.program_name, status: /^Not confirmed/i.test(prog.program_name) ? 'unconfirmed' : /reported/i.test(prog.program_name) ? 'reported' : 'listed', rawText: prog.program_name, source: B('2_Loyalty_Programs', prog, key) } : null,
      unverifiedFlag: /confirm|verify/i.test(text),
      source: B('1_Brands', r, key),
    };
  }),
  seedAccounts,
  note: 'Brand ids are the offer_id prefixes (SB, TW, CH, CS, CC, ZC) used in signals. "CP" for Chai Point is a generated id (source has none); Chai Point has no signals.',
});

// ======================================================================
// signals.json  (66 messages)
// ======================================================================
const brandCodeFromOffer = o => (o ? o.slice(0, 2) : null);
const sig = [];
for (const r of rows(WB_C, 'Emails')) sig.push({
  id: r.email_id, channel: 'email', receivedAt: r.received_at, brandId: brandCodeFromOffer(r.offer_id), brandName: r.brand,
  sender: { name: r.sender_name, address: r.sender_address },
  content: { subject: r.subject, preheader: r.preheader, bodyText: r.body_text, callToAction: r.call_to_action },
  language: r.language, receivedInSeedMetros: list(r.received_in_seed_metros), offerId: r.offer_id,
  provenance: r.provenance, posterId: r.related_poster_id, source: C('Emails', r, r.email_id),
});
for (const r of rows(WB_C, 'SMS')) sig.push({
  id: r.sms_id, channel: 'sms', receivedAt: r.received_at, brandId: brandCodeFromOffer(r.offer_id), brandName: r.brand,
  sender: { header: r.sender_header, dltTemplateId: r.dlt_template_id != null ? String(r.dlt_template_id) : null },
  content: { messageText: r.message_text, characters: num(r.characters) },
  language: r.language, receivedInSeedMetros: list(r.received_in_seed_metros), offerId: r.offer_id,
  provenance: r.provenance, posterId: r.related_poster_id, source: C('SMS', r, r.sms_id),
});
for (const r of rows(WB_C, 'WhatsApp')) sig.push({
  id: r.whatsapp_id, channel: 'whatsapp', receivedAt: r.received_at, brandId: brandCodeFromOffer(r.offer_id), brandName: r.brand,
  sender: { businessProfile: r.business_profile, templateCategory: r.template_category },
  content: { messageText: r.message_text, buttons: list(r.buttons, '|'), buttonsRaw: r.buttons },
  language: r.language, receivedInSeedMetros: list(r.received_in_seed_metros), offerId: r.offer_id,
  provenance: r.provenance, posterId: r.related_poster_id, source: C('WhatsApp', r, r.whatsapp_id),
});
sig.forEach(s => { s.dataClass = s.provenance === 'REAL' ? 'real' : 'synthetic'; });
sig.sort((a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id));
const emptySheets = ['Social_Posts', 'Posters', 'Influencer_Posts', 'Blog_Posts'].map(s => ({ sheet: s, records: rows(WB_C, s).length, status: 'no_data_supplied' }));
write('signals.json', {
  _meta: meta({ sourceSheets: ['Emails', 'SMS', 'WhatsApp'], dataClassNote: 'provenance preserved per message: 65 SYNTHETIC, 1 REAL (EML-007). receivedAt is receipt time on a seed account, not proven send time.' }),
  signals: sig,
  unavailableSources: emptySheets,
  note: 'All 66 original messages are kept in full. Group by offerId (offers.json), never by text. Time zone +05:30 preserved.',
});

// ======================================================================
// offers.json (31) and posters.json (14)
// ======================================================================
// Curated per-offer summary taken from reading the message text (Step 1 section 4). Years are inferred
// from Dec/Jan/Feb relative to the dataset as-of date. Tuple: [summary, from, to, isTeaser, note]
const CAT = {
  SB01: ['2X Stars, app payment', '2026-12-24', '2026-12-24'],
  SB02: ['Bonus 100 Stars on Rs 2,000+ e-gift cards, limit 2', '2026-12-14', '2026-12-23'],
  SB03: ['Festive menu', null, '2027-01-05'],
  SB04: ['Streak: 5 visits for 150 bonus Stars (opt-in, min Rs 150)', '2027-01-04', '2027-01-17'],
  SB05: ['Double Stars Day', '2027-01-26', '2027-01-26', true],
  SB06: ['2X Stars for two', '2027-02-13', '2027-02-14', true],
  SB07: ['Complimentary customisations every Monday', null, null, false, 'recurring (Mondays)'],
  TW01: ['Winter menu', null, null],
  TW02: ['Christmas Gift Box Rs 1,499', null, '2026-12-24'],
  TW03: ['Rs 100 off app orders above Rs 499', '2026-12-21', '2026-12-27'],
  TW04: ['Open to 1am, free cookie with 2 drinks', '2026-12-31', '2026-12-31'],
  TW05: ["Valentine's drinks from Rs 305", '2027-02-12', null, true],
  CH01: ['Buy 2 chai get 1 free (app)', '2026-12-21', '2026-12-27'],
  CH02: ['Winter chai hamper Rs 999', null, null],
  CH03: ['NYE party combo for 4, Rs 699', '2026-12-31', '2026-12-31'],
  CH04: ['Lohri chai + gajak Rs 199', '2027-01-13', '2027-01-13', true],
  CH05: ['Republic Day flat 15% off app orders above Rs 399', '2027-01-25', '2027-01-26', true],
  CS01: ['Kulhad chai + snack Rs 99, weekdays', '2026-12-07', '2027-01-31'],
  CS02: ['Party pack 10 kulhad chai Rs 499', '2026-12-21', '2026-12-25'],
  CS03: ['Lohri bonfire combo Rs 299', '2027-01-13', '2027-01-13', true],
  CS04: ['Free snack with 2 kulhad chai', '2026-12-31', '2026-12-31'],
  CS05: ['Chai for two Rs 149', '2027-02-13', '2027-02-14', true],
  CC01: ['2X Beans, app payment', '2026-12-19', '2026-12-20'],
  CC02: ['Rs 2,000 e-gift card, 250 bonus Beans, limit 2', null, '2026-12-24'],
  CC03: ['3X Beans, app payment, max 300', '2026-12-31', '2026-12-31', false, '6pm to midnight'],
  CC04: ['Republic Day combo Rs 199', '2027-01-25', '2027-01-26', true],
  CC05: ['Couple combo Rs 499 + 2X Beans for two', '2027-02-13', '2027-02-14', true],
  ZC01: ['Free delivery for Zepto Pass, orders above Rs 149', '2026-12-21', '2026-12-27'],
  ZC03: ['No surge fee, open to 1am', '2026-12-31', '2026-12-31', false, '8pm to midnight'],
  ZC04: ['Winter combo, Vietnamese cold coffee + samosa Rs 129', null, null],
  ZC05: ["Valentine's cafe and gift bundle", '2027-02-12', '2027-02-14', true],
};
const seedOrder = seedAccounts.map(s => s.metroId);
const byOffer = {};
sig.forEach(s => (byOffer[s.offerId] ||= []).push(s));
const brandNameByCode = Object.fromEntries(Object.entries(BRAND_CODE).map(([k, v]) => [v, k]));
const offers = Object.keys(byOffer).sort().map(id => {
  const ms = byOffer[id];
  const times = ms.map(m => m.receivedAt).sort();
  const posterIds = [...new Set(ms.map(m => m.posterId).filter(Boolean))];
  const metros = seedOrder.filter(m => ms.some(x => x.receivedInSeedMetros.includes(m)));
  const c = CAT[id] || [];
  const regionIds = [...new Set(metros.map(m => seedAccounts.find(s => s.metroId === m).regionId))];
  return {
    id, brandId: id.slice(0, 2), brandName: brandNameByCode[id.slice(0, 2)],
    summary: c[0] ?? null, isTeaser: !!c[3],
    validity: {
      from: c[1] ?? null, to: c[2] ?? null,
      recurrence: c[4] && /recurring/.test(c[4]) ? c[4] : null,
      timeOfDayNote: c[4] && !/recurring/.test(c[4]) ? c[4] : null,
      basis: 'message_text', yearInferred: true,
      note: 'Curated from message text; null = not stated. Teaser = final terms announced later.',
    },
    curation: 'manual_summary_from_message_text',
    channels: [...new Set(ms.map(m => m.channel))],
    messageCount: ms.length,
    evidence: ms.map(m => ({ signalId: m.id, channel: m.channel, receivedAt: m.receivedAt, language: m.language, provenance: m.provenance })),
    evidenceByChannel: {
      email: ms.filter(m => m.channel === 'email').map(m => m.id),
      sms: ms.filter(m => m.channel === 'sms').map(m => m.id),
      whatsapp: ms.filter(m => m.channel === 'whatsapp').map(m => m.id),
    },
    languages: [...new Set(ms.map(m => m.language))],
    observedMetroIds: metros, observedRegionIds: regionIds,
    firstSeenAt: times[0], lastSeenAt: times[times.length - 1],
    posterId: posterIds[0] ?? null,
    provenance: [...new Set(ms.map(m => m.provenance))],
    dataClass: ms.some(m => m.provenance === 'REAL') ? 'mixed_contains_real' : 'synthetic',
    evidenceTier: { value: null, status: 'unavailable', assumption: 'Own-channel receipt assumed Tier 1; unconfirmed, tiers undefined in source.' },
    source: { sheets: ['Emails', 'SMS', 'WhatsApp'], offerId: id },
  };
});
write('offers.json', {
  _meta: meta({ sourceSheets: ['Emails', 'SMS', 'WhatsApp'], dataClassNote: 'Offers are DERIVED by grouping messages on offer_id. Every message remains in signals.json and is listed in `evidence`.' }),
  offers,
  note: 'Dedupe key = offer_id. ZC02 does not exist (sequence gap). Summary and window are curated readings of message text; verify against signals when in doubt.',
});

const POSTERS = [
  ['PST-01', 'SB01', 'Double Stars on Christmas Eve', 'Dec 24 only, pay with app, 2X', 1800, 1200, false],
  ['PST-02', 'SB04', 'Stars Streak for 2027', 'Jan 4-17, 5 visits, 150 bonus Stars, opt in', 1400, 1800, false],
  ['PST-03', 'SB05', 'Double Stars on Republic Day', 'Jan 26, save the date', 1400, 1800, true],
  ['PST-04', 'SB06', '2X Stars for Two', 'Feb 13-14, save the date', 1400, 1800, false],
  ['PST-05', 'CC01', '2X Beans This Weekend', 'Dec 19-20, pay through app', 1800, 1200, false],
  ['PST-06', 'CC03', '3X Beans Tonight', 'Dec 31, 6pm-midnight, max 300', 1400, 1800, true],
  ['PST-07', 'CC05', 'Couple Combo', 'Rs 499, 2X Beans for two, Feb 13-14', 1400, 1800, false],
  ['PST-08', 'TW02', 'The Christmas Gift Box', 'Rs 1,499, till Dec 24', 1400, 1800, false],
  ['PST-09', 'TW03', 'Rs 100 Off App Orders', 'Above Rs 499, Dec 21-27', 1800, 1200, false],
  ['PST-10', 'CH01', 'Buy 2 Chai Get 1 Free', 'Dec 21-27, app only', 1400, 1800, false],
  ['PST-11', 'CH04', 'Lohri Chai + Gajak', 'Rs 199, Wed Jan 13, save the date', 1400, 1800, true],
  ['PST-12', 'CS02', 'Party Pack 10 Kulhad Chai', 'Rs 499, Dec 21-25', 1400, 1800, false],
  ['PST-13', 'ZC01', 'Free Delivery on Cafe Orders', 'Zepto Pass, above Rs 149, Dec 21-27', 1400, 1800, false],
  ['PST-14', 'ZC03', 'No Surge Fee on NYE', 'Dec 31, 8pm-midnight', 1800, 1200, false],
];
write('posters.json', {
  _meta: meta({ sourceSheets: ['Posters (empty)', 'Emails', 'SMS', 'WhatsApp'], dataClassNote: 'Posters sheet is empty. Metadata below was transcribed visually from the 14 images (Step 1 section 5) and linked via related_poster_id. Each image carries a "SYNTHETIC SAMPLE" overlay.' }),
  posters: POSTERS.map(([id, offerId, headline, keyTerms, w, h, hindi]) => {
    const ms = (byOffer[offerId] || []).filter(m => m.posterId === id);
    return {
      id, offerId, brandId: offerId.slice(0, 2), brandName: brandNameByCode[offerId.slice(0, 2)],
      fileName: `${id}_photo.jpg`, sourcePath: `reference-data/${POSTER_DIR}/${id}_photo.jpg`,
      widthPx: w, heightPx: h, orientation: w > h ? 'landscape' : 'portrait',
      headline, keyTerms, hasHindiLine: hindi, altText: `${headline}. ${keyTerms}. Synthetic sample poster.`,
      sceneType: 'staged_photo_of_poster', syntheticOverlay: 'SYNTHETIC SAMPLE', provenance: 'SYNTHETIC',
      linkedSignalIds: ms.map(m => m.id),
      metadataBasis: 'visual_transcription', finePrintLegible: w <= h,
      source: { image: `${id}_photo.jpg`, via: 'related_poster_id on messages' },
    };
  }),
  note: 'Image files are not copied here. Copy to public/ when the app is scaffolded. Landscape images have small poster areas; rely on message text for terms.',
});

// ======================================================================
// references.json
// ======================================================================
write('references.json', {
  _meta: meta({ sourceSheets: ['Real_References'], dataClass: 'real_reference', dataClassNote: 'Publicly reported facts with URLs, as supplied. Context only, not signal evidence. Some undated; verify before relying on them.' }),
  references: rows(WB_C, 'Real_References').map(r => ({
    id: r.ref_id, brandName: r.brand, brandId: BRAND_CODE[normBrand(r.brand)] ?? null, statement: r.what_is_publicly_reported,
    dateOrBasis: r.date_or_basis, sourceUrl: r.source_url, howItIsUsed: r.how_it_is_used, dataClass: 'real_reference',
    undated: /not stated/i.test(r.date_or_basis || ''), source: C('Real_References', r, r.ref_id),
  })),
});

// ======================================================================
// feedback.json  (demo only)
// ======================================================================
write('feedback.json', {
  _meta: meta({ dataClass: 'demo_simulated', dataClassNote: 'DEMO ONLY. No real campaign outcomes. Entries are illustrative UI states for the LEARN screen and carry no metrics.' }),
  label: 'SIMULATED DEMO FEEDBACK - NOT MEASURED',
  records: [
    { id: 'DEMO-FB-001', simulated: true, kind: 'reviewer_note', refType: 'offer', refId: 'CC01', note: 'Demo: reviewer marked this offer as overlapping Double Points Weekend (CC-2612-03).', metrics: null },
    { id: 'DEMO-FB-002', simulated: true, kind: 'reviewer_note', refType: 'offer', refId: 'SB01', note: 'Demo: reviewer flagged capacity guard window (CC-2612-04).', metrics: null },
    { id: 'DEMO-FB-003', simulated: true, kind: 'reviewer_note', refType: 'action', refId: 'A15', note: 'Demo: reviewer noted lead time exceeds time left to opt-in close.', metrics: null },
  ],
  outcomes: [],
  outcomesNote: 'Intentionally empty: outcome measurement for new plays does not exist in the dataset.',
});
console.log('done');
