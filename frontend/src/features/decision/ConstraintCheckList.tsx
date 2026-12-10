import { useState } from 'react';
import { StatusBadge, type BadgeTone } from '../../components/ui';
import type { CheckStatus, RuleCheck } from './engine';
import styles from './ConstraintCheckList.module.css';

export const CHECK_LABEL: Record<CheckStatus, string> = { pass: 'Pass', fail: 'Fail', manual: 'Manual Review', na: 'Not applicable' };
const TONE: Record<CheckStatus, BadgeTone> = { pass: 'ok', fail: 'risk', manual: 'warn', na: 'neutral' };

export function CheckStatusBadge({ status }: { status: CheckStatus }) {
  return <StatusBadge tone={TONE[status]}>{CHECK_LABEL[status]}</StatusBadge>;
}

/** One rule: ID, description, status, explanation. Reusable on its own. */
export function ConstraintCheckRow({ check }: { check: RuleCheck }) {
  return (
    <li className={`${styles.row} ${styles[check.status]}`}>
      <div className={styles.head}>
        <code className={styles.id}>{check.ruleId}</code>
        <CheckStatusBadge status={check.status} />
        <span className={styles.strength}>{check.strength} rule</span>
      </div>
      <p className={styles.desc}>{check.description}</p>
      <p className={styles.expl}>{check.explanation}</p>
    </li>
  );
}

const ORDER: CheckStatus[] = ['fail', 'manual', 'pass', 'na'];

/** Constraint validation results. Failures first, then Manual Review, then passes; not-applicable rules are collapsed. */
export function ConstraintCheckList({ checks }: { checks: RuleCheck[] }) {
  const [filter, setFilter] = useState<CheckStatus | 'all'>('all');
  const count = (s: CheckStatus) => checks.filter(c => c.status === s).length;
  const shown = ORDER.flatMap(s => (filter === 'all' || filter === s) ? checks.filter(c => c.status === s) : []);
  const main = shown.filter(c => c.status !== 'na');
  const na = shown.filter(c => c.status === 'na');
  return (
    <div>
      <div className={styles.filters} role="group" aria-label="Filter checks by status">
        <button type="button" className={filter === 'all' ? styles.on : ''} onClick={() => setFilter('all')} aria-pressed={filter === 'all'}>All {checks.length}</button>
        {ORDER.map(s => (
          <button key={s} type="button" className={filter === s ? styles.on : ''} onClick={() => setFilter(s)} aria-pressed={filter === s}>{CHECK_LABEL[s]} {count(s)}</button>
        ))}
      </div>
      <ul className={styles.list}>{main.map(c => <ConstraintCheckRow key={c.uid} check={c} />)}</ul>
      {na.length > 0 && (
        <details className={styles.na}>
          <summary>{na.length} rules not applicable to this action</summary>
          <ul className={styles.list}>{na.map(c => <ConstraintCheckRow key={c.uid} check={c} />)}</ul>
        </details>
      )}
    </div>
  );
}
