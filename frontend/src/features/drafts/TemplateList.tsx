import { DataTable, StatusBadge, type Column } from '../../components/ui';
import type { CreativeTemplate } from '../../types';

const columns: Column<CreativeTemplate>[] = [
  { key: 'ref', header: 'For', render: t => <strong>{t.refId}</strong> },
  { key: 'name', header: 'Template', render: t => t.name },
  { key: 'ch', header: 'Channels', render: t => [t.whatsappText && 'WhatsApp', t.smsText && 'SMS', t.pushBody && 'Push', t.inAppCard && 'In-app'].filter(Boolean).join(', ') },
  { key: 'dates', header: 'Dates', render: t => (t.hasHardCodedDates ? <StatusBadge tone="warn">Hard-coded dates</StatusBadge> : <StatusBadge tone="ok">Generic</StatusBadge>) },
];

export function TemplateList({ templates }: { templates: CreativeTemplate[] }) {
  return <DataTable columns={columns} rows={templates} rowKey={t => t.id} />;
}
