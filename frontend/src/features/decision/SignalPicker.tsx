import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Offer } from '../../types';
import styles from './SignalPicker.module.css';

/** Pick one signal (consolidated offer) to analyse. */
export function SignalPicker({ offers, selectedId }: { offers: Offer[]; selectedId: string | undefined }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return offers.filter(o => !n || `${o.id} ${o.brandName} ${o.summary ?? ''}`.toLowerCase().includes(n));
  }, [offers, q]);
  return (
    <nav className={styles.picker} aria-label="Choose a signal to analyse">
      <label className={styles.search}>
        <Search size={14} aria-hidden />
        <input type="search" placeholder="Search signals" value={q} onChange={e => setQ(e.target.value)} aria-label="Search signals" />
      </label>
      <ul>
        {list.map(o => (
          <li key={o.id}>
            <Link to={`/decision-studio/${o.id}`} className={o.id === selectedId ? styles.active : ''} aria-current={o.id === selectedId ? 'true' : undefined}>
              <span className={styles.brand}>{o.brandName} <code>{o.id}</code></span>
              <span className={styles.sum}>{o.summary ?? 'No summary'}</span>
            </Link>
          </li>
        ))}
        {list.length === 0 && <li className={styles.none}>No signals match.</li>}
      </ul>
    </nav>
  );
}
