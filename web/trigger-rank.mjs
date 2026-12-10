/** Rank workbook-verified message mappings without counting inference as evidence. */
export function rankTriggers(events, channel = '') {
  const ranked = new Map();
  let unmapped = 0;
  let inferred = 0;
  for (const [index, event] of events.entries()) {
    const offer = event.decision.event_id || `${event.brand}/${event.offer_id}/${index}`;
    for (const signal of event.evidence) {
      if (channel && channel !== signal.channel) continue;
      const mapping = signal.trigger_mapping;
      if (!mapping) {
        inferred++;
        continue;
      }
      if (mapping.status !== 'mapped' || !mapping.trigger_id) {
        unmapped++;
        continue;
      }
      if (!ranked.has(mapping.trigger_id)) ranked.set(mapping.trigger_id, {signals: new Set(), offers: new Set()});
      const count = ranked.get(mapping.trigger_id);
      count.signals.add(signal.id);
      count.offers.add(offer);
    }
  }
  return {
    rows: Array.from(ranked, ([id, count]) => ({
      id, signals: count.signals.size, offers: count.offers.size,
    })).sort((a, b) => b.signals - a.signals || a.id.localeCompare(b.id)),
    unmapped,
    inferred,
  };
}
