import { useEffect, useState } from 'react';
import { Card, CostEstimate, PageHeader, StatusBadge } from '../components/ui';
import { api, type HistoryEntry } from '../services/nxt24';
import { actionRoleLabel, errorText, ist, money, percent } from './ConnectedDecision';
import s from './Connected.module.css';

const PAGE_SIZE = 20;
const filters = [
  {value: 'all', label: 'All activity'},
  {value: 'review', label: 'Decisions'},
  {value: 'feedback', label: 'Feedback'},
] as const;
const dayFormat = new Intl.DateTimeFormat('en-IN', {dateStyle: 'long', timeZone: 'Asia/Kolkata'});
type HistoryPageData = {entries: HistoryEntry[]; related_action_entries?: HistoryEntry[]; has_more: boolean};
const entryId = (entry: HistoryEntry) => [entry.review_id, entry.kind, entry.recorded_at, entry.feedback?.id].join(':');
const actionOrder = (role?: string | null) => role === 'default' ? 0 : role === 'alternative' ? 1 : 2;

function HistoryCard({entry, grouped = false}: {entry: HistoryEntry; grouped?: boolean}) {
  const isAction = entry.review_scope === 'action_option';
  const point = isAction ? entry.action_points?.[0] : undefined;
  const status = entry.status ?? entry.feedback?.provenance ?? entry.kind;
  const measures = entry.feedback ? [
    entry.feedback.actual_spend == null ? '' : money(entry.feedback.actual_spend) + ' actual spend',
    entry.feedback.engagement_change_pct == null ? '' : entry.feedback.engagement_change_pct + '% engagement change',
    entry.feedback.clicks == null ? '' : entry.feedback.clicks + ' clicks',
    entry.feedback.conversions == null ? '' : entry.feedback.conversions + ' conversions',
  ].filter(Boolean) : [];

  return <Card className={s.historyCard}
    title={grouped && entry.action_role ? actionRoleLabel(entry.action_role) : entry.signal_name || entry.event_id}
    subtitle={ist(entry.recorded_at) + ' IST'}
    action={<StatusBadge tone={status === 'approved' ? 'ok' : status === 'rejected' ? 'risk' : 'info'}>
      {isAction && status === 'approved' ? 'Accepted' : status.replaceAll('_', ' ')}
    </StatusBadge>}>
    {!grouped && entry.signal_description && entry.signal_description !== entry.signal_name &&
      <p className={s.historyDescription}>{entry.signal_description}</p>}
    <div className={s.historyMeta}>
      <strong>{point ? `${point.action_id} · ${point.name}` : entry.action_id}</strong>
      {!grouped && entry.action_role && <span className={s.signalTag}>{actionRoleLabel(entry.action_role)}</span>}
      {!grouped && <span className={s.signalTag}>{entry.trigger_id === 'UNMATCHED' ? 'No supported trigger' : entry.trigger_id}</span>}
      <CostEstimate>{money(entry.total_cost_inr)}</CostEstimate>
    </div>
    {entry.reviewer && <p className={s.historyByline}>Reviewed by {entry.reviewer}</p>}
    {!isAction && !!entry.action_points?.length && <details className={s.historyOptions}>
      <summary>Action options</summary>
      <ul className={s.historyActions}>{entry.action_points.map(option =>
        <li key={option.role + option.action_id}><small>{actionRoleLabel(option.role)}</small> {option.action_id} · {option.name} · <CostEstimate>{money(option.total_cost_inr)}</CostEstimate>{option.expected_roi_pct != null && <> · expected ROI {percent(option.expected_roi_pct)}</>}</li>)}</ul>
    </details>}
    {entry.reason && <blockquote className={s.historyComment}><strong>Comment</strong><p>{entry.reason}</p></blockquote>}
    {entry.feedback && <blockquote className={s.historyComment}>
      <strong>Feedback</strong>
      {entry.feedback.comments && <p>{entry.feedback.comments}</p>}
      {!!measures.length && <p>{measures.join(' · ')}</p>}
    </blockquote>}
  </Card>;
}

