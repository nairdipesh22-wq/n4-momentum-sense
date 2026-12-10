import { ArrowUpRight, Gavel, Inbox, Layers, LoaderCircle, Radar, Users, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, DataState, Grid, StatTile } from '../components/ui';
import { ActivityTimeline } from '../features/overview/ActivityTimeline';
import { BrandActivityChart } from '../features/overview/BrandActivityChart';
import { CategoryBreakdown } from '../features/overview/CategoryBreakdown';
import { ChannelBreakdown } from '../features/overview/ChannelBreakdown';
import { TrendingCharts } from '../features/overview/TrendingCharts';
import { OverviewHeadlineCards } from '../features/overview/OverviewHeadlineCards';
import {
  activityByBrand, activityByChannel, budgetUtilization, categoryCounts, competitorsDetected, dailyActivity,
  pendingDecisions,
} from '../features/overview/selectors';
import { useEffect, useState } from 'react';
import { DemoScenarios } from '../features/demo/DemoScenarios';
import { markStep } from '../features/demo/journey';
import { api, demoMode, refreshLatestReplay, type CulturalCalendar, type TrendingSnapshot } from '../services/nxt24';
import { useDataService } from '../services';
import { useAsync, type AsyncState } from '../hooks';
import { useLiveScan } from '../hooks/useLiveScan';
import styles from '../features/overview/Overview.module.css';
import { CHANNEL_LABEL, formatInrCompact } from '../utils';

function sectionState<T>(result?: PromiseSettledResult<T>): AsyncState<T> {
  if (!result) return {status: 'loading'};
  if (result.status === 'fulfilled') return {status: 'ready', data: result.value};
  return {status: 'error', error: result.reason instanceof Error ? result.reason : new Error(String(result.reason))};
}

