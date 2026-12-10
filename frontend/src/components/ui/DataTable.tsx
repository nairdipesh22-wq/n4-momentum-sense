import type { ReactNode } from 'react';
import styles from './DataTable.module.css';

export interface Column<T> { key: string; header: string; render: (row: T) => ReactNode }

export function DataTable<T>({ columns, rows, rowKey }: { columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string }) {
  return (
    <div className={styles.wrap}>
      <table className={styles.table}>
        <thead><tr>{columns.map(c => <th key={c.key}>{c.header}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={rowKey(r)}>{columns.map(c => <td key={c.key}>{c.render(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
