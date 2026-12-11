import type { ReactNode } from 'react';
import styles from './CostEstimate.module.css';

/**
 * Marks an estimated rupee amount. Use "highlight" for the headline estimate on a
 * card, and "inline" for estimates inside running text or table cells.
 */
export function CostEstimate({ children, variant = 'inline' }: { children: ReactNode; variant?: 'inline' | 'highlight' }) {
  return <strong className={variant === 'highlight' ? styles.highlight : styles.inline}>{children}</strong>;
}
