import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import styles from './StatTile.module.css';

interface StatTileProps { label: string; value: ReactNode; hint?: string; icon?: ReactNode; to?: string }

export function StatTile({ label, value, hint, icon, to }: StatTileProps) {
  const body = (
    <>
      <div className={styles.top}>
        <span className={styles.label}>{label}</span>
        {icon && <span className={styles.icon}>{icon}</span>}
      </div>
      <div className={styles.value}>{value}</div>
      {hint && <div className={styles.hint}>{hint}</div>}
      {to && <ArrowUpRight size={14} className={styles.go} aria-hidden />}
    </>
  );
  return to ? <Link to={to} className={`${styles.tile} ${styles.link}`}>{body}</Link> : <div className={styles.tile}>{body}</div>;
}
