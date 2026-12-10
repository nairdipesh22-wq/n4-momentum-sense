import type { ReactNode } from 'react';
import type { AsyncState } from '../../hooks';
import styles from './DataState.module.css';

/** Renders loading / error states, then children(data) when ready. */
export function DataState<T>({ state, children }: { state: AsyncState<T>; children: (data: T) => ReactNode }) {
  if (state.status === 'loading') return <div className={styles.box} role="status">Loading data…</div>;
  if (state.status === 'error') return <div className={`${styles.box} ${styles.error}`} role="alert">Could not load data: {state.error.message}</div>;
  return <>{children(state.data)}</>;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}
