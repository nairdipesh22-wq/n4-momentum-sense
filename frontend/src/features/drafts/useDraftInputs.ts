import { useMemo } from 'react';
import { useServiceQuery } from '../../hooks';
import { useDecisionData } from '../decision/useDecisionData';
import { readVoiceLimits } from './logic/voice';
import { competitorNames } from './logic/compliance';

/** Everything the Drafts page reads: the decision fixtures plus Brand Voice and Creative Templates. */
export function useDraftInputs() {
  const decision = useDecisionData();
  const extra = useServiceQuery(async s => { const [voice, templates] = await Promise.all([s.getBrandVoice(), s.getCreativeTemplates()]); return { voice, templates }; });
  const ready = decision.status === 'ready' && extra.status === 'ready' ? { data: decision.data, voice: extra.data.voice, templates: extra.data.templates } : null;
  const derived = useMemo(() => (ready ? { limits: readVoiceLimits(ready.voice), names: competitorNames(ready.data.competitors) } : null), [ready]);
  const state: { status: 'loading' } | { status: 'error'; error: Error } | { status: 'ready'; data: NonNullable<typeof ready> & NonNullable<typeof derived> } =
    decision.status === 'error' ? decision : extra.status === 'error' ? extra
      : ready && derived ? { status: 'ready', data: { ...ready, ...derived } } : { status: 'loading' };
  return state;
}
export type DraftInputs = Extract<ReturnType<typeof useDraftInputs>, { status: 'ready' }>['data'];
