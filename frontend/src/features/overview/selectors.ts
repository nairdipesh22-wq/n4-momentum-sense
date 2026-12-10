import type { BudgetMonth, CalendarEntry, CompetitorBrand, Offer, Signal, SignalChannel } from '../../types';
import { AS_OF, AS_OF_ISO, CHANNELS } from '../../utils';
import { categoryOf } from './classify';

const asOfDay = AS_OF_ISO.slice(0, 10);

export interface BrandActivity { brandId: string; brand: string; offers: number; messages: number }

/** Offers and messages per competitor brand, largest first. */
export function activityByBrand(offers: Offer[]): BrandActivity[] {
  const map = new Map<string, BrandActivity>();
  for (const o of offers) {
    const row = map.get(o.brandId) ?? { brandId: o.brandId, brand: o.brandName, offers: 0, messages: 0 };
    row.offers += 1;
    row.messages += o.messageCount;
    map.set(o.brandId, row);
  }
  return [...map.values()].sort((a, b) => b.messages - a.messages || a.brand.localeCompare(b.brand));
}

export function activityByChannel(signals: Signal[]): { channel: SignalChannel; messages: number }[] {
  return CHANNELS.map(channel => ({ channel, messages: signals.filter(s => s.channel === channel).length }));
}

export function categoryCounts(offers: Offer[]): { id: string; label: string; family: string; offers: number }[] {
  const map = new Map<string, { id: string; label: string; family: string; offers: number }>();
  for (const o of offers) {
    const c = categoryOf(o);
    const row = map.get(c.id) ?? { ...c, offers: 0 };
    row.offers += 1;
    map.set(c.id, row);
  }
  return [...map.values()].sort((a, b) => b.offers - a.offers);
}

export function recentSignals(signals: Signal[], n = 8): (Signal & { hoursBeforeSnapshot: number })[] {
  return [...signals]
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
    .slice(0, n)
    .map(s => ({ ...s, hoursBeforeSnapshot: Math.round((AS_OF.getTime() - new Date(s.receivedAt).getTime()) / 3_600_000) }));
}

/** One-line description of a message for lists. */
export function signalHeadline(s: Signal): string {
  const text = s.content.subject ?? s.content.messageText ?? '';
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

/** Roast Republic entries that have not ended at the snapshot. Constraints and confidential rows are excluded. */
export function upcomingCampaigns(entries: CalendarEntry[], n = 6): { shown: CalendarEntry[]; maskedConfidential: number; constraints: number } {
  const open = entries.filter(e => e.endDate && e.endDate >= asOfDay);
  return {
    shown: open.filter(e => !e.isConstraint && !e.confidential).sort((a, b) => (a.startDate ?? '').localeCompare(b.startDate ?? '')).slice(0, n),
    maskedConfidential: open.filter(e => e.confidential).length,
    constraints: open.filter(e => e.isConstraint).length,
  };
}

/** Calendar rows whose status says a decision is open. No recommendation engine exists yet. */
export const pendingDecisions = (entries: CalendarEntry[]): CalendarEntry[] => entries.filter(e => /decision pending/i.test(e.status));

export interface BudgetRow extends BudgetMonth { committedPct: number; isCurrent: boolean }
export function budgetUtilization(months: BudgetMonth[]) {
  const rows: BudgetRow[] = months.map(m => ({
    ...m,
    committedPct: m.budgetInr ? (m.committedInr / m.budgetInr) * 100 : 0,
    isCurrent: m.periodStart <= asOfDay && asOfDay <= m.periodEnd,
  }));
  const budget = rows.reduce((a, r) => a + r.budgetInr, 0);
  const committed = rows.reduce((a, r) => a + r.committedInr, 0);
  return { rows, budget, committed, remaining: budget - committed, committedPct: budget ? (committed / budget) * 100 : 0 };
}

export interface DayActivity { day: string; email: number; sms: number; whatsapp: number; total: number }
/** Messages received per IST day, zero-filled between first and last day. */
export function dailyActivity(signals: Signal[]): DayActivity[] {
  if (!signals.length) return [];
  const days = signals.map(s => s.receivedAt.slice(0, 10)).sort();
  const out: DayActivity[] = [];
  for (let d = new Date(`${days[0]}T00:00:00Z`); d <= new Date(`${days[days.length - 1]}T00:00:00Z`); d = new Date(d.getTime() + 86_400_000)) {
    const day = d.toISOString().slice(0, 10);
    const row: DayActivity = { day, email: 0, sms: 0, whatsapp: 0, total: 0 };
    for (const s of signals) if (s.receivedAt.slice(0, 10) === day) { row[s.channel] += 1; row.total += 1; }
    out.push(row);
  }
  return out;
}

export function competitorsDetected(brands: CompetitorBrand[], offers: Offer[]) {
  const seen = new Set(offers.map(o => o.brandId));
  return { detected: brands.filter(b => seen.has(b.id)), profiledWithoutSignals: brands.filter(b => !seen.has(b.id)) };
}
