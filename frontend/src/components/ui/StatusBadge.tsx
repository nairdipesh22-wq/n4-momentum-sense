import type { ReactNode } from 'react';
import styles from './StatusBadge.module.css';

export type BadgeTone = 'ok' | 'warn' | 'risk' | 'info' | 'neutral' | 'accent';

export function StatusBadge({ tone = 'neutral', children, title }: { tone?: BadgeTone; children: ReactNode; title?: string }) {
  return <span className={`${styles.badge} ${styles[tone]}`} title={title}><span className={styles.dot} />{children}</span>;
}
