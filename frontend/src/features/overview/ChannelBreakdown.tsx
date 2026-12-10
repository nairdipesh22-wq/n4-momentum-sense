import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { CHANNEL_COLOR, CHANNEL_LABEL } from '../../utils';
import type { SignalChannel } from '../../types';
import styles from './Overview.module.css';

export function ChannelBreakdown({ rows }: { rows: { channel: SignalChannel; messages: number }[] }) {
  const total = rows.reduce((a, r) => a + r.messages, 0);
  return (
    <div className={styles.split}>
      <div style={{ width: 150, height: 150 }} role="img" aria-label="Messages by channel">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={rows} dataKey="messages" nameKey="channel" innerRadius={44} outerRadius={70} paddingAngle={2} isAnimationActive={false} stroke="none">
              {rows.map(r => <Cell key={r.channel} fill={CHANNEL_COLOR[r.channel]} />)}
            </Pie>
            <Tooltip formatter={(v, _n, p) => [v, CHANNEL_LABEL[(p.payload as { channel: SignalChannel }).channel]]} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className={styles.legend}>
        {rows.map(r => (
          <li key={r.channel}>
            <span className={styles.swatch} style={{ background: CHANNEL_COLOR[r.channel] }} />
            {CHANNEL_LABEL[r.channel]}
            <span className={styles.legendValue}>{r.messages} <span className={styles.muted}>({total ? Math.round((r.messages / total) * 100) : 0}%)</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
