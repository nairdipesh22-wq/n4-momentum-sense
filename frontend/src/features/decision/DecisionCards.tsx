import type { ReactNode } from 'react';
import { Card, CostEstimate, StatusBadge, type BadgeTone } from '../../components/ui';
import { formatInr } from '../../utils';
import { CheckStatusBadge } from './ConstraintCheckList';
import type { CandidateEvaluation, DecisionResult } from './engine';
import { fmtDate, fmtDateTime } from './engine/time';
import styles from './DecisionCards.module.css';

const pct = (v: number | null) => (v == null ? 'n/a' : `${(v * 100).toFixed(1)}%`);
const Dl = ({ children }: { children: ReactNode }) => <dl className={styles.dl}>{children}</dl>;
const Row = ({ k, children }: { k: string; children: ReactNode }) => <div><dt>{k}</dt><dd>{children}</dd></div>;
const Bullets = ({ items }: { items: string[] }) => <ul className={styles.bullets}>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>;

export function SignalCard({ result }: { result: DecisionResult }) {
  const { offer, evidence } = result.facts;
  return (
    <Card title="Signal being analysed" subtitle={`${offer.brandName} · ${offer.id}`}>
      <p className={styles.lead}>{offer.summary ?? 'No curated summary.'}</p>
      <Dl>
        <Row k="Channels">{offer.channels.join(', ')}</Row>
        <Row k="Messages">{evidence.length}</Row>
        <Row k="Offer window">{offer.validity.from ? `${fmtDate(offer.validity.from)} to ${offer.validity.to ? fmtDate(offer.validity.to) : 'not stated'}` : 'Not stated'}</Row>
        <Row k="Data class">{result.facts.hasReal ? 'Includes real evidence' : 'Synthetic'}</Row>
      </Dl>
    </Card>
  );
}

export function TriggerMatchCard({ result }: { result: DecisionResult }) {
  const m = result.triggerMatch;
  const tone: BadgeTone = m.status === 'matched' ? 'ok' : m.status === 'conditions_not_met' ? 'warn' : 'neutral';
  const label = m.status === 'matched' ? 'Matched' : m.status === 'conditions_not_met' ? 'Conditions not met' : 'No matching trigger';
  const e = result.evidence;
  return (
    <Card title="Trigger match and evidence" action={<StatusBadge tone={tone}>{label}</StatusBadge>}>
      {m.trigger && <p className={styles.lead}><code>{m.trigger.id}</code> {m.trigger.name}{m.strength === 'interpretive' && <> <StatusBadge tone="warn">Interpretive match</StatusBadge></>}</p>}
      <p className={styles.muted}>{m.rationale}</p>
      {m.clauses.length > 0 && (
        <ul className={styles.clauses}>
          {m.clauses.map((c, i) => (
            <li key={i}>
              <strong>{c.label}</strong>
              <span>{c.expected}</span>
              <span className={styles.muted}>{c.observed}</span>
              <CheckStatusBadge status={c.status === 'info' ? 'na' : c.status} />
            </li>
          ))}
        </ul>
      )}
      {m.alsoConsidered.length > 0 && (
        <p className={styles.muted}>Also considered: {m.alsoConsidered.map(a => `${a.id} ${a.name} (${a.reason})`).join('; ')}</p>
      )}
      <h3 className={styles.sub}>Minimum evidence</h3>
      <p><StatusBadge tone={e.status === 'met' ? 'ok' : e.status === 'met_assumed' ? 'warn' : 'risk'}>{e.status === 'met' ? 'Met' : e.status === 'met_assumed' ? 'Met on an assumption' : 'Not met'}</StatusBadge></p>
      {e.requirement && <p className={styles.muted}>Requirement: {e.requirement}</p>}
      <Bullets items={e.notes} />
    </Card>
  );
}

export function RelevanceCard({ result }: { result: DecisionResult }) {
  const r = result.relevance;
  return (
    <Card title="Brand relevance" action={<StatusBadge tone={r.level === 'High' ? 'ok' : r.level === 'Medium' ? 'warn' : 'risk'}>{r.level}</StatusBadge>}>
      <Bullets items={r.explanation} />
      <p className={styles.note}>Relevance thresholds are demo settings, not supplied business rules.</p>
    </Card>
  );
}

