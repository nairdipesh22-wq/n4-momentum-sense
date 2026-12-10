import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { BrandActivity } from './selectors';

export function BrandActivityChart({ rows }: { rows: BrandActivity[] }) {
  return (
    <div style={{ width: '100%', height: 56 + rows.length * 44 }} role="img" aria-label="Messages and offers per competitor">
      <ResponsiveContainer>
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }} barGap={2}>
          <CartesianGrid horizontal={false} stroke="var(--color-border)" />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--color-ink-500)' }} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="brand" width={110} tick={{ fontSize: 12, fill: 'var(--color-ink-700)' }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: 'var(--color-accent-soft)' }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="messages" name="Messages" fill="var(--chart-1)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
          <Bar dataKey="offers" name="Distinct offers" fill="var(--chart-6)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