export function OverviewPage() {
  useEffect(() => markStep('overview'), []);
  const service = useDataService();
  const loadOverview = () =>
    Promise.all([service.getSignals(), service.getOffers(), service.getCompetitors(), service.getBudgets(), service.getCampaignCalendar()]);
  const loadCulture = () => demoMode ? Promise.resolve(null) : api<CulturalCalendar>('/api/cultural-events');
  const initialOverview = useAsync(loadOverview, [service]);
  const {state: live, refresh: refreshLive} = useLiveScan();
  const initialTrending = useAsync(() => demoMode ? Promise.resolve(null) :
    api<TrendingSnapshot>('/api/trending/latest'), []);
  const initialCulture = useAsync(loadCulture, []);
  const [latest, setLatest] = useState<{
    overview?: Awaited<ReturnType<typeof loadOverview>>;
    trending?: TrendingSnapshot;
    cultural?: CulturalCalendar | null;
  }>({});
  const [sensing, setSensing] = useState(false);
  const [senseMessage, setSenseMessage] = useState('');
  const state = latest.overview ? sectionState({status: 'fulfilled', value: latest.overview}) : initialOverview;
  const cultural = latest.cultural ? sectionState({status: 'fulfilled', value: latest.cultural}) : initialCulture;

  const trending = latest.trending ? sectionState({status: 'fulfilled', value: latest.trending}) : initialTrending;
  async function sense() {
    setSensing(true);
    setSenseMessage('');
    const minimumDelay = new Promise(resolve => setTimeout(resolve, 2300));
    const scan = refreshLive();
    const [overview, liveScan, calendar, searchTrends] = await Promise.allSettled([
      refreshLatestReplay().then(loadOverview),
      scan,
      scan.catch(() => null).then(loadCulture),
      api<TrendingSnapshot>('/api/trending', undefined, 'POST', AbortSignal.timeout(12000)),
      minimumDelay,
    ]);
    setLatest(previous => ({
      overview: overview.status === 'fulfilled' ? overview.value : previous.overview,
      trending: searchTrends.status === 'fulfilled' ? searchTrends.value : previous.trending,
      cultural: calendar.status === 'fulfilled' ? calendar.value : previous.cultural,
    }));
    const failures = [
      searchTrends.status === 'rejected' ? 'Trending refresh' : '',
      liveScan.status === 'rejected' ? 'Live Watch scan' : '',
      overview.status === 'rejected' ? 'Custom Signal refresh' : '',
      calendar.status === 'rejected' ? 'Cultural Events refresh' : '',
    ].filter(Boolean);
    setSenseMessage(failures.length ? `${failures.join(', ')} could not complete.` :
      liveScan.status === 'fulfilled' ? `Sense complete. ${liveScan.value.findings.length} live findings.` : '');
    setSensing(false);
  }
  return (
    <>
      <header className={styles.overviewHero}>
        <div>
          <p className={styles.heroEyebrow}>Roast Republic workspace</p>
          <h1>Overview</h1>
          <p className={styles.heroDescription}>Monitor competitor moves, market trends and cultural moments.</p>
        </div>
        <div className={styles.heroActions}>
          <Link to="/decision-studio" className={styles.heroLink}>Open Decision Studio <ArrowUpRight size={16} aria-hidden /></Link>
          {!demoMode && <button type="button" className={styles.senseButton}
            disabled={sensing} onClick={() => void sense()}>
            {sensing ? <LoaderCircle size={18} className={styles.senseSpinner} aria-hidden /> : <Radar size={18} aria-hidden />}
            {sensing ? 'Sensing…' : 'Sense'}
          </button>}
        </div>
      </header>
      {(sensing || senseMessage) && <p className={styles.senseStatus} role="status">{sensing ? 'Refreshing signals, search trends and cultural events…' : senseMessage}</p>}
      <OverviewHeadlineCards offers={state.status === 'ready' ? state.data[1].offers : undefined}
        offersUnavailable={state.status === 'error'} live={live} cultural={cultural} trending={trending} />
      <DataState state={state}>
        {([signalsFile, offersFile, competitorsFile, budgetsFile, calendarFile]) => {
          const signals = signalsFile.signals;
          const offers = offersFile.offers;
          const byChannel = activityByChannel(signals);
          const multi = offers.filter(o => o.messageCount > 1).length;
          const comp = competitorsDetected(competitorsFile.brands, offers);
          const pending = pendingDecisions(calendarFile.entries);
          const budget = budgetUtilization(budgetsFile.reactivePool);
          const currentMonth = budget.rows.find(r => r.isCurrent);
          const categories = categoryCounts(offers);

          return (
            <>
              {demoMode && <DemoScenarios />}

              <section className={styles.overviewSection} aria-labelledby="replay-metrics">
              <h2 id="replay-metrics">Workbook replay metrics</h2>
              <Grid min={13}>
                <StatTile to={demoMode ? "/signals" : "/manual-signals"} icon={<Inbox size={18} />} label="Signal records" value={signals.length}
                  hint={byChannel.map(c => `${c.messages} ${CHANNEL_LABEL[c.channel]}`).join(' · ')} />
                <StatTile to={demoMode ? "/signals" : "/manual-signals"} icon={<Layers size={18} />} label="Unique competitor offers" value={offers.length}
                  hint={`${multi} seen in more than one message`} />
                <StatTile to={demoMode ? "/signals" : "/manual-signals"} icon={<Users size={18} />} label="Competitors detected" value={comp.detected.length}
                  hint={comp.profiledWithoutSignals.length ? `${comp.profiledWithoutSignals.map(b => b.name).join(', ')}: profiled, no signals` : 'All profiled competitors seen'} />
                <StatTile to="/decision-studio" icon={<Gavel size={18} />} label="Calendar decisions · Reference" value={pending.length}
                  hint={pending.length ? pending.map(p => p.name).join(', ') : 'None open in the calendar'} />
                <StatTile to="/decision-studio" icon={<Wallet size={18} />} label={`Reference budget left${currentMonth ? `, ${currentMonth.month}` : ''}`}
                  value={formatInrCompact(currentMonth?.remainingInr ?? budget.remaining)}
                  hint={currentMonth ? `${formatInrCompact(currentMonth.committedInr)} of ${formatInrCompact(currentMonth.budgetInr)} committed` : 'All months'} />
              </Grid>
              </section>

              <Grid min={24} gap="lg">
                <Card title="Activity by competitor" subtitle="Messages received and distinct offers behind them">
                  <BrandActivityChart rows={activityByBrand(offers)} />
                </Card>
                <div style={{ display: 'grid', gap: 'var(--space-5)', alignContent: 'start' }}>
                  <Card title="Activity by channel" subtitle="Share of the captured messages">
                    <ChannelBreakdown rows={byChannel} />
                  </Card>
                  <Card title="Signal categories" subtitle="Distinct offers by type">
                    <CategoryBreakdown rows={categories} total={offers.length} />
                  </Card>
                </div>
              </Grid>

              <Card title="Market activity timeline" subtitle="Competitor messages received per day on the seed accounts, up to the snapshot">
                <ActivityTimeline days={dailyActivity(signals)} />
              </Card>
              {/* Recent signals, calendar reference, budget utilization and calendar review panels are temporarily hidden. */}
            </>
          );
        }}
      </DataState>
      {trending.status === 'ready' && trending.data && <TrendingCharts snapshot={trending.data} />}
    </>
  );
}
