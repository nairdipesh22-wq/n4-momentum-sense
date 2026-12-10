import { useEffect, useState } from 'react';
import { Card, PageHeader, StatusBadge } from '../components/ui';
import { api, type HistoryEntry } from '../services/nxt24';
import { errorText, ist, money } from './ConnectedDecision';
import s from './Connected.module.css';

export function ConnectedHistory() {
  const [kind,setKind] = useState('all');
  const [offset,setOffset] = useState(0);
  const [data,setData] = useState<{entries: HistoryEntry[]; has_more:boolean}>();
  const [error,setError] = useState('');
  useEffect(() => {
    let active = true;
    api<{entries: HistoryEntry[];has_more:boolean}>('/api/decision-history?kind=' + kind + '&offset=' + offset)
      .then(value => {if (active) setData(value);}, error => {if (active) setError(errorText(error));});
    return () => {active = false;};
  }, [kind,offset]);
  function page(next: number) {setError('');setData(undefined);setOffset(next);}
  return <div className={s.stack}>
    <PageHeader stage="Record" title="Decision History"
      description="See saved decisions and feedback across replay and manual signals." />
    <Card title="Activity filter"><div className={s.form}><label>Type<select value={kind} onChange={e => {
      if (kind !== e.target.value) {page(0);setKind(e.target.value);}
    }}><option value="all">All activity</option><option value="review">Reviews</option><option value="feedback">Feedback</option></select></label></div></Card>
    {error ? <p role="alert">{error}</p> : !data ? <p role="status">Loading history…</p> : <>
      {!data.entries.length && <Card title="No activity recorded"><p>Saved reviews and feedback appear here.</p></Card>}
      {data.entries.map((entry,index) => <Card key={entry.review_id + index} title={entry.event_id + ' · ' + entry.action_id} subtitle={ist(entry.recorded_at) + ' IST'}>
        <StatusBadge>{entry.status ?? entry.feedback?.provenance ?? entry.kind}</StatusBadge>
        <p>{entry.trigger_id} · {money(entry.total_cost_inr)} estimated · {entry.reviewer} {entry.reason}</p>
        {entry.feedback && <><p>{entry.feedback.comments}</p>
          <p>{[
            entry.feedback.actual_spend == null ? '' : money(entry.feedback.actual_spend) + ' actual spend',
            entry.feedback.engagement_change_pct == null ? '' : entry.feedback.engagement_change_pct + '% engagement change',
            entry.feedback.clicks == null ? '' : entry.feedback.clicks + ' clicks',
            entry.feedback.conversions == null ? '' : entry.feedback.conversions + ' conversions',
          ].filter(Boolean).join(' · ')}</p></>}
      </Card>)}
      <div className={s.form}>{offset > 0 && <button onClick={() => page(offset - 20)}>Previous</button>}{data.has_more && <button onClick={() => page(offset + 20)}>Next</button>}</div>
    </>}
  </div>;
}
