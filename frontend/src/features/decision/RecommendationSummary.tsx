import { ShieldAlert, Cpu } from 'lucide-react';
import { CostEstimate, StatusBadge, type BadgeTone } from '../../components/ui';
import { formatInr } from '../../utils';
import type { DecisionResult, OutcomeKind } from './engine';
import { fmtDate } from './engine/time';
import styles from './RecommendationSummary.module.css';

const KIND: Record<OutcomeKind, { label: string; tone: BadgeTone }> = {
  recommend: { label: 'Recommended action', tone: 'ok' },
  recommend_alternative: { label: 'Recommended: second action', tone: 'info' },
  hold_monitor: { label: 'Hold / Monitor (Do Nothing)', tone: 'warn' },
};

/** Labels the logic as deterministic demo logic, never as AI output. */
export function EngineNotice({ result }: { result: DecisionResult }) {
  return (
    <p className={styles.engine}>
      <Cpu size={14} aria-hidden /><span><strong>Deterministic demo logic</strong> ({result.engine.version}), not AI-generated analysis. Same input always gives the same output. Rules are applied from the supplied workbook data; nothing is approved or published by this tool.</span>
    </p>
  );
}

export function RecommendationSummary({ result }: { result: DecisionResult }) {
  const { outcome, recommended, libraryActions, confidence } = result;
  const k = KIND[outcome.kind];
  const action = recommended?.action ?? result.doNothing.action;
  return (
    <section className={`${styles.banner} ${styles[outcome.kind]}`} aria-label="Recommendation">
      <div className={styles.top}>
        <StatusBadge tone={k.tone}>{k.label}</StatusBadge>
        {recommended && <StatusBadge tone="neutral">Needs human approval: {recommended.approval.spendApprover ?? 'see approval path'}</StatusBadge>}
      </div>
      <h2 className={styles.action}><code>{action.id}</code> {action.name}</h2>
      <p className={styles.headline}>{outcome.headline}</p>
      <p className={styles.reason}>{outcome.reason}</p>
      {outcome.reviewDate && <p className={styles.review}>Review again from {fmtDate(outcome.reviewDate)}.</p>}
      <dl className={styles.facts}>
        <div><dt>Matched trigger</dt><dd>{result.triggerMatch.trigger ? <><code>{result.triggerMatch.trigger.id}</code> {result.triggerMatch.trigger.name}</> : 'None'}</dd></div>
        <div><dt>Library default / alternative</dt><dd>{libraryActions.defaultId ?? 'n/a'} / {libraryActions.alternativeId ?? 'n/a'}</dd></div>
        {recommended && <div><dt>Estimated audience</dt><dd>{recommended.audience.audience.toLocaleString('en-IN')} members</dd></div>}
        {recommended && <div><dt>Estimated cost</dt><dd><CostEstimate variant="highlight">{formatInr(recommended.cost.totalInr)}</CostEstimate></dd></div>}
        <div><dt>Confidence</dt><dd>{confidence.level}</dd></div>
      </dl>
      <p className={styles.gate}><ShieldAlert size={14} aria-hidden /> This is a recommendation only. A person must review and approve it before anything is drafted or launched.</p>
    </section>
  );
}
