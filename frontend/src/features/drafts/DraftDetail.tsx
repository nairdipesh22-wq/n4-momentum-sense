import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, MessageSquareHeart, Pencil, Save, Send, Undo2, RotateCcw, Trash2 } from 'lucide-react';
import { Card, CostEstimate, StatusBadge, type BadgeTone } from '../../components/ui';
import { formatInr } from '../../utils';
import { ConstraintCheckList } from '../decision/ConstraintCheckList';
import { fmtDate } from '../decision/engine/time';
import { ApprovalPanel } from './ApprovalPanel';
import { deleteDraft, updateDraft } from './draftStore';
import { checkDraft } from './logic/compliance';
import { applyEdit, canEdit, STATUS_LABEL, submit, submitGate, revise, withdraw } from './logic/workflow';
import type { Draft, DraftStatus } from './types';
import type { DraftInputs } from './useDraftInputs';
import styles from './Drafts.module.css';

const TONE: Record<DraftStatus, BadgeTone> = { draft: 'neutral', pending_approval: 'warn', approved: 'ok', rejected: 'risk' };
export const DraftStatusBadge = ({ status }: { status: DraftStatus }) => <StatusBadge tone={TONE[status]}>{STATUS_LABEL[status]}</StatusBadge>;

function Preview({ draft }: { draft: Draft }) {
  return (
    <div className={styles.previews} aria-label="Copy preview">
      {draft.copy.map(b => (
        <figure key={b.channel} className={styles.bubbleWrap}>
          <figcaption>{b.channel} <span className={styles.muted}>({b.source}{b.edited ? ', edited' : ''})</span></figcaption>
          <div className={styles.bubble}>{b.text || <em>No copy</em>}</div>
        </figure>
      ))}
      <p className={styles.small}>Preview only. Nothing is sent or published.</p>
    </div>
  );
}