function ActionHistoryGroup({entries}: {entries: HistoryEntry[]}) {
  const latest = entries[0];
  const description = entries.find(entry => entry.signal_description)?.signal_description;
  const ordered = [...entries].sort((a,b) => actionOrder(a.action_role) - actionOrder(b.action_role));
  return <Card className={s.historySignalGroup} title={latest.signal_name || latest.event_id}
    subtitle={`${entries.length} action ${entries.length === 1 ? 'response' : 'responses'} · ${latest.trigger_id}`}>
    {description && description !== latest.signal_name && <p className={s.historyDescription}>{description}</p>}
    <div className={s.historyActionGroup}>
      {ordered.map(entry => <HistoryCard key={entryId(entry)} entry={entry} grouped />)}
    </div>
  </Card>;
}

export function ConnectedHistory() {
  const [kind,setKind] = useState<(typeof filters)[number]['value']>('all');
  const [offset,setOffset] = useState(0);
  const [data,setData] = useState<HistoryPageData>();
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    api<HistoryPageData>(`/api/decision-history?kind=${kind}&offset=${offset}&limit=${PAGE_SIZE}`)
      .then(value => {
        if (!active) return;
        setData(previous => {
          const entries = new Map((offset ? previous?.entries ?? [] : []).map(entry => [entryId(entry), entry]));
          for (const entry of [...value.entries, ...(value.related_action_entries ?? [])]) entries.set(entryId(entry), entry);
          return {...value, entries: [...entries.values()].sort((a,b) => b.recorded_at.localeCompare(a.recorded_at))};
        });
      }, error => {if (active) setError(errorText(error));})
      .finally(() => {if (active) setLoading(false);});
    return () => {active = false;};
  }, [kind,offset]);
  function changeFilter(next: (typeof filters)[number]['value']) {
    if (kind === next) return;
    setError(''); setData(undefined); setLoading(true); setOffset(0); setKind(next);
  }
  const records = new Map<string, HistoryEntry[]>();
  for (const entry of data?.entries ?? []) {
    const id = entry.kind === 'review' && entry.action_group_id ? entry.action_group_id : entryId(entry);
    const existing = records.get(id) ?? [];
    existing.push(entry);
    records.set(id, existing);
  }
  const groups = new Map<string, HistoryEntry[][]>();
  for (const entries of records.values()) {
    const day = dayFormat.format(new Date(entries[0].recorded_at));
    const existing = groups.get(day) ?? [];
    existing.push(entries);
    groups.set(day, existing);
  }

  return <div className={s.stack}>
    <PageHeader stage="Record" title="Decision History"
      description="Trace action responses, approvals and feedback back to the original signal." />
    <div className={s.historyToolbar}>
      <div role="group" aria-label="History activity filter" className={s.historyFilters}>
        {filters.map(filter => <button type="button" key={filter.value} aria-pressed={kind === filter.value}
          onClick={() => changeFilter(filter.value)}>{filter.label}</button>)}
      </div>
      {!!records.size && <small>{records.size} {records.size === 1 ? 'record' : 'records'} shown</small>}
    </div>
    {error && <p role="alert">{error}</p>}
    {loading && <p role="status">Loading history…</p>}
    {data && <>
      {!data.entries.length && <Card title="No activity recorded"><p>Saved reviews and feedback appear here.</p></Card>}
      {[...groups].map(([day,entries]) => <section key={day} className={s.historyGroup} aria-label={day}>
        <h2>{day}</h2>
        {entries.map(record => record[0].action_group_id && record[0].kind === 'review'
          ? <ActionHistoryGroup key={record[0].action_group_id} entries={record} />
          : <HistoryCard key={entryId(record[0])} entry={record[0]} />)}
      </section>)}
      {data.has_more && <div className={s.historyToolbar}>
        <button type="button" disabled={loading || !!error} onClick={() => {setLoading(true); setOffset(offset + PAGE_SIZE);}}>Load older records</button>
      </div>}
    </>}
  </div>;
}
