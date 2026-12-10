import type { CampaignRecord } from '../../types';

/** Summaries of the supplied historical records. All values come from the dataset, which is synthetic. */
export const median = (v: number[]): number | null => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface ActionSummary {
  actionId: string; plays: number; kpis: string[]; medianCostInr: number | null; medianLiftPct: number | null;
  medianRevenuePerRupee: number | null; medianAudience: number | null;
}

export function summariseByAction(records: CampaignRecord[]): ActionSummary[] {
  const groups = new Map<string, CampaignRecord[]>();
  for (const r of records) if (r.kind === 'reactive_play' && r.actionId) groups.set(r.actionId, [...(groups.get(r.actionId) ?? []), r]);
  const nums = (rs: CampaignRecord[], f: (r: CampaignRecord) => number | null) => rs.map(f).filter((x): x is number => x != null);
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([actionId, rs]) => ({
    actionId, plays: rs.length, kpis: [...new Set(rs.map(r => r.primaryKpi).filter((k): k is string => !!k))],
    medianCostInr: median(nums(rs, r => r.costInr)), medianLiftPct: median(nums(rs, r => r.liftVsHoldoutPct)),
    medianRevenuePerRupee: median(nums(rs, r => r.revenuePerCostRupee)), medianAudience: median(nums(rs, r => r.audienceSize)),
  }));
}
