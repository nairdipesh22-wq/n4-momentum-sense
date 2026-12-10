import type { Action } from '../../../types';
import { SMALL_SAMPLE_PLAYS } from './config';
import type { Benchmark, DecisionData } from './types';

const median = (a: number[]): number | null => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Historical benchmark from the Action Library lift columns and the recorded plays in Campaign_History (synthetic dataset). */
export function buildBenchmark(action: Action, data: DecisionData): Benchmark {
  const plays = data.history.records.filter(r => r.actionId === action.id);
  const costs = plays.map(p => p.costInr).filter((x): x is number => x != null);
  const roi = plays.map(p => p.revenuePerCostRupee).filter((x): x is number => x != null);
  const lag = plays.map(p => p.signalToLaunchHours).filter((x): x is number => x != null);
  const n = action.history.pastPlaysN;
  const caveats = ['Recorded results come from the synthetic dataset, not real campaigns.'];
  const small = n == null || n < SMALL_SAMPLE_PLAYS;
  if (n === 0) caveats.push('No past plays exist for this action.');
  else if (small) caveats.push(`Only ${n} past play${n === 1 ? '' : 's'}; percentiles from so few plays are order statistics, not a distribution.`);
  if (action.id === 'A08' || action.cost.mediaBudgetHighInr) caveats.push('Media plays vary more because media spend is a free range.');
  return {
    actionId: action.id, pastPlaysN: n,
    lift: { p25: action.history.liftP25Pct, median: action.history.liftMedianPct, p75: action.history.liftP75Pct, kpi: action.primaryKpi },
    recorded: {
      plays: plays.length, costMinInr: costs.length ? Math.min(...costs) : null, costMedianInr: median(costs), costMaxInr: costs.length ? Math.max(...costs) : null,
      roiMedian: median(roi), signalToLaunchMedianHours: median(lag),
    },
    smallSample: small, caveats,
  };
}
