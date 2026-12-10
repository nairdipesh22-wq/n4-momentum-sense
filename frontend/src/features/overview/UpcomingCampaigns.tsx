import { Link } from 'react-router-dom';
import { StatusBadge, type BadgeTone } from '../../components/ui';
import type { CalendarEntry } from '../../types';
import { formatWindow, relativeDays } from '../../utils';
import styles from './Overview.module.css';

const TONE: Record<string, BadgeTone> = { Running: 'ok', Scheduled: 'info', 'Decision pending': 'warn', Planned: 'neutral', 'In planning': 'neutral' };

export function UpcomingCampaigns({ entries, maskedConfidential, constraints }: { entries: CalendarEntry[]; maskedConfidential: number; constraints: number }) {
  return (
    <>
      <ul className={styles.rows}>
        {entries.map(e => (
          <li key={e.id} className={styles.item} style={{ gridTemplateColumns: '1fr auto' }}>
            <div className={styles.itemMain}>
              <span className={styles.itemTitle}>{e.name}</span>
              <span className={`${styles.muted} ${styles.small}`}>{e.id} · {formatWindow(e.startDate, e.endDate)} · {e.mechanicOrType}</span>
            </div>
            <div className={styles.right}>
              <StatusBadge tone={TONE[e.status] ?? 'neutral'}>{e.status}</StatusBadge>
              <span className={`${styles.muted} ${styles.small}`}>{e.startDate && e.startDate > '2026-12-10' ? `starts ${relativeDays(e.startDate)}` : 'in progress'}</span>
            </div>
          </li>
        ))}
      </ul>
      <p className={styles.footnote}>
        {constraints} operational constraint{constraints === 1 ? '' : 's'} (capacity, send freezes) and {maskedConfidential} confidential entr{maskedConfidential === 1 ? 'y' : 'ies'} not listed. <Link to="/decision-studio" className={styles.link}>Decision Studio</Link>
      </p>
    </>
  );
}
