/** Validates src/mocks/*.json: syntax, counts, identifier consistency. Run: node scripts/validate-mocks.cjs */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'src', 'mocks');
const errs = [];
const ok = [];
const check = (cond, msg) => (cond ? ok.push(msg) : errs.push('FAIL: ' + msg));
const L = {};
for (const f of fs.readdirSync(DIR).filter(f => f.endsWith('.json'))) {
  try { L[f.replace('.json', '')] = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); ok.push('parse ' + f); }
  catch (e) { errs.push(`FAIL: invalid JSON ${f}: ${e.message}`); }
}
const need = ['brand', 'brandVoice', 'regionsMetros', 'segments', 'approvals', 'loyalty', 'guardrails', 'budgets', 'campaignCalendar', 'campaignHistory', 'creativeTemplates', 'actions', 'triggers', 'competitors', 'signals', 'offers', 'posters', 'references', 'feedback'];
need.forEach(n => check(L[n], 'file present: ' + n));
if (errs.length) { console.log(errs.join('\n')); process.exit(1); }

const dupes = (arr, key) => { const s = new Set(); const d = []; arr.forEach(x => { const k = x[key]; if (s.has(k)) d.push(k); s.add(k); }); return d; };
const set = (arr, key = 'id') => new Set(arr.map(x => x[key]));

// _meta everywhere
need.forEach(n => check(L[n]._meta && L[n]._meta.asOf === '2026-12-10T07:00:00+05:30' && L[n]._meta.currency === 'INR', `_meta asOf/currency in ${n}`));

// counts vs Step 1 inventory
const cnt = (name, arr, n) => check(arr.length === n, `${name} count ${arr.length} == ${n}`);
cnt('segments', L.segments.segments, 16);
cnt('sampleMembers', L.segments.sampleMembers, 10);
cnt('regions', L.regionsMetros.regions, 4);
cnt('metros', L.regionsMetros.metros, 12);
cnt('guardrails', L.guardrails.guardrails, 34);
cnt('actions', L.actions.actions, 18);
cnt('triggers', L.triggers.triggers, 32);
cnt('history', L.campaignHistory.records, 69);
cnt('calendar', L.campaignCalendar.entries, 18);
cnt('templates', L.creativeTemplates.templates, 12);
cnt('teams', L.approvals.teams, 13);
cnt('approvalMatrix', L.approvals.approvalMatrix, 8);
cnt('budget months', L.budgets.reactivePool, 3);
cnt('rewards', L.loyalty.rewards, 16);
cnt('earnRules', L.loyalty.earnRules, 18);
cnt('mechanics', L.loyalty.mechanics, 11);
cnt('terms', L.loyalty.terms, 13);
cnt('brands', L.competitors.brands, 7);
cnt('seedAccounts', L.competitors.seedAccounts, 8);
cnt('signals', L.signals.signals, 66);
cnt('offers', L.offers.offers, 31);
cnt('posters', L.posters.posters, 14);
cnt('references', L.references.references, 13);
cnt('brandVoice', L.brandVoice.entries, 19);

// uniqueness
for (const [n, arr] of [['segments', L.segments.segments], ['guardrails', L.guardrails.guardrails], ['actions', L.actions.actions], ['triggers', L.triggers.triggers], ['history', L.campaignHistory.records], ['signals', L.signals.signals], ['offers', L.offers.offers], ['posters', L.posters.posters], ['rewards', L.loyalty.rewards], ['mechanics', L.loyalty.mechanics], ['uid actions', L.actions.actions]]) {
  const key = n === 'uid actions' ? 'uid' : 'id';
  check(dupes(arr, key).length === 0, `unique ${key} in ${n}`);
}

// derived sums
check(L.brand.brand.storesTotal === 480, 'stores total 480');
check(L.brand.brand.activeMembersTotal === 1200000, 'members total 1,200,000');
const segs = Object.fromEntries(L.segments.segments.map(s => [s.id, s.members]));
check(segs.S02 + segs.S03 + segs.S04 === segs.S01, 'S02+S03+S04 == S01');
check(L.regionsMetros.metros.reduce((a, m) => a + m.stores, 0) === 480, 'metro stores sum 480');
L.budgets.reactivePool.forEach(b => check(b.remainingMatchesBudgetMinusCommitted, `budget ${b.month} remaining = budget - committed`));

// FK: regions, metros
const regionIds = set(L.regionsMetros.regions);
L.regionsMetros.metros.forEach(m => check(regionIds.has(m.regionId), `metro ${m.id} region`));
const metroIds = set(L.regionsMetros.metros);
L.competitors.seedAccounts.forEach(s => { check(regionIds.has(s.regionId), `seed ${s.id} region`); check(metroIds.has(s.metroId), `seed ${s.id} metro`); });
L.segments.sampleMembers.forEach(m => { check(regionIds.has(m.regionId), `member ${m.id} region`); check(metroIds.has(m.metroId), `member ${m.id} metro`); m.segmentIds.forEach(s => check(segs[s] !== undefined, `member ${m.id} segment ${s}`)); });

