import type { SignalChannel } from '../../types';
import type { EvidenceLevel, SignalStatusKey, SignalView } from './model';

export type SortKey = 'recent' | 'start' | 'evidence' | 'competitor';
export type ProvenanceFilter = 'all' | 'synthetic' | 'real';

export interface Filters {
  q: string;
  brands: string[];
  channels: SignalChannel[];
  categories: string[];
  from: string; // received on/after (YYYY-MM-DD, IST)
  to: string;   // received on/before
  provenance: ProvenanceFilter;
  status: SignalStatusKey | 'all';
  evidence: EvidenceLevel | 'all';
  posterOnly: boolean;
  sort: SortKey;
}

export const DEFAULT_FILTERS: Filters = { q: '', brands: [], channels: [], categories: [], from: '', to: '', provenance: 'all', status: 'all', evidence: 'all', posterOnly: false, sort: 'recent' };

const list = (v: string | null) => (v ? v.split(',').filter(Boolean) : []);

export function parseFilters(p: URLSearchParams): Filters {
  return {
    q: p.get('q') ?? '', brands: list(p.get('brand')), channels: list(p.get('channel')) as SignalChannel[], categories: list(p.get('cat')),
    from: p.get('from') ?? '', to: p.get('to') ?? '', provenance: (p.get('prov') as ProvenanceFilter) || 'all',
    status: (p.get('status') as Filters['status']) || 'all', evidence: (p.get('evidence') as Filters['evidence']) || 'all',
    posterOnly: p.get('poster') === '1', sort: (p.get('sort') as SortKey) || 'recent',
  };
}

export function serializeFilters(f: Filters): URLSearchParams {
  const p = new URLSearchParams();
  const set = (k: string, v: string) => v && p.set(k, v);
  set('q', f.q); set('brand', f.brands.join(',')); set('channel', f.channels.join(',')); set('cat', f.categories.join(','));
  set('from', f.from); set('to', f.to);
  if (f.provenance !== 'all') p.set('prov', f.provenance);
  if (f.status !== 'all') p.set('status', f.status);
  if (f.evidence !== 'all') p.set('evidence', f.evidence);
  if (f.posterOnly) p.set('poster', '1');
  if (f.sort !== 'recent') p.set('sort', f.sort);
  return p;
}

export const activeFilterCount = (f: Filters): number =>
  [f.q, f.brands.length, f.channels.length, f.categories.length, f.from, f.to, f.provenance !== 'all', f.status !== 'all', f.evidence !== 'all', f.posterOnly].filter(Boolean).length;

const day = (iso: string) => iso.slice(0, 10); // receivedAt is already IST (+05:30)

export function applyFilters(views: SignalView[], f: Filters): SignalView[] {
  const q = f.q.trim().toLowerCase();
  const out = views.filter(v => {
    if (q && !q.split(/\s+/).every(t => v.searchText.includes(t))) return false;
    if (f.brands.length && !f.brands.includes(v.offer.brandId)) return false;
    if (f.channels.length && !f.channels.some(c => v.offer.channels.includes(c))) return false;
    if (f.categories.length && !f.categories.includes(v.category.id)) return false;
    if ((f.from || f.to) && !v.evidence.some(e => (!f.from || day(e.receivedAt) >= f.from) && (!f.to || day(e.receivedAt) <= f.to))) return false;
    if (f.provenance === 'synthetic' && !v.isSynthetic) return false;
    if (f.provenance === 'real' && !v.hasReal) return false;
    if (f.status !== 'all' && v.status.key !== f.status) return false;
    if (f.evidence !== 'all' && v.evidenceStatus.level !== f.evidence) return false;
    if (f.posterOnly && !v.poster) return false;
    return true;
  });
  const cmp: Record<SortKey, (a: SignalView, b: SignalView) => number> = {
    recent: (a, b) => b.offer.lastSeenAt.localeCompare(a.offer.lastSeenAt),
    start: (a, b) => (a.offer.validity.from ?? '9999').localeCompare(b.offer.validity.from ?? '9999'),
    evidence: (a, b) => b.offer.messageCount - a.offer.messageCount || b.offer.lastSeenAt.localeCompare(a.offer.lastSeenAt),
    competitor: (a, b) => a.offer.brandName.localeCompare(b.offer.brandName) || a.offer.id.localeCompare(b.offer.id),
  };
  return out.sort(cmp[f.sort]);
}