export function DraftDetail({ draft, role, inputs }: { draft: Draft; role: string; inputs: DraftInputs }) {
  const [mode, setMode] = useState<'preview' | 'edit'>('preview');
  const [form, setForm] = useState({ title: draft.title, description: draft.description, copy: draft.copy });
  const [ack, setAck] = useState(draft.manualAcknowledged);
  const editable = canEdit(draft);
  const dirty = form.title !== draft.title || form.description !== draft.description || form.copy.some((b, i) => b.text !== draft.copy[i]?.text);
  // While editing, checks run on the unsaved text so problems show straight away.
  const working: Draft = editable ? { ...draft, ...form } : draft;
  const names = useMemo(() => [...new Set([...inputs.names, draft.competitorName])], [inputs.names, draft.competitorName]);
  const checks = useMemo(() => checkDraft(working, inputs.limits, names), [working, inputs.limits, names]);
  const savedChecks = useMemo(() => checkDraft(draft, inputs.limits, names), [draft, inputs.limits, names]);
  const gate = submitGate(draft, savedChecks, ack);
  const manualN = savedChecks.filter(c => c.status === 'manual').length + draft.snapshot.manualRuleIds.length;
  const approver = draft.steps.map(s => `${s.name}: ${s.approver}`).join(' · ');

  return (
    <div className={styles.stack}>
      <div className={styles.banner} role="note">
        <strong>Draft workspace.</strong> Nothing here is sent or published. Approval records a sign-off only. Copy starts from supplied templates or demo-composed text, not AI.
      </div>

      <Card title={form.title || draft.title} subtitle={`${draft.id} · version ${draft.version} · from signal ${draft.offerId}`} action={<DraftStatusBadge status={draft.status} />}>
        {mode === 'edit' && editable ? (
          <div className={styles.form}>
            <label>Campaign title<input type="text" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} /></label>
            <label>Campaign description<textarea rows={4} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} /></label>
          </div>
        ) : <p>{form.description || draft.description}</p>}
        <dl className={styles.dl}>
          <div><dt>Action</dt><dd><code>{draft.actionId}</code> {draft.actionName}</dd></div>
          <div><dt>Trigger</dt><dd><code>{draft.triggerId}</code> {draft.triggerName}</dd></div>
          <div><dt>Customer segment</dt><dd>{draft.segment}</dd></div>
          <div><dt>Channels</dt><dd>{draft.channels.join(', ')}</dd></div>
          <div><dt>Estimated audience</dt><dd>{draft.audience.toLocaleString('en-IN')} members</dd></div>
          <div><dt>Estimated cost</dt><dd><CostEstimate variant="highlight">{formatInr(draft.costInr)}</CostEstimate> <span className={styles.muted}>({formatInr(draft.costLowInr)} to {formatInr(draft.costHighInr)})</span></dd></div>
          <div><dt>Approval level</dt><dd>{approver || 'n/a'}</dd></div>
          <div><dt>Planned window</dt><dd>{fmtDate(draft.playWindow.launchDate)} to {fmtDate(draft.playWindow.endDate)}</dd></div>
        </dl>
        <p className={styles.small}>Recommendation from {draft.snapshot.engineVersion} (deterministic demo logic). Confidence {draft.snapshot.confidence}. Guardrails: {draft.snapshot.counts.pass} pass, {draft.snapshot.counts.fail} fail, {draft.snapshot.counts.manual} manual. <Link to={`/decision-studio/${draft.offerId}`}>Open the analysis</Link></p>
      </Card>

      <Card title="Marketing copy" subtitle={draft.templateNote}
        action={editable && (
          <div className={styles.seg} role="group" aria-label="Copy view">
            <button type="button" aria-pressed={mode === 'preview'} className={mode === 'preview' ? styles.on : ''} onClick={() => setMode('preview')}><Eye size={14} aria-hidden /> Preview</button>
            <button type="button" aria-pressed={mode === 'edit'} className={mode === 'edit' ? styles.on : ''} onClick={() => setMode('edit')}><Pencil size={14} aria-hidden /> Edit</button>
          </div>
        )}>
        {mode === 'edit' && editable ? (
          <div className={styles.form}>
            {form.copy.map((b, i) => (
              <label key={b.channel}>{b.channel} <span className={styles.muted}>({b.source}) {b.text.length} characters</span>
                <textarea rows={3} value={b.text} onChange={e => setForm(f => ({ ...f, copy: f.copy.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) }))} />
              </label>
            ))}
          </div>
        ) : <Preview draft={{ ...draft, copy: editable ? form.copy : draft.copy }} />}
        {editable && (
          <div className={styles.actions}>
            <button type="button" className={styles.btnPrimary} disabled={!dirty} onClick={() => updateDraft(draft.id, (d, seq, r) => applyEdit(d, form, r, seq))}><Save size={15} aria-hidden /> Save draft</button>
            {dirty && <span className={styles.small}>Unsaved changes. Checks below already use the edited text.</span>}
          </div>
        )}
      </Card>

      <Card title="Brand compliance checks" subtitle="Supplied Brand Voice and guardrails applied to the copy. Manual Review means a person must check it.">
        <ConstraintCheckList checks={checks} />
      </Card>

      <Card title="Approval" subtitle="Each step needs its own approver. Higher spend roles may approve lower spend tiers.">
        {draft.status === 'draft' && (
          <div className={styles.submit}>
            {manualN > 0 && (
              <label className={styles.ack}><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} /> I have reviewed the {manualN} Manual Review item{manualN > 1 ? 's' : ''} (brand checks and guardrails).</label>
            )}
            {dirty && <p className={styles.small}>Save your edits before submitting.</p>}
            {!gate.allowed && <ul className={styles.reasons}>{gate.reasons.map(r => <li key={r}>{r}</li>)}</ul>}
            <button type="button" className={styles.btnPrimary} disabled={!gate.allowed || dirty} onClick={() => updateDraft(draft.id, (d, seq, r) => submit(d, r, ack, seq))}><Send size={15} aria-hidden /> Submit for approval</button>
          </div>
        )}
        {draft.status !== 'draft' && <ApprovalPanel draft={draft} role={role} />}
        {draft.status === 'pending_approval' && <div className={styles.actions}><button type="button" className={styles.btn} onClick={() => updateDraft(draft.id, (d, seq, r) => withdraw(d, r, seq))}><Undo2 size={15} aria-hidden /> Withdraw to draft</button></div>}
        {draft.status === 'rejected' && <div className={styles.actions}><button type="button" className={styles.btn} onClick={() => updateDraft(draft.id, (d, seq, r) => revise(d, r, seq))}><RotateCcw size={15} aria-hidden /> Reopen as new version</button></div>}
        {draft.status === 'approved' && <p className={styles.okNote}>All approvals are recorded. This draft is <strong>not sent</strong>. Sending and publishing are outside this tool.</p>}
        {(draft.status === 'approved' || draft.status === 'rejected') && (
          <p><Link className={styles.btn} to={`/learning?draft=${draft.id}`}><MessageSquareHeart size={15} aria-hidden /> Record demo feedback</Link></p>
        )}
      </Card>

      <Card title="History" subtitle="Ordered by event number. The demo clock is fixed, so no real times are shown.">
        <ol className={styles.history}>{[...draft.events].reverse().map(e => <li key={e.seq}><strong>#{e.seq}</strong> {e.role}: {e.note}</li>)}</ol>
        {draft.status === 'draft' && <div className={styles.actions}><button type="button" className={styles.btnDanger} onClick={() => { if (window.confirm(`Delete ${draft.id}? This cannot be undone.`)) deleteDraft(draft.id); }}><Trash2 size={15} aria-hidden /> Delete draft</button></div>}
      </Card>
    </div>
  );
}
