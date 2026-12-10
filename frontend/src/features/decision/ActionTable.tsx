import { DataTable, StatusBadge, type Column } from '../../components/ui';
import type { Action } from '../../types';

export const SMALL_SAMPLE_THRESHOLD = 5;

const columns: Column<Action>[] = [
  { key: 'id', header: 'Action', render: a => <strong>{a.id}</strong> },
  { key: 'name', header: 'Name', render: a => a.name },
  { key: 'lead', header: 'Min lead', render: a => (a.minLeadTimeHours == null ? 'n/a' : `${a.minLeadTimeHours} h`) },
  { key: 'plays', header: 'Past plays', render: a => {
    const n = a.history.pastPlaysN;
    return n == null ? 'n/a' : <>{n} {n < SMALL_SAMPLE_THRESHOLD && <StatusBadge tone="warn" title="Fewer than 5 past plays">Small sample</StatusBadge>}</>;
  } },
  { key: 'lift', header: 'Median lift', render: a => (a.history.liftMedianPct == null ? 'n/a' : `${a.history.liftMedianPct}%`) },
  { key: 'legal', header: 'Legal', render: a => (a.legalReviewRequired ? <StatusBadge tone="risk">Review</StatusBadge> : 'No') },
];

export function ActionTable({ actions }: { actions: Action[] }) {
  return <DataTable columns={columns} rows={actions} rowKey={a => a.id} />;
}
