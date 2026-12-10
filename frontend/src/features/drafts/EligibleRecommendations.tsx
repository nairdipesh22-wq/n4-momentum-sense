import { useMemo } from 'react';
import { Card, DataTable, StatusBadge, type Column } from '../../components/ui';
import { formatInr } from '../../utils';
import { analyseOffer, type DecisionResult } from '../decision/engine';
import { CreateDraftButton } from './CreateDraftButton';
import type { DraftInputs } from './useDraftInputs';

/** Recommendations that can become drafts. Hold / Monitor outcomes are listed separately so nothing is hidden. */
export function EligibleRecommendations({ inputs }: { inputs: DraftInputs }) {
  const results = useMemo(() => inputs.data.offers.offers.map(o => analyseOffer(o.id, inputs.data)).filter((r): r is DecisionResult => !!r), [inputs.data]);
  const eligible = results.filter(r => r.outcome.kind !== 'hold_monitor' && r.recommended);
  const holds = results.length - eligible.length;
  const cols: Column<DecisionResult>[] = [
    { key: 's', header: 'Signal', render: r => <><strong>{r.facts.offer.id}</strong> {r.facts.offer.brandName}<br /><span style={{ color: 'var(--color-text-muted)' }}>{r.facts.offer.summary}</span></> },
    { key: 'a', header: 'Recommended action', render: r => <><code>{r.recommended!.action.id}</code> {r.recommended!.action.name}</> },
    { key: 'c', header: 'Cost', render: r => formatInr(r.recommended!.cost.totalInr) },
    { key: 'p', header: 'Approver', render: r => r.recommended!.approval.spendApprover ?? 'n/a' },
    { key: 'k', header: 'Confidence', render: r => <StatusBadge tone="warn">{r.confidence.level}</StatusBadge> },
    { key: 'd', header: '', render: r => <CreateDraftButton result={r} inputs={inputs} /> },
  ];
  return (
    <Card title="Recommendations ready to draft" subtitle={`${eligible.length} of ${results.length} signals have an unblocked recommendation. ${holds} are Hold / Monitor and cannot be drafted.`}>
      <DataTable columns={cols} rows={eligible} rowKey={r => r.facts.offer.id} />
    </Card>
  );
}
