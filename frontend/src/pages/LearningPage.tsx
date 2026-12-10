import { useSearchParams } from 'react-router-dom';
import { Card, DataState, Grid, PageHeader, StatTile } from '../components/ui';
import { useDecisionData } from '../features/decision/useDecisionData';
import { useDrafts } from '../features/drafts/draftStore';
import { useDecisionLog } from '../features/history/decisionLog';
import { ActionPerformance } from '../features/learning/ActionPerformance';
import { DataClassLegend } from '../features/learning/DataClassLegend';
import { FeedbackPanel } from '../features/learning/FeedbackPanel';
import { HistoryTable } from '../features/learning/HistoryTable';
import { median } from '../features/learning/history';
import { useFeedback } from '../features/learning/feedback';
import { useServiceQuery } from '../hooks';
import { formatInrCompact } from '../utils';
import styles from '../features/learning/Learning.module.css';

export function LearningPage() {
  const state = useServiceQuery(s => Promise.all([s.getFeedback()]));
  const decision = useDecisionData();
  const { drafts } = useDrafts();
  const { entries } = useFeedback();
  const { entries: logged } = useDecisionLog();
  const [params] = useSearchParams();
  return (
    <>
      <PageHeader stage="Learn" title="Learning and insights"
        description="Supplied historical campaign records (synthetic) and a demo feedback loop. No measured outcomes exist for plays created in this tool." />
      <DataState state={decision}>
        {data => (
          <DataState state={state}>
            {([feedback]) => {
              const recs = data.history.records;
              const plays = recs.filter(r => r.kind === 'reactive_play');
              const costs = plays.map(r => r.costInr).filter((x): x is number => x != null);
              const lifts = plays.map(r => r.liftVsHoldoutPct).filter((x): x is number => x != null);
              return (
                <div className={styles.stack}>
                  <DataClassLegend />
                  <Grid min={12}>
                    <StatTile label="Reactive plays (synthetic)" value={plays.length} hint="Dataset records" />
                    <StatTile label="Baseline promotions (synthetic)" value={recs.length - plays.length} hint="No cost or revenue recorded" />
                    <StatTile label="Median play cost (synthetic)" value={formatInrCompact(median(costs))} hint={`${costs.length} plays with cost`} />
                    <StatTile label="Median lift (synthetic)" value={lifts.length ? `${median(lifts)!.toFixed(1)}%` : 'n/a'} hint="vs holdout, mixed KPIs" />
                    <StatTile label="Measured outcomes" value={0} hint="None supplied or collected" />
                  </Grid>
                  <ActionPerformance records={recs} actions={data.actions.actions} />
                  <HistoryTable records={recs} actions={data.actions.actions} />
                  <FeedbackPanel data={data} drafts={drafts} logged={logged} entries={entries} seeded={feedback.records} initialDraftId={params.get('draft')} initialDecisionId={params.get('decision')} />
                  <Card title="Measured campaign outcomes" subtitle="Not available">
                    <div className={styles.empty}>No measured results exist. Plays recommended or drafted here are never launched, so there is nothing to measure. When a future integration supplies real campaign results, they will appear here and stay separate from the synthetic history and the demo feedback above. {feedback.outcomesNote}</div>
                  </Card>
                </div>
              );
            }}
          </DataState>
        )}
      </DataState>
    </>
  );
}
