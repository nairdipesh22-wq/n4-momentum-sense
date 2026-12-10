import { StatusBadge } from './StatusBadge';

/** Distinguishes synthetic from real / reference / demo data everywhere it is shown. */
export function ProvenanceChip({ value }: { value: 'SYNTHETIC' | 'REAL' | 'REFERENCE' | 'DEMO' }) {
  const tone = value === 'REAL' ? 'ok' : value === 'REFERENCE' ? 'info' : value === 'DEMO' ? 'warn' : 'neutral';
  const title = { SYNTHETIC: 'Synthetic sample data', REAL: 'Real message', REFERENCE: 'Publicly reported reference', DEMO: 'Simulated demo data, not measured' }[value];
  return <StatusBadge tone={tone} title={title}>{value}</StatusBadge>;
}
