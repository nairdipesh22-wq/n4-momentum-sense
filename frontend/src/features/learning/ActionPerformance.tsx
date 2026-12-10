import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, DataTable, ProvenanceChip, StatusBadge, type Column } from '../../components/ui';
import type { Action, CampaignRecord } from '../../types';
import { formatInr } from '../../utils';
import { SMALL_SAMPLE_PLAYS } from '../decision/engine/config';
import { summariseByAction, type ActionSummary } from './history';

const num = (v: number | null, f: (n: number) => string) => (v == null ? 'n/a' : f(v));

export function ActionPerformance({ records, actions }: { records: CampaignRecord[]; actions: Action[] }) {
  const rows = summariseByAction(records);
  const name = (id: string) => actions.find(a => a.id === id)?.name ?? id;
  const cols: Column<ActionSummary>[] = [
    { key: 'a', header: 'Action type', render: s => <><code>{s.actionId}</code> {name(s.actionId)}</> },
    { key: 'n', header: 'Plays', render: s => <>{s.plays} {s.plays < SMALL_SAMPLE_PLAYS && <StatusBadge tone="warn" title={`Fewer than ${SMALL_SAMPLE_PLAYS} plays`}>Small sample</StatusBadge>}</> },
    { key: 'k', header: 'Primary KPI', render: s => s.kpis.join(', ') || 'n/a' },
    { key: 'aud', header: 'Median audience', render: s => num(s.medianAudience, v => Math.round(v).toLocaleString('en-IN')) },
    { key: 'c', header: 'Median cost', render: s => num(s.medianCostInr, formatInr) },
    { key: 'l', header: 'Median lift', render: s => num(s.medianLiftPct, v => `${v.toFixed(1)}%`) },
    { key: 'r', header: 'Median revenue per ₹', render: s => num(s.medianRevenuePerRupee, v => v.toFixed(2)) },
  ];
  const chart = rows.filter(r => r.medianLiftPct != null).map(r => ({ action: r.actionId, lift: r.medianLiftPct, n: r.plays, name: name(r.actionId) }));
  return (
    <Card title="Historical lift by action type" subtitle="Medians of the supplied records, recomputed here. Lift is measured against a holdout and uses each action's own KPI, so compare with care."
      action={<ProvenanceChip value="SYNTHETIC" />}>
      <div style={{ width: '100%', height: 240 }} role="img" aria-label="Median historical lift by action type, synthetic records">
        <ResponsiveContainer>
          <BarChart data={chart} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-border)" />
            <XAxis dataKey="action" tick={{ fontSize: 12, fill: 'var(--color-ink-500)' }} tickLine={false} axisLine={false} />
            <YAxis unit="%" tick={{ fontSize: 12, fill: 'var(--color-ink-500)' }} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: 'var(--color-accent-soft)' }} formatter={(v, _n, p) => [`${Number(v).toFixed(1)}% (n=${p.payload.n})`, 'Median lift, synthetic']} labelFormatter={l => `Action ${l}`} />
            <Bar dataKey="lift" isAnimationActive={false} fill="var(--chart-2)" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <DataTable columns={cols} rows={rows} rowKey={s => s.actionId} />
    </Card>
  );
}
