import { useEffect, useState } from 'react';
import { api, demoMode } from '../../services/nxt24';
import { FlaskConical } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { StatusBadge } from '../ui';
import { AS_OF_ISO, formatDateTimeIst } from '../../utils';
import { NAV_ITEMS } from './navigation';
import styles from './TopBar.module.css';

export function TopBar() {
  const { pathname } = useLocation();
  const current = NAV_ITEMS.find(i => pathname.startsWith(i.path));
  const [health, setHealth] = useState<'checking' | 'online' | 'offline'>('checking');
  useEffect(() => {
    if (demoMode) return;
    api<{status: string}>('/health').then(result => setHealth(result.status === 'ok' ? 'online' : 'offline'), () => setHealth('offline'));
  }, [pathname]);
  return (
    <header className={styles.bar}>
      <div className={styles.where}>
        <span className={styles.workspace}>Roast Republic workspace</span>
        <span className={styles.sep}>/</span>
        <span className={styles.page}>{current?.label ?? 'Momentum Sense'}</span>
      </div>
      <div className={styles.right}>
        {demoMode && <span className={styles.asOf} title="Fixed dataset time. The app never reads the system clock.">
          Data as of {formatDateTimeIst(AS_OF_ISO)}
        </span>}
        {demoMode ? <StatusBadge tone="warn" title="All data is synthetic. Nothing here is live or measured."><FlaskConical size={12} /> Demo mode</StatusBadge> : <StatusBadge tone={health === 'online' ? 'ok' : 'warn'}>{health === 'online' ? 'Backend connected' : health === 'checking' ? 'Checking backend…' : 'Backend unavailable'}</StatusBadge>}
      </div>
    </header>
  );
}
