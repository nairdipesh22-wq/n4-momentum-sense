import { useMemo, useState } from 'react';
import { Card, DataTable, ProvenanceChip, StatusBadge, type Column } from '../../components/ui';
import type { Action, CampaignRecord } from '../../types';
import { formatDate, formatInr, formatNumber } from '../../utils';
import styles from './Learning.module.css';

const dash = (v: number | null | undefined, f: (n: number) => string = String) => (v == null ? 'n/a' : f(v));

export function HistoryTable({ records, actions }: { records: CampaignRecord[]; actions: Action[] }) {
  const [kind, setKind] = useState<'all' | 'reactive_play' | 'baseline_promotion'>('all');
  const [action, setAction] = useState('all');
  const [q, setQ] = useState('');
  const name = (id: string | null) => actions.find(a => a.id === id)?.name ?? null;
  const rows = useMemo(() => records.filter(r =>
    (kind === 'all' || r.kind === kind) && (action === 'all' || r.actionId === action) &&
    (!q.trim() || `${r.id} ${r.name} ${r.primaryKpi ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))), [records, kind, action, q]);
  const cols: Column<CampaignRecord>[] = [
    { key: 'id', header: 'Record', render: r => <><strong>{r.id}</strong><br /><span className={styles.muted}>{r.name}</span></> },
    { key: 'kind', header: 'Type', render: r => <StatusBadge tone={r.kind === 'reactive_play' ? 'info' : 'neutral'}>{r.kind === 'reactive_play' ? 'Reactive play' : 'Baseline promotion'}</StatusBadge> },
    { key: 'action', header: 'Action type', render: r => (r.actionId ? <><code>{r.actionId}</code> {name(r.actionId)}</> : 'n/a') },
    { key: 'dates', header: 'Dates', render: r => `${formatDate(r.startDate)} to ${formatDate(r.endDate)}` },
    { key: 'aud', header: 'Audience', render: r => <>{dash(r.audienceSize, formatNumber)}<br /><span className={styles.muted}>{r.segmentId ?? 'n/a'} · {r.regionScope ?? 'n/a'}{r.holdoutPct != null ? ` · ${r.holdoutPct}% holdout` : ''}</span></> },
    { key: 'ch', header: 'Channels', render: r => r.channels.join(', ') || 'n/a' },
    { key: 'cost', header: 'Cost', render: r => dash(r.costInr, formatInr) },
    { key: 'kpi', header: 'Primary KPI', render: r => r.primaryKpi ?? 'n/a' },
    { key: 'lift', header: 'Lift vs holdout', render: r => dash(r.liftVsHoldoutPct, v => `${v}%`) },
    { key: 'rev', header: 'Incremental revenue', render: r => dash(r.incrementalRevenueInr, formatInr) },
    { key: 'roi', header: 'Revenue per ₹ cost', render: r => dash(r.revenuePerCostRupee, v => v.toFixed(2)) },
    { key: 'lead', header: 'Signal to launch', render: r => dash(r.signalToLaunchHours, v => `${v} h`) },
  ];
  return (
    <Card title="Previous campaigns" subtitle="Supplied dataset records. Baseline promotions have no cost or revenue recorded."
      action={<ProvenanceChip value="SYNTHETIC" />}>
      <div className={styles.filters}>
        <label>Type<select value={kind} onChange={e => setKind(e.target.value as typeof kind)}><option value="all">All</option><option value="reactive_play">Reactive plays</option><option value="baseline_promotion">Baseline promotions</option></select></label>
        <label>Action type<select value={action} onChange={e => setAction(e.target.value)}><option value="all">All</option>{[...new Set(records.map(r => r.actionId).filter((x): x is string => !!x))].sort().map(id => <option key={id} value={id}>{id} {name(id)}</option>)}</select></label>
        <label>Search<input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Name, ID or KPI" /></label>
        <span className={styles.muted}>{rows.length} of {records.length} records</span>
      </div>
      <div className={styles.wide}><DataTable columns={cols} rows={rows} rowKey={r => r.id} /></div>
    </Card>
  );
}
