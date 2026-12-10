import styles from './Overview.module.css';

export function CategoryBreakdown({ rows, total }: { rows: { id: string; label: string; family: string; offers: number }[]; total: number }) {
  return (
    <>
      <ul className={styles.rows}>
        {rows.map(r => (
          <li key={r.id} className={styles.row}>
            <div className={styles.rowTop}><span>{r.label}</span><span>{r.offers} <span className={styles.muted}>of {total}</span></span></div>
            <div className={styles.bar} title={`Trigger family: ${r.family}`}><div className={styles.barFill} style={{ width: `${(r.offers / total) * 100}%` }} /></div>
          </li>
        ))}
      </ul>
      <p className={styles.footnote}>Grouped by keyword rules on offer summaries and named after trigger signal families. The source data has no category field, so treat this as a heuristic.</p>
    </>
  );
}
