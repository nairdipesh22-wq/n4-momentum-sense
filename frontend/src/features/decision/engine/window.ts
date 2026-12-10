import type { Action } from '../../../types';
import { FREEZE_BEFORE_10AM, PROMO_MESSAGE_CHANNELS, SEND_WINDOW } from './config';
import { atIst, addDays, fmtDate, istDate, istHour, NOW_MS, toIso } from './time';
import type { PlayWindow, SignalFacts } from './types';

const usesPromoMessaging = (a: Action) => a.channels.some(c => (PROMO_MESSAGE_CHANNELS as readonly string[]).includes(c.toLowerCase()));

/**
 * Play timeline. Earliest launch = snapshot + minimum lead time, moved into the 9am to 9pm window for promotional
 * messaging (R05) and past 10am on Jan 1 and Jan 26 (R06). If the competitor offer starts later, the play launches
 * at 9am on that day so it runs alongside. Signal expiry = end of the competitor offer, when stated (R10).
 */
export function planWindow(action: Action, f: SignalFacts): PlayWindow {
  const notes: string[] = [];
  const lead = action.minLeadTimeHours ?? 0;
  let t = NOW_MS + lead * 3_600_000;
  const earliestRaw = t;
  if (usesPromoMessaging(action)) {
    const h = istHour(t);
    if (h < SEND_WINDOW.startHour) { t = atIst(istDate(t), SEND_WINDOW.startHour); notes.push('First send moved to 9:00 IST (R05).'); }
    else if (h >= SEND_WINDOW.endHour) { t = atIst(addDays(istDate(t), 1), SEND_WINDOW.startHour); notes.push('First send moved to 9:00 IST the next day (R05).'); }
  }
  const earliest = t;
  if (f.start && f.start > istDate(t)) {
    t = atIst(f.start, SEND_WINDOW.startHour);
    notes.push(`Launch aligned to the competitor offer start (${fmtDate(f.start)}).`);
  }
  const date = istDate(t);
  if ((FREEZE_BEFORE_10AM as readonly string[]).includes(date) && istHour(t) < 10) { t = atIst(date, 10); notes.push('Launch moved to 10:00 IST (R06).'); }
  const launchDate = istDate(t);
  const duration = Math.max(0, action.typicalDurationDays ?? 0);
  const endDate = addDays(launchDate, Math.max(0, duration - 1));
  const expiryAt = f.end ? toIso(atIst(f.end, 23, 59)) : null;
  return {
    earliestLaunchAt: toIso(Math.max(earliest, earliestRaw)), launchAt: toIso(t), launchDate, endDate, leadHours: lead,
    expiryAt, hoursToExpiry: expiryAt ? Math.round((Date.parse(expiryAt) - NOW_MS) / 3_600_000) : null, notes,
  };
}
export { usesPromoMessaging };