// FK: actions / triggers
const actionIds = set(L.actions.actions), triggerIds = set(L.triggers.triggers), guardIds = set(L.guardrails.guardrails), segIds = set(L.segments.segments), rewardIds = set(L.loyalty.rewards), earnIds = set(L.loyalty.earnRules), mechIds = set(L.loyalty.mechanics);
L.triggers.triggers.forEach(t => {
  check(actionIds.has(t.defaultActionId), `trigger ${t.id} default action`);
  check(t.alternativeActionId == null || actionIds.has(t.alternativeActionId), `trigger ${t.id} alt action`);
  t.blockedByGuardrailIds.forEach(g => check(guardIds.has(g), `trigger ${t.id} guardrail ${g}`));
  t.defaultAudienceSegmentIds.forEach(s => check(segIds.has(s), `trigger ${t.id} segment ${s}`));
  check(t.condition !== null, `trigger ${t.id} condition_json parsed`);
});
L.actions.actions.forEach(a => {
  [...a.triggerIds.primary, ...a.triggerIds.alternatives].forEach(t => check(triggerIds.has(t), `action ${a.id} trigger ${t}`));
  a.guardrailRefs.forEach(g => check(guardIds.has(g), `action ${a.id} guardrail ${g}`));
  a.earnRuleRefs.forEach(e => check(earnIds.has(e), `action ${a.id} earn ${e}`));
  a.eligibleSegmentIds.forEach(s => check(segIds.has(s), `action ${a.id} segment ${s}`));
});
// trigger <-> action text consistency
L.triggers.triggers.forEach(t => {
  check(L.actions.actions.find(a => a.id === t.defaultActionId).triggerIds.primary.includes(t.id), `trigger ${t.id} listed as primary in ${t.defaultActionId}`);
  if (t.alternativeActionId) check(L.actions.actions.find(a => a.id === t.alternativeActionId).triggerIds.alternatives.includes(t.id), `trigger ${t.id} listed as alt in ${t.alternativeActionId}`);
});
// history vs action library
const hist = L.campaignHistory.records;
hist.forEach(h => { if (h.actionId) check(actionIds.has(h.actionId), `history ${h.id} action`); if (h.segmentId) check(segIds.has(h.segmentId), `history ${h.id} segment`); });
check(hist.filter(h => h.kind === 'reactive_play').length === 55 && hist.filter(h => h.kind === 'baseline_promotion').length === 14, 'history 55 plays + 14 baselines');
L.actions.actions.forEach(a => check(hist.filter(h => h.actionId === a.id).length === a.history.pastPlaysN, `action ${a.id} past_plays_n == history rows`));
hist.filter(h => h.costInr != null).forEach(h => check(Math.abs(h.incrementalRevenueInr / h.costInr - h.revenuePerCostRupee) < 0.06, `history ${h.id} ROI consistent`));
// mechanics, templates, menu
L.loyalty.mechanics.forEach(m => { check(m.linkedActionId == null || actionIds.has(m.linkedActionId), `mechanic ${m.id} action`); m.guardrailIds.forEach(g => check(guardIds.has(g), `mechanic ${m.id} guardrail ${g}`)); m.earnRuleIds.forEach(e => check(earnIds.has(e), `mechanic ${m.id} earn ${e}`)); check(m.parameters !== null, `mechanic ${m.id} parameters parsed`); });
L.creativeTemplates.templates.forEach(t => check(t.refType === 'action' ? actionIds.has(t.refId) : mechIds.has(t.refId), `template ${t.id} ref`));
L.brand.menu.forEach(i => check(i.rewardEligibleRewardId == null || rewardIds.has(i.rewardEligibleRewardId), `menu ${i.id} reward`));
L.brandVoice.entries.forEach(e => e.guardrailRefs.forEach(g => check(guardIds.has(g), `brandVoice ${e.id} guardrail ${g}`)));
L.campaignCalendar.entries.forEach(e => { e.guardrailRefs.forEach(g => check(guardIds.has(g), `calendar ${e.id} guardrail ${g}`)); e.segmentIds.forEach(s => check(segIds.has(s), `calendar ${e.id} segment ${s}`)); check(e.startDate && e.endDate, `calendar ${e.id} dates parsed`); });
// approvals tiers
const tiers = L.approvals.approvalMatrix.filter(a => a.kind === 'spend_tier');
check(tiers.length === 3 && tiers[0].maxInr === 500000 && tiers[1].minInr === 500000 && tiers[1].maxInr === 2500000 && tiers[2].minInr === 2500000, 'approval spend tiers parsed (5L, 25L)');