export function AudienceCard({ c }: { c: CandidateEvaluation }) {
  const a = c.audience;
  return (
    <Card title="Estimated audience and channels">
      <p className={styles.big}>{a.audience.toLocaleString('en-IN')} <span>members</span></p>
      <Dl>
        <Row k="Segments">{a.segmentIds.length ? a.segmentNames.join('; ') : 'None'}</Row>
        <Row k="Holdout">{a.holdoutMembers.toLocaleString('en-IN')} members</Row>
        <Row k="Regional scaling">{a.regional ? `${pct(a.geoShare)} of members` : 'No'}</Row>
        <Row k="Action channels">{Array.isArray(c.action.channels) ? c.action.channels.join(', ') : (c.action.channels ?? 'n/a')}</Row>
      </Dl>
      {a.reachByChannel.length > 0 && (
        <table className={styles.table}>
          <thead><tr><th>Channel</th><th>Consented reach</th><th>Note</th></tr></thead>
          <tbody>{a.reachByChannel.map(r => <tr key={r.channel}><td>{r.channel}</td><td>{r.reach == null ? 'n/a' : r.reach.toLocaleString('en-IN')}</td><td>{r.note}</td></tr>)}</tbody>
        </table>
      )}
      <Bullets items={a.notes} />
    </Card>
  );
}

export function CostCard({ c }: { c: CandidateEvaluation }) {
  const k = c.cost;
  return (
    <Card title="Estimated cost" subtitle="README cost model: fixed + audience × send/1000 + audience × participation × reward + media">
      <p className={styles.big}><CostEstimate variant="highlight">{formatInr(k.totalInr)}</CostEstimate></p>
      <p className={styles.muted}>Range {formatInr(k.lowInr)} to {formatInr(k.highInr)}</p>
      <table className={styles.table}>
        <thead><tr><th>Component</th><th>Calculation</th><th className={styles.num}>Amount</th></tr></thead>
        <tbody>
          {k.lines.map(l => <tr key={l.label}><td>{l.label}</td><td>{l.formula}</td><td className={styles.num}>{formatInr(l.amountInr)}</td></tr>)}
          <tr className={styles.total}><td colSpan={2}>Total</td><td className={styles.num}>{formatInr(k.totalInr)}</td></tr>
        </tbody>
      </table>
      <h3 className={styles.sub}>Cost assumptions</h3>
      <Bullets items={k.assumptions} />
    </Card>
  );
}

export function BenchmarkCard({ c }: { c: CandidateEvaluation }) {
  const b = c.benchmark;
  return (
    <Card title="Historical benchmark" subtitle="Reference data from the workbook; all synthetic">
      <Dl>
        <Row k="Library lift (p25 / median / p75)">{b.lift.median == null ? 'n/a' : `${pct(b.lift.p25)} / ${pct(b.lift.median)} / ${pct(b.lift.p75)}`}{b.lift.kpi && ` on ${b.lift.kpi}`}</Row>
        <Row k="Past plays (library)">{b.pastPlaysN ?? 'n/a'}</Row>
        <Row k="Recorded plays in history">{b.recorded.plays}</Row>
        <Row k="Recorded cost (min / median / max)">{b.recorded.plays ? `${formatInr(b.recorded.costMinInr)} / ${formatInr(b.recorded.costMedianInr)} / ${formatInr(b.recorded.costMaxInr)}` : 'n/a'}</Row>
        <Row k="Median ROI">{b.recorded.roiMedian == null ? 'n/a' : `${b.recorded.roiMedian}`}</Row>
        <Row k="Median signal to launch">{b.recorded.signalToLaunchMedianHours == null ? 'n/a' : `${b.recorded.signalToLaunchMedianHours} h`}</Row>
      </Dl>
      {b.smallSample && <p><StatusBadge tone="warn">Small sample</StatusBadge></p>}
      <Bullets items={b.caveats} />
    </Card>
  );
}

