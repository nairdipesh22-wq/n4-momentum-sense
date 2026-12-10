import { CalendarClock, Gavel, Inbox, Layers, Users, Wallet } from 'lucide-react';
import { Card, DataState, Grid, PageHeader, StatTile } from '../components/ui';
import { ActivityTimeline } from '../features/overview/ActivityTimeline';
import { BrandActivityChart } from '../features/overview/BrandActivityChart';
import { BudgetUtilization } from '../features/overview/BudgetUtilization';
import { CategoryBreakdown } from '../features/overview/CategoryBreakdown';
import { ChannelBreakdown } from '../features/overview/ChannelBreakdown';
import { OverviewHeadlineCards } from '../features/overview/OverviewHeadlineCards';
import { RecentSignals } from '../features/overview/RecentSignals';
import { ReviewQueue } from '../features/overview/ReviewQueue';
import { UpcomingCampaigns } from '../features/overview/UpcomingCampaigns';
import {
  activityByBrand, activityByChannel, budgetUtilization, categoryCounts, competitorsDetected, dailyActivity,
  pendingDecisions, recentSignals, upcomingCampaigns,
} from '../features/overview/selectors';
import { useEffect } from 'react';
import { DemoScenarios } from '../features/demo/DemoScenarios';
import { markStep } from '../features/demo/journey';
import { demoMode } from '../services/nxt24';
import { useServiceQuery } from '../hooks';
import { CHANNEL_LABEL, formatInrCompact } from '../utils';

export function OverviewPage() {
  useEffect(() => markStep('overview'), []);
  const state = useServiceQuery(s => Promise.all([s.getSignals(), s.getOffers(), s.getCompetitors(), s.getBudgets(), s.getCampaignCalendar()]));
  return (
    <>
      <PageHeader
        stage="Command centre"
        title="Overview"
        description={demoMode ? "Competitor activity and sample planning data." : "Workbook replay activity with bundled planning references. Public findings are available in Live Watch."}
      />
      <OverviewHeadlineCards offers={state.status === 'ready' ? state.data[1].offers : undefined} offersUnavailable={state.status === 'error'} />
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
          const upcoming = upcomingCampaigns(calendarFile.entries);

          return (
            <>
              {demoMode && <DemoScenarios />}

              <Grid min={13}>
                <StatTile to="/signals" icon={<Inbox size={18} />} label="Signal records" value={signals.length}
                  hint={byChannel.map(c => `${c.messages} ${CHANNEL_LABEL[c.channel]}`).join(' · ')} />
                <StatTile to="/signals" icon={<Layers size={18} />} label="Unique competitor offers" value={offers.length}
                  hint={`${multi} seen in more than one message`} />
                <StatTile to="/signals" icon={<Users size={18} />} label="Competitors detected" value={comp.detected.length}
                  hint={comp.profiledWithoutSignals.length ? `${comp.profiledWithoutSignals.map(b => b.name).join(', ')}: profiled, no signals` : 'All profiled competitors seen'} />
                <StatTile to="/decision-studio" icon={<Gavel size={18} />} label="Calendar decisions · Reference" value={pending.length}
                  hint={pending.length ? pending.map(p => p.name).join(', ') : 'None open in the calendar'} />
                <StatTile to="/decision-studio" icon={<Wallet size={18} />} label={`Reference budget left${currentMonth ? `, ${currentMonth.month}` : ''}`}
                  value={formatInrCompact(currentMonth?.remainingInr ?? budget.remaining)}
                  hint={currentMonth ? `${formatInrCompact(currentMonth.committedInr)} of ${formatInrCompact(currentMonth.budgetInr)} committed` : 'All months'} />
              </Grid>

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
              <br />

              <Grid min={24} gap="lg">
                <Card title="Recent incoming signals" subtitle="Latest 8 messages before the snapshot">
                  <RecentSignals signals={recentSignals(signals, 8)} />
                </Card>
                <Card title="Roast Republic calendar reference" subtitle="Calendar entries not yet ended at the snapshot" action={<CalendarClock size={18} color="var(--color-accent)" />}>
                  <UpcomingCampaigns entries={upcoming.shown} maskedConfidential={upcoming.maskedConfidential} constraints={upcoming.constraints} />
                </Card>
              </Grid>

              <Grid min={24} gap="lg">
                <Card title="Reference budget utilization" subtitle="Reactive play pool by month">
                  <BudgetUtilization data={budget} />
                </Card>
                <Card title="Calendar items awaiting review" subtitle="Bundled calendar reference">
                  <ReviewQueue pending={pending} />
                </Card>
              </Grid>
            </>
          );
        }}
      </DataState>
    </>
  );
}
