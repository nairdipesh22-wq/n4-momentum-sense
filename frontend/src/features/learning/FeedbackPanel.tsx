import { useEffect, useMemo, useState } from 'react';
import { Card, ProvenanceChip, StatusBadge, type BadgeTone } from '../../components/ui';
import type { DemoFeedback } from '../../types';
import { analyseOffer, type DecisionData } from '../decision/engine';
import type { Draft } from '../drafts/types';
import { CHOICE_LABEL, type LoggedDecision } from '../history/decisionLog';
import {
  clearFeedback, DECISION_LABEL, FEEDBACK_REASONS, recordFeedback, tally, validateFeedback, type FeedbackDecision, type FeedbackEntry, type FeedbackReason,
} from './feedback';
import styles from './Learning.module.css';

const TONE: Record<FeedbackDecision, BadgeTone> = { approved: 'ok', rejected: 'risk', modified: 'warn' };

interface Props { data: DecisionData; drafts: Draft[]; logged: LoggedDecision[]; entries: FeedbackEntry[]; seeded: DemoFeedback[]; initialDraftId: string | null; initialDecisionId: string | null }

export function FeedbackPanel({ data, drafts, logged, entries, seeded, initialDraftId, initialDecisionId }: Props) {
  const recs = useMemo(() => data.offers.offers.map(o => analyseOffer(o.id, data)).filter(r => r && r.recommended).map(r => ({
    offerId: r!.facts.offer.id, actionId: r!.recommended!.action.id, label: `Signal ${r!.facts.offer.id}: ${r!.recommended!.action.id} ${r!.recommended!.action.name}` })), [data]);
  const [subject, setSubject] = useState(initialDraftId && drafts.some(d => d.id === initialDraftId) ? `draft:${initialDraftId}` : initialDecisionId && logged.some(d => d.id === initialDecisionId) ? `decision:${initialDecisionId}` : '');
  const [decision, setDecision] = useState<FeedbackDecision | ''>('');
  const [reason, setReason] = useState<FeedbackReason | ''>('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // A draft that was just approved or rejected suggests the matching decision.
  useEffect(() => {
    const d = drafts.find(x => `draft:${x.id}` === subject);
    if (d?.status === 'approved') setDecision(v => v || 'approved');
    if (d?.status === 'rejected') setDecision(v => v || 'rejected');
  }, [subject, drafts]);

  const resolve = () => {
    const [kind, id] = subject.split(':');
    if (kind === 'draft') { const d = drafts.find(x => x.id === id); return d ? { offerId: d.offerId, actionId: d.actionId, draftId: d.id } : null; }
    if (kind === 'decision') { const l = logged.find(x => x.id === id); return l ? { offerId: l.offerId, actionId: 'A00', draftId: null, decisionId: l.id } : null; }
    if (kind === 'offer') { const r = recs.find(x => x.offerId === id); return r ? { offerId: r.offerId, actionId: r.actionId, draftId: null } : null; }
    return null;
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const s = resolve();
    const input = { ...(s ?? {}), decision: decision || undefined, reason: reason || undefined, comment };
    const msg = validateFeedback(input);
    if (msg || !s || !decision || !reason) { setError(msg ?? 'Choose what the feedback is about.'); setSaved(null); return; }
    const entry = recordFeedback({ ...s, decision, reason, comment });
    setError(null); setSaved(entry ? `Recorded ${entry.id} as simulated demo feedback.` : null);
    setDecision(''); setReason(''); setComment('');
  };
  const t = tally(entries);

  return (
    <Card title="Decision feedback" subtitle="Record what a reviewer did with a recommendation and why. Simulated demo feedback only." action={<ProvenanceChip value="DEMO" />}>
      <form className={styles.form} onSubmit={submit} noValidate>
        <label>About
          <select value={subject} onChange={e => setSubject(e.target.value)}>
            <option value="">Choose a draft or a recommendation</option>
            {drafts.length > 0 && <optgroup label="Drafts">{drafts.map(d => <option key={d.id} value={`draft:${d.id}`}>{d.id} {d.actionId} {d.actionName} ({d.status.replace('_', ' ')})</option>)}</optgroup>}
            {logged.length > 0 && <optgroup label="Logged decisions">{logged.map(l => <option key={l.id} value={`decision:${l.id}`}>{l.id} signal {l.offerId}: {CHOICE_LABEL[l.choice]}</option>)}</optgroup>}
            <optgroup label="Recommendations">{recs.map(r => <option key={r.offerId} value={`offer:${r.offerId}`}>{r.label}</option>)}</optgroup>
          </select>
        </label>
        <fieldset className={styles.radios}>
          <legend>Decision</legend>
          {(Object.keys(DECISION_LABEL) as FeedbackDecision[]).map(k => (
            <label key={k}><input type="radio" name="decision" checked={decision === k} onChange={() => setDecision(k)} /> {DECISION_LABEL[k]}</label>
          ))}
        </fieldset>
        <label>Feedback reason
          <select value={reason} onChange={e => setReason(e.target.value as FeedbackReason)}>
            <option value="">Choose a reason</option>
            {FEEDBACK_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <label>Reviewer comment {decision && decision !== 'approved' && <span className={styles.muted}>(required)</span>}
          <textarea rows={3} value={comment} onChange={e => setComment(e.target.value)} placeholder="What should change, or why was it fine?" />
        </label>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {saved && <p className={styles.okNote} role="status">{saved}</p>}
        <div className={styles.row}><button type="submit" className={styles.btnPrimary}>Record demo feedback</button></div>
      </form>

      <h3 className={styles.sub}>Recorded feedback <span className={styles.muted}>({entries.length} from you, {seeded.length} supplied)</span></h3>
      {entries.length > 0 && (
        <p className={styles.tally}>
          {(Object.keys(DECISION_LABEL) as FeedbackDecision[]).map(k => <StatusBadge key={k} tone={TONE[k]}>{DECISION_LABEL[k]} {t.byDecision[k]}</StatusBadge>)}
          {t.byReason.slice(0, 3).map(([r, n]) => <span key={r} className={styles.muted}>{r}: {n}</span>)}
        </p>
      )}
      <ul className={styles.fb}>
        {entries.map(e => (
          <li key={e.id}>
            <div className={styles.fbHead}><strong>{e.id}</strong> <StatusBadge tone={TONE[e.decision]}>{DECISION_LABEL[e.decision]}</StatusBadge> <ProvenanceChip value="DEMO" /></div>
            <p>Signal {e.offerId}{e.actionId ? `, action ${e.actionId}` : ''}{e.draftId ? `, draft ${e.draftId}` : ''}{e.decisionId ? `, decision ${e.decisionId}` : ''}. Reason: {e.reason}.</p>
            {e.comment && <p className={styles.muted}>{e.comment}</p>}
          </li>
        ))}
        {seeded.map(r => (
          <li key={r.id}>
            <div className={styles.fbHead}><strong>{r.id}</strong> <StatusBadge tone="neutral">Supplied note</StatusBadge> <ProvenanceChip value="DEMO" /></div>
            <p>{r.refType === 'offer' ? 'Signal' : 'Action'} {r.refId}. {r.note}</p>
          </li>
        ))}
      </ul>
      {entries.length > 0 && <button type="button" className={styles.btn} onClick={() => { if (window.confirm('Clear all feedback you recorded in this browser?')) clearFeedback(); }}>Clear my demo feedback</button>}
    </Card>
  );
}
