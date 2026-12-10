import { Link } from 'react-router-dom';
import { StatusBadge } from '../../components/ui';
import { AS_OF_ISO, formatDateTimeIst } from '../../utils';
import styles from './Overview.module.css';

export function OverviewBanner({ total, synthetic, real, asOf = AS_OF_ISO }: { total: number; synthetic: number; real: number; asOf?: string }) {
  return (
    <div className={styles.banner} role="note">
      <StatusBadge tone="warn">Synthetic sample data</StatusBadge>
      <span>
        Snapshot <strong>{formatDateTimeIst(asOf)}</strong>. Of {total} competitor messages, <strong>{synthetic} are synthetic</strong>
        {real > 0 && <> and {real} {real === 1 ? 'is' : 'are'} flagged real</>}. Workbook replay snapshot.
      </span>
      <Link to="/signals" className={styles.link}>See evidence</Link>
    </div>
  );
}
