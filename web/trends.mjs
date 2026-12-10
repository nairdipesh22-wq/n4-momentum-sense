const dayFormatter = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Kolkata',
});

export const observationDay = value => dayFormatter.format(new Date(value));

function shiftDay(day, offset) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function dailyActivity(events, {channel = '', range = 0, asOf} = {}) {
  const totals = new Map();
  const observedDays = new Set();
  for (const event of events) {
    for (const observation of event.evidence) {
      const day = observationDay(observation.received_at);
      observedDays.add(day);
      if (channel && observation.channel !== channel) continue;
      if (!totals.has(day)) totals.set(day, {messages: 0, offers: new Set()});
      const counts = totals.get(day);
      counts.messages++;
      counts.offers.add(event.decision.event_id);
    }
  }
  const sorted = [...observedDays].sort();
  if (!sorted.length) return [];
  const end = range ? observationDay(asOf) : sorted[sorted.length - 1];
  const start = range ? shiftDay(end, 1 - range) : sorted[0];
  const series = [];
  for (let day = start; day <= end; day = shiftDay(day, 1)) {
    const counts = totals.get(day);
    series.push({day, messages: counts?.messages ?? 0, offers: counts?.offers.size ?? 0});
  }
  return series;
}