// signals / offers / posters consistency
const sigs = L.signals.signals, offers = L.offers.offers, posters = L.posters.posters;
const brandIds = set(L.competitors.brands);
const offerIds = set(offers), posterIds = set(posters), sigIds = set(sigs);
check(sigs.filter(s => s.channel === 'email').length === 29 && sigs.filter(s => s.channel === 'sms').length === 23 && sigs.filter(s => s.channel === 'whatsapp').length === 14, 'signals 29/23/14 by channel');
check(sigs.filter(s => s.provenance === 'REAL').length === 1 && sigs.find(s => s.id === 'EML-007').provenance === 'REAL', 'only EML-007 is REAL');
sigs.forEach(s => {
  check(offerIds.has(s.offerId), `signal ${s.id} offer ${s.offerId}`);
  check(brandIds.has(s.brandId), `signal ${s.id} brand ${s.brandId}`);
  check(s.posterId == null || posterIds.has(s.posterId), `signal ${s.id} poster`);
  s.receivedInSeedMetros.forEach(m => check(metroIds.has(m), `signal ${s.id} metro ${m}`));
  check(new Date(s.receivedAt) < new Date('2026-12-10T07:00:00+05:30'), `signal ${s.id} before as-of`);
  const seed = L.competitors.seedAccounts;
  s.receivedInSeedMetros.forEach(m => check(seed.find(x => x.metroId === m).brandIdsAvailable.includes(s.brandId), `signal ${s.id} brand available in ${m}`));
});
// each signal exactly once in an offer
const seen = {};
offers.forEach(o => {
  check(o.evidence.length === o.messageCount, `offer ${o.id} evidence count`);
  const flat = [...o.evidenceByChannel.email, ...o.evidenceByChannel.sms, ...o.evidenceByChannel.whatsapp];
  check(flat.length === o.evidence.length, `offer ${o.id} evidenceByChannel complete`);
  o.evidence.forEach(e => { seen[e.signalId] = (seen[e.signalId] || 0) + 1; check(sigIds.has(e.signalId), `offer ${o.id} evidence ${e.signalId} exists`); check(sigs.find(s => s.id === e.signalId).offerId === o.id, `offer ${o.id} evidence ${e.signalId} offerId matches`); });
  check(o.posterId == null || posterIds.has(o.posterId), `offer ${o.id} poster`);
  check(brandIds.has(o.brandId), `offer ${o.id} brand`);
  check(!o.validity.from || !o.validity.to || o.validity.from <= o.validity.to, `offer ${o.id} validity order`);
});
check(sigs.every(s => seen[s.id] === 1), 'every signal attached to exactly one offer (no evidence lost)');
check(offers.filter(o => o.messageCount >= 2).length === 22 && offers.filter(o => o.channels.length === 3).length === 11 && offers.filter(o => o.messageCount === 1).length === 9, 'offers: 22 multi-message, 11 on all 3 channels, 9 single');
posters.forEach(p => {
  const file = path.join(ROOT, p.sourcePath);
  check(fs.existsSync(file), `poster file exists ${p.id}`);
  check(offerIds.has(p.offerId), `poster ${p.id} offer`);
  check(offers.find(o => o.id === p.offerId).posterId === p.id, `poster ${p.id} <-> offer ${p.offerId} reciprocal`);
  check(p.linkedSignalIds.length > 0, `poster ${p.id} has linked signals`);
  check(p.linkedSignalIds.every(id => sigs.find(s => s.id === id).posterId === p.id), `poster ${p.id} signals agree`);
});
check(posters.reduce((a, p) => a + p.linkedSignalIds.length, 0) === 38, 'posters link 38 messages');
check(L.offers.offers.filter(o => o.posterId).length === 14, '14 offers have posters');
// competitors
L.competitors.brands.forEach(b => check(b.hasSignals === offers.some(o => o.brandId === b.id), `brand ${b.id} hasSignals consistent`));
L.references.references.forEach(r => check(r.brandId === null || brandIds.has(r.brandId), `reference ${r.id} brand`));
// feedback
L.feedback.records.forEach(f => { check(f.simulated === true && f.metrics === null, `feedback ${f.id} labelled simulated, no metrics`); const pool = f.refType === 'offer' ? offerIds : actionIds; check(pool.has(f.refId), `feedback ${f.id} ref`); });
check(L.feedback.outcomes.length === 0, 'no invented outcomes');
// no stray nulls: source on records
[['actions', L.actions.actions], ['triggers', L.triggers.triggers], ['signals', sigs], ['history', hist], ['guardrails', L.guardrails.guardrails], ['segments', L.segments.segments]].forEach(([n, arr]) => check(arr.every(x => x.source && x.source.workbook && x.source.sheet && x.source.row), `${n}: every record has source{workbook,sheet,row}`));
// original id preserved in source.id
check(sigs.every(s => s.source.id === s.id), 'signals source.id == id');
check(hist.every(h => h.source.id === h.id), 'history source.id == id');

console.log(`${ok.length} checks passed, ${errs.length} failed`);
if (errs.length) { console.log(errs.slice(0, 60).join('\n')); process.exit(1); }
