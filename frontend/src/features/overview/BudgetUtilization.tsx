import { StatusBadge } from '../../components/ui';
import { formatInr, formatInrCompact } from '../../utils';
import type { budgetUtilization } from './selectors';
import styles from './Overview.module.css';

export function BudgetUtilization({ data }: { data: ReturnType<typeof budgetUtilization> }) {
  return (
    <>
      <div className={styles.budgetTotal}>
        <div><div className={`${styles.muted} ${styles.small}`}>Remaining across {data.rows.length} months</div><div className={styles.big}>{formatInrCompact(data.remaining)}</div></div>
        <div><div className={`${styles.muted} ${styles.small}`}>Committed</div><div className={styles.big}>{formatInrCompact(data.committed)}</div></div>
        <div><div className={`${styles.muted} ${styles.small}`}>Pool</div><div className={styles.big}>{formatInrCompact(data.budget)}</div></div>
      </div>
      <ul className={styles.rows}>
        {data.rows.map(r => (
          <li key={r.id} className={styles.row}>
            <div className={styles.rowTop}>
              <span>{r.month} {r.isCurrent && <StatusBadge tone="accent">Current month</StatusBadge>}</span>
              <span title={`${formatInr(r.committedInr)} of ${formatInr(r.budgetInr)}`}>{formatInrCompact(r.committedInr)} committed of {formatInrCompact(r.budgetInr)}</span>
            </div>
            <div className={styles.bar} role="img" aria-label={`${Math.round(r.committedPct)} percent committed`}>
              <div className={styles.barFill} style={{ width: `${r.committedPct}%` }} />
            </div>
            <div className={`${styles.muted} ${styles.small}`}>{formatInrCompact(r.remainingInr)} remaining{r.note ? ` · ${r.note}` : ''}</div>
          </li>
        ))}
      </ul>
      <p className={styles.footnote}>Committed amounts are as recorded in the budget sheet. No new spend is simulated.</p>
    </>
  );
}
