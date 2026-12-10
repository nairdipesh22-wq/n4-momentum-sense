import { useState } from 'react';
import { StatusBadge } from '../../components/ui';
import { updateDraft } from './draftStore';
import { decide, decisionGate } from './logic/workflow';
import type { Draft } from './types';
import styles from './Drafts.module.css';

/** Approval steps with approve / reject buttons that follow the approval hierarchy. Approving never sends anything. */
export function ApprovalPanel({ draft, role }: { draft: Draft; role: string }) {
  const [comments, setComments] = useState<Record<string, string>>({});
  return (
    <div>
      <p className={styles.muted}>{draft.approvalNote}</p>
      <ol className={styles.stepList}>
        {draft.steps.map(s => {
          const gate = decisionGate(draft, s, role);
          const c = comments[s.key] ?? '';
          return (
            <li key={s.key} className={styles.step}>
              <div className={styles.stepHead}>
                <strong>{s.name}</strong>
                <StatusBadge tone={!s.decision ? 'neutral' : s.decision.outcome === 'approved' ? 'ok' : 'risk'}>{!s.decision ? 'Waiting' : s.decision.outcome === 'approved' ? 'Approved' : 'Rejected'}</StatusBadge>
              </div>
              <p className={styles.muted}>Approver: {s.approver}{s.turnaround ? `. ${s.turnaround}` : ''}. {s.basis}</p>
              {s.decision && <p className={styles.small}>By {s.decision.byRole}{s.decision.comment ? `: ${s.decision.comment}` : ''} (event #{s.decision.seq})</p>}
              {draft.status === 'pending_approval' && !s.decision && (
                <div className={styles.decide}>
                  <input type="text" placeholder="Comment (required to reject)" value={c} onChange={e => setComments(p => ({ ...p, [s.key]: e.target.value }))} aria-label={`Comment for ${s.name}`} disabled={!gate.allowed} />
                  <button type="button" className={styles.btnPrimary} disabled={!gate.allowed} onClick={() => { updateDraft(draft.id, (d, seq, r) => decide(d, s.key, r, 'approved', c, seq)); }}>Approve step</button>
                  <button type="button" className={styles.btnDanger} disabled={!gate.allowed || !c.trim()} onClick={() => { updateDraft(draft.id, (d, seq, r) => decide(d, s.key, r, 'rejected', c, seq)); }}>Reject</button>
                  {!gate.allowed && <span className={styles.small}>{gate.reasons.join(' ')}</span>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
