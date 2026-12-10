import type { ReactNode } from 'react';
import styles from './Grid.module.css';

/** Responsive grid: `min` is the minimum column width in rem. */
export function Grid({ children, min = 14, gap = 'md' }: { children: ReactNode; min?: number; gap?: 'md' | 'lg' }) {
  return <div className={`${styles.grid} ${gap === 'lg' ? styles.lg : ''}`} style={{ ['--min' as string]: `${min}rem` }}>{children}</div>;
}
