import { EVIDENCE_ASSUMPTION } from './config';
import type { EvidenceCheck, SignalFacts, TriggerMatch } from './types';

/**
 * Minimum evidence (trigger min_evidence, rule R08). Tier definitions are not in the data, so an own-channel
 * message is treated as Tier 1 by assumption. Only T28 text names a competitor message as Tier 1, which supports it.
 */
export function checkEvidence(f: SignalFacts, m: TriggerMatch): EvidenceCheck {
  const requirement = m.trigger?.minEvidenceText ?? null;
  if (!m.trigger) {
    return { status: 'not_met', requirement: null, assumedTier: EVIDENCE_ASSUMPTION.ownChannelTier, supportedByTriggerText: false, channels: f.channels.length, messages: f.evidence.length, corroborated: f.channels.length >= 2, notes: ['No trigger matched, so there is no minimum evidence requirement to test.'] };
  }
  const channels = f.channels.length;
  const notes: string[] = [];
  if (f.evidence.length === 0) {
    return { status: 'not_met', requirement, assumedTier: EVIDENCE_ASSUMPTION.ownChannelTier, supportedByTriggerText: false, channels: 0, messages: 0, corroborated: false, notes: ['No evidence records are attached to this signal.'] };
  }
  const tiers = [...(requirement ?? '').matchAll(/Tier (\d)/g)].map(x => Number(x[1]));
  const worstAcceptable = tiers.length ? Math.max(...tiers) : null; // highest tier number the trigger accepts
  const supported = /competitor (message|own channel|site|page)/i.test(requirement ?? '');
  const meets = worstAcceptable == null ? false : EVIDENCE_ASSUMPTION.ownChannelTier <= worstAcceptable;
  if (worstAcceptable == null) notes.push('The trigger states no tier requirement, so the minimum cannot be confirmed.');
  if (!supported) notes.push('Evidence tiers are not defined in the data. A competitor own-channel message is assumed to be Tier 1. Confirm this assumption.');
  if (channels < 2) notes.push('Seen in one channel only; not corroborated across channels.');
  if (!f.hasReal) notes.push('All messages are synthetic samples.');
  return {
    status: !meets ? 'not_met' : supported ? 'met' : 'met_assumed', requirement,
    assumedTier: EVIDENCE_ASSUMPTION.ownChannelTier, supportedByTriggerText: supported,
    channels, messages: f.evidence.length, corroborated: channels >= 2, notes,
  };
}
