import { Card, ProvenanceChip } from '../../components/ui';
import styles from './Learning.module.css';

/** Three kinds of result data that must never be mixed up. */
export function DataClassLegend() {
  return (
    <Card title="What the numbers on this page are" subtitle="Three different kinds of data. None of it is a measured outcome for a play created in this tool.">
      <ul className={styles.legend}>
        <li><ProvenanceChip value="SYNTHETIC" /><div><strong>Supplied historical campaign records</strong><p>69 rows from the dataset's Campaign History sheet. The dataset README says these sample records are synthetic: invented values, not real Roast Republic results.</p></div></li>
        <li><ProvenanceChip value="DEMO" /><div><strong>Synthetic demo feedback</strong><p>Approve, reject or modify notes that you type in this browser, plus three illustrative notes from the dataset. They show how the feedback loop would work. They carry no metrics.</p></div></li>
        <li><span className={styles.future}>Future</span><div><strong>Actual measured campaign outcomes</strong><p>None exist. Plays created here are never sent, so nothing is measured. A future integration with live campaign data would supply these, and they would be shown separately.</p></div></li>
      </ul>
    </Card>
  );
}
