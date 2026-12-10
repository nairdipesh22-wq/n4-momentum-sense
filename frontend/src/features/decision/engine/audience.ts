import type { Action, Trigger } from '../../../types';
import { CONSENT_CHANNELS, HOLDOUT_PCT, REGIONAL_AUDIENCE_PATTERN } from './config';
import type { AudienceEstimate, DecisionData, SignalFacts } from './types';

const channelKey = (c: string): string | null => {
  const k = c.toLowerCase();
  return (CONSENT_CHANNELS as readonly string[]).find(x => k === x || k === (x === 'whatsapp' ? 'whatsapp' : x)) ?? null;
};

/** Eligible segments, then audience size = members of those segments x share of members in the metros where the offer was seen (regional triggers). */
export function estimateAudience(action: Action, trigger: Trigger | null, f: SignalFacts, data: DecisionData): AudienceEstimate {
  const segs = data.segments.segments;
  const notes: string[] = [];
  if (action.id === 'A00' || action.id === 'A17') {
    return { segmentIds: [], segmentNames: [], baseMembers: 0, geoShare: 0, regional: false, audience: 0, overlapUpperBound: false, reachByChannel: [], holdoutMembers: 0, notes: ['No customer-facing audience.'] };
  }
  const triggerIds = trigger?.defaultAudienceSegmentIds ?? [];
  const actionRestricted = action.eligibleSegmentIds.length > 0 && !/\bany\b/i.test(action.eligibleSegmentsText ?? '');
  let ids: string[];
  if (triggerIds.length && (!actionRestricted || triggerIds.some(i => action.eligibleSegmentIds.includes(i)))) {
    ids = actionRestricted ? triggerIds.filter(i => action.eligibleSegmentIds.includes(i)) : triggerIds;
    notes.push(`Segments ${ids.join(', ')} come from the trigger default audience.`);
  } else if (actionRestricted) {
    ids = action.eligibleSegmentIds;
    notes.push(`The trigger audience does not fit ${action.id}; used its eligible segments ${ids.join(', ')}.`);
  } else {
    ids = ['S01'];
    notes.push(`No specific segment is stated for this trigger and action. Defaulted to S01 (all active members) as an upper bound. Choose a narrower segment before launch.`);
  }
  if (ids.includes('S01')) ids = ['S01'];
  const chosen = ids.map(id => segs.find(s => s.id === id)).filter((s): s is NonNullable<typeof s> => Boolean(s));
  const baseMembers = chosen.reduce((a, s) => a + s.members, 0);
  const overlapUpperBound = chosen.length > 1;
  if (overlapUpperBound) notes.push('Segments overlap and no overlap sizes are supplied, so the audience is a sum (upper bound).');

  const regional = REGIONAL_AUDIENCE_PATTERN.test(trigger?.defaultAudienceText ?? '');
  let geoShare = 1;
  if (regional) {
    const m = f.metroIds.map(id => data.geo.metros.find(x => x.id === id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
    geoShare = m.reduce((a, x) => a + x.activeMembers, 0) / data.brand.brand.activeMembersTotal;
    notes.push(`Regional trigger: scaled by ${(geoShare * 100).toFixed(1)}% of members living in the ${m.length} observed metros. Assumes segment members are spread in proportion to active members.`);
  }
  const audience = Math.round(baseMembers * geoShare);

  const reachByChannel = action.channels.map(raw => {
    const k = channelKey(raw);
    if (!k) return { channel: raw, reach: null, note: 'No consent rate is supplied for this channel.' };
    const rate = chosen.reduce((a, s) => a + s.members * ((s.optInPct[k as 'whatsapp' | 'sms' | 'push' | 'email'] ?? 0) / 100), 0) * geoShare;
    return { channel: raw, reach: Math.round(rate), note: 'Members with opt-in for this channel (R26).' };
  });
  return {
    segmentIds: ids, segmentNames: chosen.map(s => (s.name.startsWith(s.id) ? s.name : `${s.id} ${s.name}`)), baseMembers, geoShare, regional, audience, overlapUpperBound,
    reachByChannel, holdoutMembers: Math.round(audience * (HOLDOUT_PCT / 100)), notes,
  };
}