export function ConfidenceCard({ result }: { result: DecisionResult }) {
  const cf = result.confidence;
  return (
    <Card title="Confidence" action={<StatusBadge tone={cf.level === 'High' ? 'ok' : cf.level === 'Medium' ? 'warn' : cf.level === 'Low' ? 'risk' : 'neutral'}>{cf.level === 'n/a' ? 'Not rated' : cf.level}</StatusBadge>}>
      <ul className={styles.bullets}>
        {cf.factors.map((f, i) => <li key={i}><strong>{f.label}.</strong> {f.effect}{f.cap && <> (caps at {f.cap})</>}</li>)}
      </ul>
      <p className={styles.note}>{cf.note}</p>
    </Card>
  );
}

export function ApprovalCard({ c }: { c: CandidateEvaluation }) {
  const p = c.approval;
  const w = c.window;
  return (
    <Card title="Approval and timing">
      <Dl>
        <Row k="Spend approver">{p.spendApprover ?? 'Not applicable'}{p.straddlesTier && ' (cost range straddles a tier)'}</Row>
        <Row k="Earliest launch">{fmtDateTime(w.earliestLaunchAt)}</Row>
        <Row k="Planned launch">{fmtDateTime(w.launchAt)}</Row>
        <Row k="Play ends">{fmtDate(w.endDate)}</Row>
        <Row k="Competitor offer expires">{w.expiryAt ? fmtDateTime(w.expiryAt) : 'Not stated'}</Row>
      </Dl>
      {p.steps.length > 0 && (
        <ol className={styles.steps}>
          {p.steps.map((s, i) => <li key={i}><strong>{s.name}</strong> <span className={styles.muted}>{s.approver}{s.turnaround ? `, ${s.turnaround}` : ''}</span><br /><span className={styles.muted}>{s.basis}</span></li>)}
        </ol>
      )}
      <Bullets items={[p.note, ...w.notes]} />
      <p className={styles.note}>No approval is given or implied by this page.</p>
    </Card>
  );
}

export function AlternativesCard({ result, selectedId, onSelect }: { result: DecisionResult; selectedId: string; onSelect: (id: string) => void }) {
  const all = [...result.candidates, result.doNothing];
  const role = { default: 'Library default', alternative: 'Library alternative', do_nothing: 'Always available' } as const;
  return (
    <Card title="Candidate actions" subtitle="Only actions from the approved Action Library are considered. A00 is always valid.">
      <div className={styles.cands}>
        {all.map(c => {
          const isRec = result.recommended?.action.id === c.action.id;
          const tone: BadgeTone = c.action.id === 'A00' ? 'neutral' : c.blocked ? 'risk' : 'ok';
          return (
            <button type="button" key={c.action.id} className={`${styles.cand} ${selectedId === c.action.id ? styles.sel : ''}`} onClick={() => onSelect(c.action.id)} aria-pressed={selectedId === c.action.id}>
              <span className={styles.candHead}><code>{c.action.id}</code> <strong>{c.action.name}</strong></span>
              <span className={styles.muted}>{role[c.role]}</span>
              <span className={styles.candBadges}>
                {isRec && <StatusBadge tone="accent">Recommended</StatusBadge>}
                <StatusBadge tone={tone}>{c.action.id === 'A00' ? 'Valid' : c.blocked ? `Blocked: ${c.blockingRules.join(', ')}` : 'Not blocked'}</StatusBadge>
              </span>
              <span className={styles.muted}>{c.action.id === 'A00' ? 'No spend' : `${formatInr(c.cost.totalInr)} · ${c.counts.pass} pass, ${c.counts.fail} fail, ${c.counts.manual} manual`}</span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

export function AssumptionsCard({ result }: { result: DecisionResult }) {
  return (
    <Card title="Assumptions and judgement calls">
      <Bullets items={result.assumptions} />
    </Card>
  );
}

export function StepsCard({ result }: { result: DecisionResult }) {
  return (
    <Card title="How this recommendation was reached" subtitle="Each step is a fixed rule, run in this order">
      <ol className={styles.steps}>
        {result.steps.map(s => (
          <li key={s.n}>
            <strong>{s.title}</strong> <CheckStatusBadge status={s.status === 'info' ? 'na' : s.status} />
            <br /><span className={styles.muted}>{s.result}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
