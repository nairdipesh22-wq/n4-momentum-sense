import { DataTable, ProvenanceChip, StatusBadge, type Column } from '../../components/ui';
import type { Offer } from '../../types';
import { formatWindow } from '../../utils';

const columns: Column<Offer>[] = [
  { key: 'id', header: 'Offer', render: o => <strong>{o.id}</strong> },
  { key: 'brand', header: 'Competitor', render: o => o.brandName },
  { key: 'summary', header: 'What', render: o => <>{o.summary ?? 'n/a'} {o.isTeaser && <StatusBadge tone="info">Teaser</StatusBadge>}</> },
  { key: 'window', header: 'Window', render: o => (formatWindow(o.validity.from, o.validity.to) ?? o.validity.recurrence ?? 'Not stated') },
  { key: 'evidence', header: 'Evidence', render: o => `${o.messageCount} msg · ${o.channels.join(', ')}` },
  { key: 'poster', header: 'Poster', render: o => o.posterId ?? 'None' },
  { key: 'prov', header: 'Data', render: o => <ProvenanceChip value={o.provenance.includes('REAL') ? 'REAL' : 'SYNTHETIC'} /> },
];

export function OfferTable({ offers }: { offers: Offer[] }) {
  return <DataTable columns={columns} rows={offers} rowKey={o => o.id} />;
}
