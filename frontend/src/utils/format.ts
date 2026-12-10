import { AS_OF, TIME_ZONE } from './asOf';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('en-IN');

export const formatInr = (v: number | null | undefined): string => (v == null ? 'n/a' : inr.format(v));
export const formatNumber = (v: number | null | undefined): string => (v == null ? 'n/a' : num.format(v));

/** Rupees in lakh / crore wording, e.g. 7000000 -> "Rs 70 L". */
export function formatInrCompact(v: number | null | undefined): string {
  if (v == null) return 'n/a';
  const abs = Math.abs(v);
  const trim = (n: number) => String(Number(n.toFixed(2)));
  if (abs >= 1e7) return `₹${trim(v / 1e7)} Cr`;
  if (abs >= 1e5) return `₹${trim(v / 1e5)} L`;
  return inr.format(v);
}

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE });
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TIME_ZONE });

export const formatDate = (iso: string | null | undefined): string => (iso ? dateFmt.format(new Date(iso)) : 'n/a');
export const formatDateTimeIst = (iso: string | null | undefined): string => (iso ? `${dateTimeFmt.format(new Date(iso))} IST` : 'n/a');

/** Whole days from the dataset as-of date to an ISO date (negative = past). */
export function daysFromAsOf(iso: string): number {
  return Math.ceil((new Date(`${iso.slice(0, 10)}T00:00:00+05:30`).getTime() - AS_OF.getTime()) / 86_400_000);
}
export function relativeDays(iso: string | null): string {
  if (!iso) return 'n/a';
  const d = daysFromAsOf(iso);
  return d === 0 ? 'today' : d > 0 ? `in ${d}d` : `${-d}d ago`;
}

/** Human window text from optional ISO dates: "24 Dec 2026", "19 to 20 Dec", "Until 24 Dec 2026", "From 12 Feb 2027". */
export function formatWindow(from: string | null, to: string | null): string | null {
  if (!from && !to) return null;
  if (from && to) return from === to ? formatDate(from) : `${formatDate(from)} to ${formatDate(to)}`;
  return from ? `From ${formatDate(from)}` : `Until ${formatDate(to)}`;
}
