import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CHANNEL_COLOR, CHANNEL_LABEL, CHANNELS, formatDate } from '../../utils';
import type { DayActivity } from './selectors';

export function ActivityTimeline({ days }: { days: DayActivity[] }) {
  const data = days.map(d => ({ ...d, label: formatDate(d.day).replace(/ \d{4}$/, '') }));
  return (
    <div style={{ width: '100%', height: 260 }} role="img" aria-label="Competitor messages received per day">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-border)" />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--color-ink-500)' }} tickLine={false} axisLine={false} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--color-ink-500)' }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: 'var(--color-accent-soft)' }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          {CHANNELS.map((c, i) => (
            <Bar key={c} dataKey={c} name={CHANNEL_LABEL[c]} stackId="a" fill={CHANNEL_COLOR[c]} isAnimationActive={false}
              radius={i === CHANNELS.length - 1 ? [4, 4, 0, 0] : 0} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
