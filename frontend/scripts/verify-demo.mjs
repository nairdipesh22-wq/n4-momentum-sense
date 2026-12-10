// Verifies Step 8 logic: scenario selection from engine output, decision log, journey marks and demo reset.
// Run from the project root: node scripts/verify-demo.mjs
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) pass++; else { failN++; console.error('FAIL:', m); } };
const j = f => JSON.parse(readFileSync(new URL(`../src/mocks/${f}.json`, import.meta.url), 'utf8'));
try {
  const eng = await server.ssrLoadModule('/src/features/decision/engine/index.ts');
  const S = await server.ssrLoadModule('/src/features/demo/scenarios.ts');
  const J = await server.ssrLoadModule('/src/features/demo/journey.ts');
  const R = await server.ssrLoadModule('/src/features/demo/reset.ts');
  const DS = await server.ssrLoadModule('/src/features/drafts/draftStore.ts');
  const D = await server.ssrLoadModule('/src/features/drafts/index.ts');
  const L = await server.ssrLoadModule('/src/features/history/decisionLog.ts');
  const F = await server.ssrLoadModule('/src/features/learning/feedback.ts');
  const data = Object.fromEntries(Object.entries({ actions: 'actions', triggers: 'triggers', guardrails: 'guardrails', segments: 'segments', calendar: 'campaignCalendar', budgets: 'budgets', approvals: 'approvals', brand: 'brand', geo: 'regionsMetros', history: 'campaignHistory', offers: 'offers', signals: 'signals', competitors: 'competitors' }).map(([k, f]) => [k, j(f)]));
  const templates = j('creativeTemplates');
  const results = data.offers.offers.map(o => eng.analyseOffer(o.id, data));

  // Scenario selection comes from engine output
  const sc = S.chooseScenarios(results);
  const by = k => sc.find(s => s.key === k);
  ok(sc.length === 3, `three scenarios chosen (got ${sc.length})`);
  const a = by('allowed'), g = by('hold_guardrail'), t = by('hold_timing');
  ok(a && a.result.outcome.kind === 'recommend', 'allowed scenario is a recommendation');
  ok(a.result.recommended && !a.result.recommended.blocked && a.result.recommended.checks.every(c => c.status !== 'fail'), 'allowed scenario has no failing rule');
  ok(a.result.recommended.action.id === a.result.libraryActions.defaultId, 'allowed scenario uses the library default action');
  ok(g && g.result.outcome.kind === 'hold_monitor' && g.result.triggerMatch.status === 'matched' && g.result.candidates.length > 0 && g.result.candidates.every(c => c.blocked), 'guardrail hold: trigger matched, every candidate blocked');
  ok(g.result.candidates.every(c => c.blockingRules.length > 0), 'guardrail hold names the blocking rules');
  ok(t && t.result.outcome.kind === 'hold_monitor' && t.result.triggerMatch.status === 'conditions_not_met' && !!t.result.outcome.reviewDate, 'timing hold: conditions not met, review date given');
  ok(new Set(sc.map(s => s.offerId)).size === 3, 'scenarios use three different signals');
  for (const s of sc) ok(data.offers.offers.some(o => o.id === s.offerId) && s.evidence.length >= 4 && s.result.facts.evidence.length > 0, `${s.key}: source-backed (real offer with evidence)`);
  // Not forced: input order does not change picks, and removing a pick changes the result
  const rev = S.chooseScenarios([...results].reverse());
  ok(rev.map(s => s.offerId).join() === sc.map(s => s.offerId).join(), 'picks do not depend on input order');
  const without = S.chooseScenarios(results.filter(r => r.facts.offer.id !== a.offerId));
  ok(without.find(s => s.key === 'allowed')?.offerId !== a.offerId, 'allowed pick moves when the data no longer supports it');
  ok(S.chooseScenarios(results.filter(r => r.outcome.kind === 'hold_monitor')).every(s => s.key !== 'allowed'), 'no allowed scenario invented when nothing is recommended');

  // Journey + decision log + reset
  R.resetDemo();
  ok(DS.draftStore.get().drafts.length === 0 && L.decisionLogStore.get().entries.length === 0 && F.feedbackStore.get().entries.length === 0 && J.journeyStore.get().done.length === 0, 'clean start');
  J.startScenario({ offerId: a.offerId, key: 'allowed', label: 'x' });
  ok(J.journeyStore.get().done.join() === 'overview' && J.journeyStore.get().scenario.offerId === a.offerId, 'start scenario marks overview only');
  const d = DS.addDraft((ids, role) => D.createDraft(a.result, data, templates, ids, role));
  ok(!!d && J.journeyStore.get().done.includes('draft'), 'creating a draft marks the draft step');
  ok(DS.addDraft((ids, role) => D.createDraft(g.result, data, templates, ids, role)) === null, 'cannot draft a hold');
  DS.updateDraft(d.id, (x, seq, role) => D.submit({ ...x, snapshot: { ...x.snapshot, failRuleIds: [] } }, role, true, seq));
  ok(!J.journeyStore.get().done.includes('approval'), 'submit alone does not mark approval');
  const top = DS.draftStore.get().drafts[0].steps[0];
  DS.setRole('VP Marketing and Finance');
  for (const s of DS.draftStore.get().drafts[0].steps) {
    const roleFor = s.kind === 'spend' ? 'VP Marketing and Finance' : D.ROLES.find(r => r.match?.test(s.approver)).id;
    DS.setRole(roleFor);
    DS.updateDraft(d.id, (x, seq, role) => D.decide(x, s.key, role, 'approved', '', seq));
  }
  ok(DS.draftStore.get().drafts[0].status === 'approved' && J.journeyStore.get().done.includes('approval'), 'full approval marks the approval step');
  const dec = L.logDecision({ offerId: g.offerId, competitorName: 'x', signalSummary: 'y', engineOutcome: 'hold_monitor', engineActionId: null, choice: 'hold_monitor', note: ' reviewed ', role: 'Director of Marketing' });
  ok(dec.id === 'DEC-001' && dec.note === 'reviewed' && dec.seq > 0, 'decision logged with an id, trimmed note and sequence');
  ok(J.journeyStore.get().skipped.includes('draft'), 'logging a hold skips the draft step');
  const seqs = [...DS.draftStore.get().drafts[0].events.map(e => e.seq), dec.seq];
  ok(new Set(seqs).size === seqs.length, 'event numbers are unique across drafts and decisions');
  const fb = F.recordFeedback({ decision: 'approved', reason: 'Good brand and signal fit', comment: '', offerId: a.offerId, actionId: 'A06', draftId: d.id });
  ok(!!fb && J.journeyStore.get().done.includes('feedback'), 'feedback marks the feedback step');
  R.resetDemo();
  ok(DS.draftStore.get().drafts.length === 0 && DS.draftStore.get().nextDraft === 1 && DS.draftStore.get().nextSeq === 1, 'reset clears drafts and counters');
  ok(L.decisionLogStore.get().entries.length === 0 && L.decisionLogStore.get().next === 1, 'reset clears logged decisions');
  ok(F.feedbackStore.get().entries.length === 0 && F.feedbackStore.get().next === 1, 'reset clears feedback');
  ok(J.journeyStore.get().done.length === 0 && J.journeyStore.get().scenario === null && J.journeyStore.get().skipped.length === 0, 'reset clears the journey');
  ok(R.STORAGE_KEYS.length === 4, 'four storage keys managed');
  // The supplied fixtures were not touched
  ok(j('feedback').records.length === 3 && j('campaignHistory').records.length === 69, 'fixtures unchanged by the demo');
  console.log('Scenarios:', sc.map(s => `${s.key}=${s.offerId}`).join(', '));
} finally { await server.close(); }
console.log(`${pass} checks passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
