import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CostEstimate, DataTable, EmptyState, PageHeader, ProvenanceChip, StatusBadge, type BadgeTone, type Column } from '../components/ui';
import { markStep } from '../features/demo/journey';
import { useDrafts } from '../features/drafts/draftStore';
import { STATUS_LABEL } from '../features/drafts/logic/workflow';
import { CHOICE_LABEL, useDecisionLog } from '../features/history/decisionLog';
import { useFeedback } from '../features/learning/feedback';
import { formatInr } from '../utils';
import styles from '../features/history/History.module.css';

interface Row { ref: string; kind: 'Draft' | 'Logged decision'; offerId: string; action: string; outcome: string; group: string; tone: BadgeTone; detail: string; cost: number | null; seq: number; feedbackCount: number }
interface Ev { seq: number; ref: string; role: string; note: string }

export function HistoryPage() {
  useEffect(() => markStep('history'), []);
  const { drafts } = useDrafts();
  const { entries: logged } = useDecisionLog();
  const { entries: feedback } = useFeedback();
  const [group, setGroup] = useState('all');
  const [q, setQ] = useState('');

  const rows: Row[] = useMemo(() => [
    ...drafts.map((d): Row => {
      const tone: BadgeTone = d.status === 'approved' ? 'ok' : d.status === 'rejected' ? 'risk' : d.status === 'pending_approval' ? 'warn' : 'neutral';
      const trail = d.steps.map(s => `${s.name}: ${s.decision ? `${s.decision.outcome} by ${s.decision.byRole}` : 'waiting'}`).join('; ');
      return { ref: d.id, kind: 'Draft', offerId: d.offerId, action: `${d.actionId} ${d.actionName}`, outcome: STATUS_LABEL[d.status], group: d.status, tone, detail: trail, cost: d.costInr,
        seq: d.events[d.events.length - 1]?.seq ?? 0, feedbackCount: feedback.filter(f => f.draftId === d.id).length };
    }),
    ...logged.map((l): Row => ({ ref: l.id, kind: 'Logged decision', offerId: l.offerId, action: 'A00 Do nothing (log and monitor)', outcome: CHOICE_LABEL[l.choice], group: l.choice, tone: 'neutral',
      detail: `${l.role}${l.note ? `: ${l.note}` : ''}. Engine outcome was ${l.engineOutcome.replace(/_/g, ' ')}${l.engineActionId ? ` (${l.engineActionId})` : ''}.`, cost: 0, seq: l.seq,
      feedbackCount: feedback.filter(f => f.decisionId === l.id).length })),
  ].sort((a, b) => b.seq - a.seq), [drafts, logged, feedback]);

  const events: Ev[] = useMemo(() => [
    ...drafts.flatMap(d => d.events.map(e => ({ seq: e.seq, ref: d.id, role: e.role, note: e.note }))),
    ...logged.map(l => ({ seq: l.seq, ref: l.id, role: l.role, note: `${CHOICE_LABEL[l.choice]} for signal ${l.offerId}.${l.note ? ` ${l.note}` : ''}` })),
  ].sort((a, b) => b.seq - a.seq), [drafts, logged]);

  const shown = rows.filter(r => (group === 'all' || r.group === group) && (!q.trim() || `${r.ref} ${r.offerId} ${r.action} ${r.detail}`.toLowerCase().includes(q.trim().toLowerCase())));
  const groups = [...new Set(rows.map(r => r.group))];
  const cols: Column<Row>[] = [
    { key: 'ref', header: 'Record', render: r => <><strong>{r.ref}</strong><br /><span className={styles.muted}>{r.kind}</span></> },
    { key: 'sig', header: 'Signal', render: r => <Link to={`/decision-studio/${r.offerId}`}>{r.offerId}</Link> },
    { key: 'act', header: 'Action', render: r => r.action },
    { key: 'out', header: 'Decision', render: r => <StatusBadge tone={r.tone}>{r.outcome}</StatusBadge> },
    { key: 'cost', header: 'Estimated cost', render: r => (r.cost == null ? 'n/a' : <CostEstimate>{formatInr(r.cost)}</CostEstimate>) },
    { key: 'det', header: 'Approvals and notes', render: r => <span className={styles.muted}>{r.detail}</span> },
    { key: 'fb', header: 'Feedback', render: r => (r.feedbackCount ? <StatusBadge tone="ok">{r.feedbackCount} recorded</StatusBadge> : null) },
  ];
  return (
    <>
      <PageHeader stage="Record" title="Decision history"
        description="Every draft and logged decision made in this demo, with who approved or rejected it and why. Demo records stored in this browser only." />
      <div className={styles.stack}>
        <Card title="Decisions" subtitle={`${rows.length} record${rows.length === 1 ? '' : 's'}. These are workflow records, not campaign results.`} action={<ProvenanceChip value="DEMO" />}>
          {rows.length === 0 ? (
            <EmptyState title="No decisions recorded yet">Analyse a signal in <Link to="/decision-studio">Decision Studio</Link>, then log a Hold / Do Nothing decision.</EmptyState>
          ) : (
            <>
              <div className={styles.filters}>
                <label>Decision<select value={group} onChange={e => setGroup(e.target.value)}><option value="all">All</option>{groups.map(g => <option key={g} value={g}>{STATUS_LABEL[g as keyof typeof STATUS_LABEL] ?? CHOICE_LABEL[g as keyof typeof CHOICE_LABEL] ?? g}</option>)}</select></label>
                <label>Search<input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="ID, signal, action or note" /></label>
                <span className={styles.muted}>{shown.length} of {rows.length}</span>
              </div>
              {shown.length ? <DataTable columns={cols} rows={shown} rowKey={r => r.ref} /> : <EmptyState title="No records match">Change the filters.</EmptyState>}
            </>
          )}
        </Card>
        <Card title="Event log" subtitle="Newest first. The demo clock is fixed, so events are ordered by number.">
          {events.length === 0 ? <p className={styles.muted}>No events yet.</p> : (
            <ol className={styles.events}>{events.map(e => <li key={`${e.ref}-${e.seq}`}><strong>#{e.seq}</strong> <code>{e.ref}</code> {e.role}: {e.note}</li>)}</ol>
          )}
        </Card>
      </div>
    </>
  );
}
