import type { Offer } from '../../../types';
import { daysFromAsOf } from '../../../utils/format';
import { CULTURAL_TERMS, FESTIVAL_TERMS } from './config';
import type { DecisionData, SignalFacts } from './types';

const uniq = (a: string[]) => [...new Set(a.map(s => s.toLowerCase()))];

export function extractFacts(offer: Offer, data: DecisionData): SignalFacts {
  const byId = new Map(data.signals.signals.map(s => [s.id, s]));
  const evidence = offer.evidence.map(e => byId.get(e.signalId)).filter((s): s is NonNullable<typeof s> => Boolean(s));
  const text = [offer.summary, ...evidence.flatMap(e => [e.content.subject, e.content.preheader, e.content.bodyText, e.content.messageText])]
    .filter(Boolean).join(' \n ').toLowerCase();
  const start = offer.validity.from;
  const end = offer.validity.to;
  return {
    offer, evidence, text, start, end,
    startsInDays: start ? daysFromAsOf(start) : null,
    endsInDays: end ? daysFromAsOf(end) : null,
    festivals: uniq(text.match(FESTIVAL_TERMS) ?? []),
    culturalMoments: uniq(text.match(new RegExp(CULTURAL_TERMS.source, 'gi')) ?? []),
    republicDay: /republic day/.test(text),
    channels: offer.channels,
    metroIds: offer.observedMetroIds,
    hasReal: offer.provenance.includes('REAL'),
  };
}
