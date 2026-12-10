import { createLocalStore, useLocalStore } from '../../state/localStore';
import { markStep } from '../demo/journey';
import { CREATOR_ROLE } from './logic/roles';
import type { Draft, DraftsState } from './types';

const initial: DraftsState = { version: 1, nextSeq: 1, nextDraft: 1, role: CREATOR_ROLE, drafts: [] };
const valid = (v: unknown): v is DraftsState => !!v && typeof v === 'object' && (v as DraftsState).version === 1 && Array.isArray((v as DraftsState).drafts);

export const draftStore = createLocalStore<DraftsState>('momentum-sense.drafts.v1', initial, valid);
export const useDrafts = () => useLocalStore(draftStore);

/** Allocate the next event sequence number. The demo clock is fixed, so order is by sequence, not time. */
export function takeSeq(): number {
  const n = draftStore.get().nextSeq;
  draftStore.set(s => ({ ...s, nextSeq: s.nextSeq + 1 }));
  return n;
}

export function addDraft(build: (ids: { draftNo: number; seq: number }, role: string) => Draft | null): Draft | null {
  const s = draftStore.get();
  const d = build({ draftNo: s.nextDraft, seq: s.nextSeq }, s.role);
  if (!d) return null;
  draftStore.set(p => ({ ...p, nextDraft: p.nextDraft + 1, nextSeq: p.nextSeq + 1, drafts: [...p.drafts, d] }));
  markStep('draft');
  return d;
}

/** Apply a pure transition to one draft. The transition receives a fresh sequence number. */
export function updateDraft(id: string, fn: (d: Draft, seq: number, role: string) => Draft): void {
  draftStore.set(p => {
    const seq = p.nextSeq;
    return { ...p, nextSeq: seq + 1, drafts: p.drafts.map(d => (d.id === id ? fn(d, seq, p.role) : d)) };
  });
  const after = draftStore.get().drafts.find(d => d.id === id);
  if (after && (after.status === 'approved' || after.status === 'rejected')) markStep('approval');
}

export const setRole = (role: string) => draftStore.set(p => ({ ...p, role }));
export const deleteDraft = (id: string) => draftStore.set(p => ({ ...p, drafts: p.drafts.filter(d => d.id !== id) }));
