import { AS_OF } from '../../../utils/asOf';

const IST_MIN = 330;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

export const NOW_MS = AS_OF.getTime();
export const NOW_DATE = istDate(NOW_MS);

/** IST calendar date (YYYY-MM-DD) of an instant. */
export function istDate(ms: number): string {
  const d = new Date(ms + IST_MIN * 60_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
export const istHour = (ms: number): number => new Date(ms + IST_MIN * 60_000).getUTCHours();
export const atIst = (date: string, hour = 0, minute = 0): number => Date.parse(`${date}T${pad(hour)}:${pad(minute)}:00+05:30`);
export const toIso = (ms: number): string => {
  const d = new Date(ms + IST_MIN * 60_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00+05:30`;
};
export function addDays(date: string, n: number): string {
  return istDate(atIst(date, 12) + n * 86_400_000);
}
export const daysBetween = (a: string, b: string): number => Math.round((atIst(b, 12) - atIst(a, 12)) / 86_400_000);
export function weekday(date: string): number { return new Date(atIst(date, 12) + IST_MIN * 60_000).getUTCDay(); }
/** Adds working days (Mon to Fri). No public-holiday calendar is supplied, so none is skipped. */
export function addWorkingDays(date: string, n: number): string {
  let d = date; let left = n;
  while (left > 0) { d = addDays(d, 1); const w = weekday(d); if (w !== 0 && w !== 6) left -= 1; }
  return d;
}
export function fmtDate(date: string | null): string {
  if (!date) return 'n/a';
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  return `${d} ${MON[m - 1]} ${y}`;
}
export function fmtDateTime(iso: string): string {
  const ms = Date.parse(iso);
  return `${fmtDate(istDate(ms))}, ${pad(istHour(ms))}:${pad(new Date(ms + IST_MIN * 60_000).getUTCMinutes())} IST`;
}
export const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string): boolean => aStart <= bEnd && bStart <= aEnd;
