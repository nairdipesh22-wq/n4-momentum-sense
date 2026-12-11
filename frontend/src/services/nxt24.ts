/** The Nxt24 backend owns recommendation, cost, checks, and review state. */
export const demoMode = import.meta.env.VITE_NXT24_MOCK === 'true';
const base = (import.meta.env.VITE_NXT24_API_URL || '').replace(/\/$/, '');
export const backendUrl = (path: string) => base + path;

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
export async function api<T>(path: string, body?: unknown, method?: 'POST', signal?: AbortSignal): Promise<T> {
  const response = await fetch(backendUrl(path), {
    signal: signal ?? (body === undefined && method !== 'POST' ? AbortSignal.timeout(15000) : undefined),
    method: method ?? (body !== undefined ? 'POST' : 'GET'), cache: 'no-store',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data?.detail;
    throw new ApiError(response.status, typeof detail === 'string' ? detail :
      Array.isArray(detail) ? detail.map(item => item.msg).filter(Boolean).join(' · ') :
      `Nxt24 request failed (HTTP ${response.status})`);
  }
  if (data === null) throw new Error('Nxt24 did not return JSON. Check the backend URL.');
  return data as T;
}

export interface Check { rule_id: string; reason: string }
export interface ReturnBand { low: number; expected: number; high: number }
/** Return on the estimated spend, computed by the backend from 3.3 Campaign_History (never by the model). */
export interface ReturnEstimate {
  status: 'estimated' | 'not_applicable'; reason?: string; past_plays: number; campaign_ids: string[];
  margin_pct: number; break_even_revenue_per_cost: number | null; confidence?: 'low' | 'medium'; basis?: string;
  revenue_per_cost?: ReturnBand; incremental_revenue_inr?: ReturnBand; incremental_margin_inr?: ReturnBand;
  net_return_inr?: ReturnBand; roi_pct?: ReturnBand;
}
export interface Reasoning {
  summary: string; reasoning: string; watch_next: string[]; return_summary?: string;
  suggested_trigger_id: string | null; confidence: string; model: string | null; mode: 'ai';
}
export interface ActionItem {
  action_id: string; role: string; name: string; description: string; status: string;
  estimated_audience?: number; total_cost_inr: number; cost: Record<string, number>; kpi: string; checks: Check[];
  return_estimate?: ReturnEstimate | null;
}
export interface Decision {
  event_id: string; trigger_id: string; action_id: string; status: 'monitor' | 'recommend';
  approval_status: string; required_approver?: string | null; total_cost_inr: number; justification: string; review_id?: string;
  checks: Check[]; rejected_candidates: {candidate_id: string; action_id: string; status: string; checks: Check[]}[];
  next_review_at: string | null; reasoning?: Reasoning | null;
}
export interface Evidence {
  id: string; channel: string; received_at: string; provenance: string; text: string;
  title?: string | null; metros: string; poster_id: string | null;
  workbook?: string; sheet?: string; row?: number;
  trigger_mapping?: {trigger_id: string | null; status: string};
}
export interface Event {
  brand: string; offer_id: string; window: string[]; metros: string[]; evidence: Evidence[];
  poster_ids: string[]; decision: Decision; action_items: ActionItem[]; review_id: string;
  trigger_source: string; trigger_basis?: string; insight?: {headline: string; summary: string};
  reasoning?: Reasoning | null;
}
export interface Replay {
  run_id: string; as_of: string; events: Event[]; stages?: {stage: string; timestamp: string}[]; trigger_labels?: Record<string, string>;
  trigger_mapping?: {mapped: number; no_trigger: number; issues: {signal_id: string; status: string}[]};
}
export interface Feedback {
  id?: number; provenance: string; actual_spend: number | null; engagement_change_pct: number | null;
  clicks: number | null; conversions: number | null; comments: string; recorded_at: string;
}
export interface Review { review_id: string; status: string; reviewer: string | null; reason: string | null; feedback: Feedback[] }
export interface ActionPoint {
  action_id: string; role: string; name: string; total_cost_inr: number;
  expected_roi_pct?: number; expected_net_return_inr?: number;
}
export interface HistoryEntry {
  kind: string; review_id: string; event_id: string; signal_name?: string | null; signal_description?: string | null; action_group_id?: string | null; action_id: string; trigger_id: string; status: string | null;
  total_cost_inr: number; action_points?: ActionPoint[]; review_scope?: string | null; action_role?: string | null; recorded_at: string; reviewer: string | null; reason: string | null; feedback: Feedback | null;
}
export interface Finding {
  signal_id: string; brand: string; source: string; evidence_text: string; evidence_url: string;
  text_kind: string; source_type: string;
  details?: {product_title?: string; variants?: {variant_title: string; listed_price: string; compare_at_price: string}[]};
  trigger_mapping?: {id: string | null; name?: string; basis: string; evidence_required?: string; verification_note?: string};
  action_preview?: (Pick<ActionItem, 'action_id' | 'role' | 'name'> & Partial<Pick<ActionItem, 'cost' | 'estimated_audience' | 'return_estimate'>>)[];
}
export interface TrendingDay {
  day: string;
  news: Record<string, number> | null;
  search: Record<string, number> | null;
}
export interface TrendingSnapshot {
  market: string; captured_at: string; keywords: string[]; unavailable: string[]; trigger_mapping_status?: string;
  items: {signal_id?: string; title: string; url: string; approx_traffic: string | null; published_at: string | null; source: string; keyword: string;
    trigger_mapping?: Finding['trigger_mapping']; action_preview?: Finding['action_preview']}[];
}
export interface LiveScan {
  captured_at: string; findings: Finding[];
  sources: {brand: string; source: string; status: string; count: number}[];
}
export interface Comparison {
  trigger: {id: string; name: string} | null; action_items: ActionItem[]; requirements: string[];
  guardrails: {id: string; rule: string}[];
}
export interface ManualSignal {
  signal_id: string; title: string; evidence_excerpt: string; source_url: string; provenance: string;
  analysis?: Event | null; analyzed?: boolean; captured_at?: string;
}
export interface CulturalCalendar {
  markets: string[]; scan_at: string | null;
  events: {id: string; name: string; start: string; end: string; markets: string[]; days_remaining: number; hours_until_event_date?: number; source?: {url?: string; sheet?: string; row?: number};
    provenance: string; status: string; decision: string; trigger: {id: string; name: string} | null;
    action_items: ActionItem[]; related_findings?: Finding[]; overlap_status: string; checks: string[];
    guardrails: {id: string; status: string; reason: string}[] }[];
}
export const defaultDay = '2026-12-10';
export const replayInput = (day = defaultDay, audience = 1000) => ({
  as_of: `${day}T07:00:00+05:30`, planning_audience: audience,
});
let replayPromise: Promise<Replay> | undefined;
export function refreshLatestReplay() {
  replayPromise = undefined;
  return currentReplay();
}
export function currentReplay() {
  if (!replayPromise) replayPromise = api<Replay>('/api/runs/latest').catch(error => {
    if (error instanceof ApiError && error.status === 404) return api<Replay>('/api/replay', replayInput());
    throw error;
  }).catch(error => { replayPromise = undefined; throw error; });
  return replayPromise;
}
export async function rerun(day: string, audience: number) {
  const run = await api<Replay>('/api/replay', replayInput(day,audience));
  replayPromise = Promise.resolve(run);
  return run;
}
