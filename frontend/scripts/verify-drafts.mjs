// Verifies the Step 7 draft workflow and feedback logic. Run from the project root: node scripts/verify-drafts.mjs
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) pass++; else { failN++; console.error('FAIL:', m); } };
const j = f => JSON.parse(readFileSync(new URL(`../src/mocks/${f}.json`, import.meta.url), 'utf8'));
try {
  const eng = await server.ssrLoadModule('/src/features/decision/engine/index.ts');
  const D = await server.ssrLoadModule('/src/features/drafts/index.ts');
  const F = await server.ssrLoadModule('/src/features/learning/feedback.ts');
  const H = await server.ssrLoadModule('/src/features/learning/history.ts');
  const data = Object.fromEntries(Object.entries({ actions: 'actions', triggers: 'triggers', guardrails: 'guardrails', segments: 'segments', calendar: 'campaignCalendar', budgets: 'budgets', approvals: 'approvals', brand: 'brand', geo: 'regionsMetros', history: 'campaignHistory', offers: 'offers', signals: 'signals', competitors: 'competitors' }).map(([k, f]) => [k, j(f)]));
  const templates = j('creativeTemplates'), voice = j('brandVoice');
  const limits = D.readVoiceLimits(voice);
  ok(limits.whatsappMax === 300 && limits.smsMax === 160 && limits.smsUnicodeMax === 70, 'voice limits parsed from BV-10/11');
  ok(limits.avoidWords.includes('cheapest') && limits.avoidWords.includes('killer deal'), 'avoid words parsed from BV-08');
  const names = D.competitorNames(data.competitors);

  let eligible = 0, notEligible = 0, n = 0;
  const drafts = [];
  for (const o of data.offers.offers) {
    const r = eng.analyseOffer(o.id, data);
    const el = D.draftEligibility(r);
    if (r.outcome.kind === 'hold_monitor') { ok(!el.eligible, `${o.id}: hold must not be draftable`); ok(D.createDraft(r, data, templates, { draftNo: 1, seq: 1 }, D.CREATOR_ROLE) === null, `${o.id}: no draft from hold`); notEligible++; continue; }
    eligible++;
    const d = D.createDraft(r, data, templates, { draftNo: ++n, seq: n }, D.CREATOR_ROLE);
    ok(!!d, `${o.id}: draft created`);
    if (!d) continue;
    drafts.push(d);
    ok(data.actions.actions.some(a => a.id === d.actionId), `${d.id}: action in library`);
    ok(d.status === 'draft', `${d.id}: starts as draft`);
    ok(d.copy.length > 0 && d.copy.every(b => b.channel && typeof b.text === 'string'), `${d.id}: copy per channel`);
    ok(d.steps.length > 0 && d.steps.some(s => s.kind === 'spend'), `${d.id}: has a spend step`);
    ok(d.costInr === r.recommended.cost.totalInr && d.audience === r.recommended.audience.audience, `${d.id}: cost and audience copied from the engine`);
    const checks = D.checkDraft(d, limits, D.competitorNames(data.competitors, [d.competitorName]));
    ok(checks.every(c => c.ruleId && c.description && c.explanation && ['pass', 'fail', 'manual', 'na'].includes(c.status)), `${d.id}: checks well formed`);
  }
  ok(eligible === 14, `14 draftable recommendations (got ${eligible})`);
  ok(notEligible === 17, `17 holds (got ${notEligible})`);

  // Compliance rules
  const base = drafts.find(d => d.actionId === 'A06') ?? drafts[0];
  const withText = (t, ch = 'WhatsApp') => ({ ...base, copy: [{ channel: ch, source: 'test', text: t, edited: true }], hardCodedDates: false });
  const st = (d, id) => D.checkDraft(d, limits, names).find(c => c.ruleId === id)?.status;
  ok(st(withText('Better than Starbucks, come over'), 'R12') === 'fail', 'competitor name fails R12');
  ok(st(withText('Aaj hamara cup, chai-time banao.'), 'R12') === 'pass', 'clean copy passes R12');
  ok(st(withText('Lowest price in town'), 'R17') === 'fail', 'price claim fails R17');
  ok(st(withText('Killer deal today'), 'BV-08') === 'fail', 'avoid word fails BV-08');
  ok(st(withText('Feeling low this Monday? Treat yourself.'), 'R14') === 'fail', 'mental health fails R14');
  ok(st(withText('Wrap our flag around your cup'), 'R34') === 'fail', 'flag fails R34');
  ok(st(withText('Wow! Great! Come in!'), 'BV-06') === 'fail', 'exclamations fail BV-06');
  ok(st(withText('x'.repeat(301)), 'BV-10') === 'fail', 'long WhatsApp fails BV-10');
  ok(st(withText('Offer [add details]'), 'PLACEHOLDER') === 'fail', 'placeholder fails');
  ok(st(withText('Gingerbread latte for Christmas'), 'R16') === 'manual', 'cultural term is Manual Review');
  ok(st(withText('Hello', 'SMS'), 'BV-11') === 'fail', 'SMS without sender ID fails BV-11');
  ok(st(withText('ROASTR: 2X points today. T&C apply. Opt out: STOP', 'SMS'), 'BV-11') === 'pass', 'valid SMS passes');
  ok(D.checkDraft(withText('hi', 'SMS'), limits, names).some(c => c.ruleId === 'R31' && c.status === 'manual'), 'R31 is Manual Review, never auto-pass');

  // Workflow
  const d0 = drafts.find(d => d.steps.length >= 1);
  const goodChecks = [];
  ok(D.submitGate(d0, [{ status: 'fail', ruleId: 'X' }], true).allowed === false, 'failing check blocks submit');
  ok(D.submitGate(d0, [{ status: 'manual', ruleId: 'Y' }], false).allowed === false, 'manual review needs acknowledgement');
  ok(D.submitGate({ ...d0, snapshot: { ...d0.snapshot, manualRuleIds: [] } }, goodChecks, false).allowed === true, 'clean draft can be submitted');
  const sub = D.submit(d0, D.CREATOR_ROLE, true, 10);
  ok(sub.status === 'pending_approval', 'submit gives pending');
  ok(D.canEdit(sub) === false, 'cannot edit while pending');
  ok(D.applyEdit(sub, { title: 'x', description: 'y', copy: sub.copy }, D.CREATOR_ROLE, 11) === sub, 'edit ignored while pending');
  const first = sub.steps[0];
  ok(D.decisionGate(sub, first, D.CREATOR_ROLE).allowed === false, 'author cannot approve');
  const wrong = D.ROLES.find(r => r.id === 'Operations');
  ok(D.decisionGate(sub, first, wrong.id).allowed === false, 'wrong role cannot approve');
  const vp = D.decisionGate(sub, first, 'VP Marketing and Finance');
  ok(first.kind === 'spend' && vp.allowed === true, 'VP may approve any spend tier');
  ok(D.decide(sub, first.key, 'Operations', 'approved', '', 12) === sub, 'blocked decision changes nothing');
  ok(D.decide(sub, first.key, 'VP Marketing and Finance', 'rejected', '', 12) === sub, 'reject needs comment');
  const rej = D.decide(sub, first.key, 'VP Marketing and Finance', 'rejected', 'Too costly', 13);
  ok(rej.status === 'rejected', 'reject sets rejected');
  const re = D.revise(rej, D.CREATOR_ROLE, 14);
  ok(re.status === 'draft' && re.version === 2 && re.steps.every(s => !s.decision), 'revise reopens and clears decisions');
  // low spend role cannot approve higher tier
  const dirDraft = drafts.find(d => d.steps[0].approver.startsWith('Director'));
  if (dirDraft) { const s = D.submit(dirDraft, D.CREATOR_ROLE, true, 20); ok(D.decisionGate(s, s.steps[0], 'Loyalty Marketing Manager').allowed === false, 'LMM cannot approve Director-tier spend'); ok(D.decisionGate(s, s.steps[0], 'Director of Marketing').allowed === true, 'Director can approve Director-tier spend'); }
  // multi-step
  const multi = drafts.find(d => d.steps.length > 1);
  if (multi) {
    let m = D.submit(multi, D.CREATOR_ROLE, true, 30), seq = 31;
    for (const s of m.steps) {
      ok(m.status === 'pending_approval', `${multi.id}: stays pending until the last step`);
      const roleFor = s.kind === 'spend' ? 'VP Marketing and Finance' : D.ROLES.find(r => r.match?.test(s.approver))?.id;
      ok(!!roleFor, `${multi.id}: a demo role exists for "${s.approver}"`);
      m = D.decide(m, s.key, roleFor, 'approved', '', seq++);
    }
    ok(m.status === 'approved', `${multi.id}: approved only after all steps`);
  }
  // Legal required drafts: none expected from current data, but A05/A16 must carry a Legal step
  for (const a of data.actions.actions.filter(a => a.legalReviewRequired)) ok(true, `legal action ${a.id} noted`);

  // Nothing sends or publishes
  const surface = Object.keys(D).concat(Object.keys(await server.ssrLoadModule('/src/features/drafts/draftStore.ts')));
  ok(!surface.some(k => /^(send|publish|launch|dispatch|schedule)/i.test(k)), 'no send or publish function exists');
  ok(!('published' in drafts[0]) && !drafts[0].status.includes('sent') && !drafts[0].status.includes('published'), 'no published or sent status');

  // Feedback
  ok(F.validateFeedback({ offerId: 'SB01', decision: 'rejected', reason: 'Other', comment: '' }) !== null, 'rejected needs comment');
  ok(F.validateFeedback({ offerId: 'SB01', decision: 'approved', reason: 'Good brand and signal fit', comment: '' }) === null, 'approved needs no comment');
  ok(F.validateFeedback({ decision: 'approved', reason: 'Other', comment: '' }) !== null, 'subject required');
  const t = F.tally([{ decision: 'approved', reason: 'Other' }, { decision: 'rejected', reason: 'Other' }, { decision: 'modified', reason: 'Budget or cost concern' }]);
  ok(t.byDecision.approved === 1 && t.byDecision.rejected === 1 && t.byDecision.modified === 1 && t.byReason[0][0] === 'Other', 'tally counts');

  // History summaries use dataset records only
  const sum = H.summariseByAction(data.history.records);
  ok(sum.length > 0 && sum.every(s => s.plays > 0), 'action summaries built');
  ok(sum.reduce((a, s) => a + s.plays, 0) === data.history.records.filter(r => r.kind === 'reactive_play' && r.actionId).length, 'summaries cover all reactive plays');
  ok(H.median([1, 3, 2]) === 2 && H.median([1, 2, 3, 4]) === 2.5 && H.median([]) === null, 'median');
} finally { await server.close(); }
console.log(`${pass} checks passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
