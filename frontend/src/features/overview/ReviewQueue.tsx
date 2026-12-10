import { Link } from 'react-router-dom';
import { EmptyState, StatusBadge } from '../../components/ui';
import type { CalendarEntry } from '../../types';
import { formatWindow } from '../../utils';
import styles from './Overview.module.css';

/** Open decisions in the bundled campaign calendar. */
export function ReviewQueue({ pending }: { pending: CalendarEntry[] }) {
  return (
    <>
      {pending.length > 0 ? (
        <ul className={styles.rows} style={{ marginTop: 'var(--space-4)' }}>
          {pending.map(e => (
            <li key={e.id} className={styles.item} style={{ gridTemplateColumns: '1fr auto' }}>
              <div className={styles.itemMain}>
                <span className={styles.itemTitle}>{e.name}</span>
                <span className={`${styles.muted} ${styles.small}`}>{e.id} · {formatWindow(e.startDate, e.endDate)} · {e.notes}</span>
              </div>
              <StatusBadge tone="warn">{e.status}</StatusBadge>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No calendar items awaiting review" />}
      <p className={styles.footnote}>Calendar decisions above come from the campaign calendar status. <Link to="/decision-studio" className={styles.link}>Open Decision Studio</Link></p>
    </>
  );
}
