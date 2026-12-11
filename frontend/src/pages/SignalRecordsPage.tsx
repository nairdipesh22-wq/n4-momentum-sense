import { Card, PageHeader } from '../components/ui';
import { useAsync } from '../hooks';
import { useDataService } from '../services';
import { api, type ManualSignal } from '../services/nxt24';
import { ist } from './ConnectedDecision';
import s from './Connected.module.css';

/** Every signal record the Overview counts: replay messages plus manual signals, from the same sources. */
export function SignalRecordsPage() {
  const service = useDataService();
  const records = useAsync(() => Promise.all([
    service.getSignals(),
    api<{signals: ManualSignal[]}>('/api/manual-signals').then(result => result.signals),
  ]), [service]);
  const total = records.status === 'ready' ? records.data[0].signals.length + records.data[1].length : 0;
  return <div className={s.stack}>
    <PageHeader stage="Sense" title="Signal records"
      description="Every message from the latest workbook replay and every manual signal. The count matches the Overview." />
    {records.status === 'loading' && <p role="status">Loading signal records…</p>}
    {records.status === 'error' && <p role="alert">{records.error.message}</p>}
    {records.status === 'ready' && <Card title={`${total} signal records`}>
      {total ? <div className={s.tableWrap}><table className={s.recordTable}>
        <thead><tr><th>Record</th><th>Channel</th><th>Competitor</th><th>Offer</th><th>Received (IST)</th>
          <th>Metros</th><th>Trigger</th><th>Provenance</th><th>Source</th></tr></thead>
        <tbody>
          {records.data[0].signals.map(signal => <tr key={signal.id}>
            <td>{signal.id}</td><td>{signal.channel}</td><td>{signal.brandName}</td><td>{signal.offerId}</td>
            <td>{ist(signal.receivedAt)}</td><td>{signal.receivedInSeedMetros.join(', ') || '—'}</td>
            <td>{signal.triggerMapping?.id ?? 'None'}</td><td>{signal.provenance}</td>
            <td>{signal.source.workbook} · {signal.source.sheet} · row {signal.source.row}</td>
          </tr>)}
          {records.data[1].map(manual => <tr key={manual.signal_id}>
            <td>{manual.signal_id}</td><td>Manual</td><td>—</td><td>{manual.title}</td>
            <td>{manual.captured_at ? ist(manual.captured_at) : '—'}</td><td>—</td>
            <td>{manual.analysis?.decision?.trigger_id ?? 'None'}</td><td>{manual.provenance}</td>
            <td>Manual Signals{manual.source_url ? ' · ' + manual.source_url : ''}</td>
          </tr>)}
        </tbody>
      </table></div> : <p>No signal records in the latest replay.</p>}
    </Card>}
  </div>;
}
