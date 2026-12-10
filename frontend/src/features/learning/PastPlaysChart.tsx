import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Action } from '../../types';

export function PastPlaysChart({ actions }: { actions: Action[] }) {
  const data = actions.filter(a => (a.history.pastPlaysN ?? 0) > 0).map(a => ({ action: a.id, plays: a.history.pastPlaysN, name: a.name }));
  return (
    <div style={{ width: '100%', height: 240 }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-border)" />
          <XAxis dataKey="action" tick={{ fontSize: 12, fill: 'var(--color-ink-500)' }} tickLine={false} axisLine={false} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--color-ink-500)' }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: 'var(--color-accent-soft)' }} formatter={(v) => [v, 'Past plays']} labelFormatter={(l) => `Action ${l}`} />
          <Bar dataKey="plays" isAnimationActive={false} fill="var(--chart-2)" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
