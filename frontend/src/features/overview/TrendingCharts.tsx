import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, Grid } from '../../components/ui';
import { useAsync } from '../../hooks';
import { api, type TrendingDay, type TrendingSnapshot } from '../../services/nxt24';
import styles from './Overview.module.css';

const NEWS = 'Google News articles';
const SEARCH = 'Google Trends topics';
const countAxis = {allowDecimals: false, tickLine: false, axisLine: false};
const keywordKey = (keyword: string) => keyword.toLowerCase().replaceAll('é', 'e')
  .replace(/^(cafes|coffees|lattes|cappuccinos|coffee bites)$/, value => value.slice(0, -1))
  .replace(/^coffee[ -]*bite$/, 'coffee bite');

function total(counts: Record<string, number> | null, keyword: string) {
  if (counts === null) return null;
  return keyword ? counts[keyword] ?? 0 : Object.values(counts).reduce((sum, count) => sum + count, 0);
}

export function TrendingCharts({snapshot}: {snapshot: TrendingSnapshot}) {
  const navigate = useNavigate();
  const history = useAsync(() => api<{days: TrendingDay[]}>('/api/trending/history'), [snapshot.captured_at]);
  const [keyword, setKeyword] = useState('');
  const keywords = snapshot.keywords.map(label => {
    const items = snapshot.items.filter(item => keywordKey(item.keyword) === keywordKey(label));
    return {
      label,
      news: snapshot.unavailable.includes('Google News') ? null : items.filter(item => item.source === 'Google News').length,
      search: snapshot.unavailable.includes('Google Trends') ? null : items.filter(item => item.source === 'Google Trends').length,
    };
  }).sort((a,b) => ((b.news ?? 0) + (b.search ?? 0)) - ((a.news ?? 0) + (a.search ?? 0)));
  const triggerCounts = new Map<string, number>();
  let unmatched = 0;
  for (const item of snapshot.items) {
    const id = item.trigger_mapping?.id;
    if (id) triggerCounts.set(id, (triggerCounts.get(id) ?? 0) + 1);
    else unmatched++;
  }
  const triggers = [...triggerCounts].sort(([a,countA],[b,countB]) => countB-countA || a.localeCompare(b))
    .map(([id,count]) => ({label: id, count}));
  const timeline: {day: string; news: number | null; search: number | null}[] = [];
  const saved = history.status === 'ready' ? history.data.days : [];
  if (saved.length) {
    const byDay = new Map(saved.map(row => [row.day,row]));
    const end = Date.parse(saved.at(-1)!.day);
    for (let date = Date.parse(saved[0].day); date <= end; date += 86_400_000) {
      const day = new Date(date).toISOString().slice(0,10);
      const row = byDay.get(day);
      timeline.push({day, news: total(row?.news ?? null, keyword), search: total(row?.search ?? null, keyword)});
    }
  }

  return <section className={styles.trendingCharts} aria-labelledby="trending-analytics">
    <h2 id="trending-analytics">Trending analytics</h2>
    <Grid min={24} gap="lg">
      <Card title="Signals by keyword" subtitle="Results in the latest India scan">
        <div className={styles.trendingPlot} role="group" aria-label="Keyword count bar chart">
          <ResponsiveContainer>
            <BarChart data={keywords} layout="vertical" margin={{right: 18}}>
              <CartesianGrid horizontal={false} stroke="var(--color-border)" />
              <XAxis type="number" {...countAxis} />
              <YAxis type="category" dataKey="label" width={95} tickLine={false} axisLine={false} />
              <Tooltip /><Legend />
              <Bar dataKey="news" name={NEWS} fill="var(--chart-1)" radius={[0,4,4,0]} isAnimationActive={false} />
              <Bar dataKey="search" name={SEARCH} fill="var(--chart-6)" radius={[0,4,4,0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {!!snapshot.unavailable.length && <p className={styles.muted}>{snapshot.unavailable.join(', ')} unavailable in this scan.</p>}
      </Card>
      <Card title="Signals by trigger ID" subtitle="Possible playbook matches in the latest scan">
        {triggers.length ? <div className={styles.trendingPlot} role="group" aria-label="Trigger ranking bar chart">
          <ResponsiveContainer>
            <BarChart data={triggers} layout="vertical" margin={{right: 18}}>
              <CartesianGrid horizontal={false} stroke="var(--color-border)" />
              <XAxis type="number" {...countAxis} />
              <YAxis type="category" dataKey="label" width={60} tickLine={false} axisLine={false} />
              <Tooltip />
              <Bar dataKey="count" name="Possible matches" fill="var(--chart-3)" radius={[0,4,4,0]} isAnimationActive={false}
                cursor="pointer" onClick={entry => navigate(`/trending?trigger=${encodeURIComponent(String(entry.payload.label))}`)} />
            </BarChart>
          </ResponsiveContainer>
        </div> : <p>No possible trigger matches in this scan.</p>}
        <p className={styles.muted}>{snapshot.trigger_mapping_status === 'workbook_unavailable' ?
          'Trigger workbook unavailable.' : `${unmatched} with no supported trigger.`}</p>
        <div className={styles.trendingTriggerLinks}>
          {triggers.map(trigger => <Link key={trigger.label} className={styles.link} to={`/trending?trigger=${encodeURIComponent(trigger.label)}`}>
            {trigger.label} · {trigger.count}
          </Link>)}
          <Link className={styles.link} to="/trending">Open Trending signals</Link>
        </div>
      </Card>
    </Grid>
    <Card title="Keyword activity over time" subtitle="Counts from the latest saved scan per IST day · last 14 days"
      action={<label>Keyword <select aria-label="Filter timeline by keyword" value={keyword} onChange={e => setKeyword(e.target.value)}>
        <option value="">All keywords</option>
        {snapshot.keywords.map(label => <option key={label} value={keywordKey(label)}>{label}</option>)}
      </select></label>}>
      {history.status === 'loading' && <p role="status">Loading scan history…</p>}
      {history.status === 'error' && <p role="status">Scan history unavailable.</p>}
      {history.status === 'ready' && !saved.length && <p>No saved scans in this period.</p>}
      {timeline.length > 0 && <>
        <div className={styles.trendingPlot} role="group" aria-label="Keyword activity timeline">
          <ResponsiveContainer>
            <LineChart data={timeline} margin={{top: 8, right: 22, bottom: 4}}>
              <CartesianGrid vertical={false} stroke="var(--color-border)" />
              <XAxis dataKey="day" tickFormatter={day => new Intl.DateTimeFormat('en-IN', {
                day: 'numeric', month: 'short', timeZone: 'UTC',
              }).format(new Date(day))} />
              <YAxis {...countAxis} />
              <Tooltip /><Legend />
              <Line dataKey="news" name={NEWS} stroke="var(--chart-1)" strokeWidth={2} dot={{r: 4}} isAnimationActive={false} />
              <Line dataKey="search" name={SEARCH} stroke="var(--chart-6)" strokeWidth={2} dot={{r: 4}} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className={styles.muted}>{saved.length === 1 ? 'One saved scan day. A trend line needs scans on more than one day.' :
          'Days without a scan and unavailable sources appear as gaps.'}</p>
      </>}
    </Card>
  </section>;
}
