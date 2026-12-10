import { Link } from 'react-router-dom';
import { formatInrCompact } from '../../utils';
import { DraftStatusBadge } from './DraftDetail';
import type { Draft } from './types';
import styles from './Drafts.module.css';

export function DraftsRail({ drafts, selectedId }: { drafts: Draft[]; selectedId: string | undefined }) {
  return (
    <nav className={styles.rail} aria-label="Drafts">
      <h2 className={styles.railTitle}>Your drafts ({drafts.length})</h2>
      {drafts.length === 0 && <p className={styles.muted}>No drafts yet. Create one from an eligible recommendation.</p>}
      <ul>
        {drafts.map(d => (
          <li key={d.id}>
            <Link to={`/drafts/${d.id}`} className={d.id === selectedId ? styles.active : ''} aria-current={d.id === selectedId ? 'true' : undefined}>
              <span><strong>{d.id}</strong> <code>{d.actionId}</code> {d.actionName}</span>
              <span className={styles.muted}>Signal {d.offerId} · {formatInrCompact(d.costInr)}</span>
              <DraftStatusBadge status={d.status} />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
