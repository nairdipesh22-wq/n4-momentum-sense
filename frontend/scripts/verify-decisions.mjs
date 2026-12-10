/**
 * Runs the decision engine over every signal and checks its invariants.
 * Loads the TypeScript engine through Vite (no extra packages). Run: node scripts/verify-decisions.mjs [--table]
 */
import { createServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mock = n => JSON.parse(fs.readFileSync(path.join(root, 'src/mocks', `${n}.json`), 'utf8'));
const data = {
  actions: mock('actions'), triggers: mock('triggers'), guardrails: mock('guardrails'), segments: mock('segments'), calendar: mock('campaignCalendar'),
  budgets: mock('budgets'), approvals: mock('approvals'), brand: mock('brand'), geo: mock('regionsMetros'), history: mock('campaignHistory'),
  offers: mock('offers'), signals: mock('signals'), competitors: mock('competitors'),
};

const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
const errs = []; let checks = 0;
const ok = (c, m) => { checks++; if (!c) errs.push('FAIL: ' + m); };
try {
  const { analyseOffer } = await server.ssrLoadModule('/src/features/decision/engine/index.ts');
  const libIds = new Set(data.actions.actions.map(a => a.id));
  const ruleIds = data.guardrails.guardrails.map(g => g.id);
  const STATUS = new Set(['pass', 'fail', 'manual', 'na']);
  const rows = [];
  for (const o of data.offers.offers) {
    const r = analyseOffer(o.id, data);
    ok(r, `${o.id} analysed`);
    ok(JSON.stringify(r) === JSON.stringify(analyseOffer(o.id, data)), `${o.id} deterministic`);
    ok(r.engine.kind === 'deterministic_demo' && r.engine.aiGenerated === false, `${o.id} labelled deterministic, not AI`);
    ok(r.doNothing && r.doNothing.action.id === 'A00', `${o.id} A00 always available`);
    ok(r.facts.evidence.length === o.messageCount, `${o.id} all evidence kept`);
    const all = [r.doNothing, ...r.candidates];
    for (const c of all) {
      ok(libIds.has(c.action.id), `${o.id} ${c.action.id} is in the Action Library`);
      ok(c.checks.length === ruleIds.length && c.checks.every((k, i) => k.ruleId === ruleIds[i]), `${o.id} ${c.action.id} has all ${ruleIds.length} rules in order`);
      ok(c.checks.every(k => k.ruleId && k.description && k.explanation && STATUS.has(k.status)), `${o.id} ${c.action.id} every check has id, description, status, explanation`);
      ok(c.blocked === c.checks.some(k => k.status === 'fail'), `${o.id} ${c.action.id} blocked flag matches fails`);
      const a = c.action.cost, aud = c.audience.audience;
      const mid = ((a.participationLowPct ?? 0) + (a.participationHighPct ?? 0)) / 2 / 100;
      const media = ((a.mediaBudgetLowInr ?? 0) + (a.mediaBudgetHighInr ?? 0)) / 2;
      const expected = (a.fixedInr ?? 0) + aud * (a.sendCostPer1000Inr ?? 0) / 1000 + aud * mid * (a.rewardCostPerParticipantInr ?? 0) + media;
      ok(Math.abs(c.cost.totalInr - expected) <= c.cost.lines.length, `${o.id} ${c.action.id} cost matches README formula (${c.cost.totalInr} vs ${Math.round(expected)})`);
      ok(c.cost.lowInr <= c.cost.totalInr + 1 && c.cost.totalInr <= c.cost.highInr + 1, `${o.id} ${c.action.id} low <= estimate <= high`);
      const tot = c.cost.totalInr;
      const tier = tot === 0 ? null : tot < 500000 ? 'Loyalty Marketing Manager' : tot < 2500000 ? 'Director of Marketing' : 'VP Marketing and Finance';
      ok(c.approval.spendApprover === tier, `${o.id} ${c.action.id} approver ${c.approval.spendApprover} == ${tier} for ${tot}`);
    }
    ok(r.doNothing.cost.totalInr === 0, `${o.id} A00 costs nothing`);
    if (r.recommended) {
      ok(!r.recommended.blocked && r.recommended.counts.fail === 0, `${o.id} recommended action has no failed rule`);
      ok(r.recommended.action.id !== 'A00' && r.outcome.kind !== 'hold_monitor', `${o.id} recommend outcome consistent`);
      ok(r.evidence.status !== 'not_met', `${o.id} recommended only with evidence met`);
      ok(r.confidence.level !== 'n/a' && r.confidence.factors.length > 0, `${o.id} confidence explained`);
      const n = r.recommended.action.history.pastPlaysN ?? 0;
      ok(!(n < 5 && r.confidence.level === 'High'), `${o.id} R11: confidence not High with ${n} past plays`);
      ok(!(n === 0 && r.confidence.level !== 'Low'), `${o.id} R11: no history means Low`);
    } else {
      ok(r.outcome.kind === 'hold_monitor', `${o.id} no recommendation means hold`);
    }
    if (r.triggerMatch.status === 'no_match') ok(r.outcome.kind === 'hold_monitor' && !r.recommended, `${o.id} no trigger means hold`);
    rows.push([o.id, r.triggerMatch.trigger?.id ?? '-', r.triggerMatch.status === 'conditions_not_met' ? 'cond-not-met' : r.outcome.kind, r.recommended ? r.recommended.action.id : 'A00', r.recommended ? Math.round(r.recommended.cost.totalInr) : 0, r.recommended?.approval.spendApprover ?? '-', r.recommended ? `${r.recommended.counts.pass}/${r.recommended.counts.manual}/${r.recommended.counts.fail}` : '-', r.confidence.level, r.relevance.level, r.evidence.status].join(' | '));
  }

  // Targeted scenarios
  const sb05 = analyseOffer('SB05', data);
  ok(sb05.triggerMatch.status === 'conditions_not_met' && sb05.outcome.kind === 'hold_monitor' && sb05.outcome.reviewDate, 'SB05 (starts in 47 days) holds with a review date');
  const cc01 = analyseOffer('CC01', data);
  const r29 = cc01.candidates[0].checks.find(c => c.ruleId === 'R29');
  ok(r29.status === 'fail', 'CC01 reward play overlapping Double Points Weekend fails R29');
  ok(cc01.recommended === null || cc01.recommended.action.id !== 'A06', 'CC01 does not recommend an overlapping promotion');
  const cs02 = analyseOffer('CS02', data);
  ok(cs02.triggerMatch.status === 'no_match' && cs02.outcome.kind === 'hold_monitor', 'CS02 bundle has no trigger: hold');
  const sb02 = analyseOffer('SB02', data);
  ok(sb02.triggerMatch.trigger.id === 'T11', 'SB02 gift voucher matches T11');
  ok(sb02.candidates[0].blockingRules.includes('R29'), 'SB02 default A14 blocked by R29 (Festive Gifting push)');

  // Evidence not met: remove all evidence
  const stripped = JSON.parse(JSON.stringify(data));
  stripped.signals.signals = stripped.signals.signals.filter(s => s.offerId !== 'CH01');
  const ch01 = analyseOffer('CH01', stripped);
  ok(ch01.outcome.kind === 'hold_monitor' && ch01.evidence.status === 'not_met', 'no evidence records means hold / monitor');
  // Budget exhausted: R02 fails
  const broke = JSON.parse(JSON.stringify(data));
  broke.budgets.reactivePool.forEach(b => { b.remainingInr = 1000; });
  const cc03 = analyseOffer('CC03', broke);
  ok(cc03.recommended === null && cc03.candidates.every(c => c.checks.find(k => k.ruleId === 'R02').status === 'fail'), 'exhausted budget fails R02 and blocks recommendation');
  // Missing A00 must error
  const noA00 = JSON.parse(JSON.stringify(data)); noA00.actions.actions = noA00.actions.actions.filter(a => a.id !== 'A00');
  let threw = false; try { analyseOffer('CC01', noA00); } catch { threw = true; }
  ok(threw, 'engine refuses to run without A00');

  if (process.argv.includes('--table')) console.log(['offer','trigger','outcome','action','cost','approver','pass/manual/fail','conf','relevance','evidence'].join(' | ') + '\n' + rows.join('\n'));
} finally { await server.close(); }
console.log(`${checks - errs.length} checks passed, ${errs.length} failed`);
if (errs.length) { console.log([...new Set(errs)].slice(0, 40).join('\n')); process.exit(1); }
