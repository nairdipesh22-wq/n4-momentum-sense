import { Search, X } from 'lucide-react';
import type { SignalChannel } from '../../types';
import { CHANNEL_LABEL, CHANNELS } from '../../utils';
import type { Filters, SortKey } from './filters';
import { activeFilterCount, DEFAULT_FILTERS } from './filters';
import type { SignalStatusKey, EvidenceLevel } from './model';
import styles from './FilterBar.module.css';

export interface FilterOptions {
  brands: { id: string; name: string; count: number }[];
  categories: { id: string; label: string; count: number }[];
  minDay: string;
  maxDay: string;
}

const STATUSES: { key: SignalStatusKey; label: string }[] = [
  { key: 'live', label: 'Live' }, { key: 'upcoming', label: 'Upcoming' }, { key: 'teaser', label: 'Teaser' }, { key: 'ended', label: 'Ended' },
  { key: 'recurring', label: 'Recurring' }, { key: 'open', label: 'Open window' }, { key: 'unknown', label: 'Dates not stated' },
];
const EVIDENCE: { key: EvidenceLevel; label: string }[] = [
  { key: 'corroborated', label: 'Corroborated (2+ channels)' }, { key: 'repeated', label: 'Repeated on one channel' }, { key: 'single', label: 'Single message' },
];
const toggle = <T,>(arr: T[], v: T): T[] => (arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);

interface Props { filters: Filters; options: FilterOptions; onChange: (f: Filters) => void; shown: number; total: number }

export function FilterBar({ filters: f, options, onChange, shown, total }: Props) {
  const set = (patch: Partial<Filters>) => onChange({ ...f, ...patch });
  const n = activeFilterCount(f);
  return (
    <section className={styles.bar} aria-label="Signal filters">
      <div className={styles.searchRow}>
        <label className={styles.search}>
          <Search size={16} aria-hidden />
          <input type="search" value={f.q} placeholder="Search competitor, offer, message text, city or ID" onChange={e => set({ q: e.target.value })} aria-label="Search signals" />
        </label>
        <label className={styles.field}>
          <span>Sort</span>
          <select value={f.sort} onChange={e => set({ sort: e.target.value as SortKey })}>
            <option value="recent">Most recently seen</option><option value="start">Offer start date</option>
            <option value="evidence">Most evidence</option><option value="competitor">Competitor A-Z</option>
          </select>
        </label>
      </div>

      <div className={styles.group}>
        <span className={styles.label}>Competitor</span>
        <div className={styles.chips}>
          {options.brands.map(b => (
            <button key={b.id} type="button" className={`${styles.chip} ${f.brands.includes(b.id) ? styles.on : ''}`} aria-pressed={f.brands.includes(b.id)} onClick={() => set({ brands: toggle(f.brands, b.id) })}>
              {b.name} <span className={styles.n}>{b.count}</span>
            </button>
          ))}
        </div>
      </div>
      <div className={styles.group}>
        <span className={styles.label}>Channel</span>
        <div className={styles.chips}>
          {CHANNELS.map((c: SignalChannel) => (
            <button key={c} type="button" className={`${styles.chip} ${f.channels.includes(c) ? styles.on : ''}`} aria-pressed={f.channels.includes(c)} onClick={() => set({ channels: toggle(f.channels, c) })}>{CHANNEL_LABEL[c]}</button>
          ))}
        </div>
      </div>
      <div className={styles.group}>
        <span className={styles.label}>Category</span>
        <div className={styles.chips}>
          {options.categories.map(c => (
            <button key={c.id} type="button" className={`${styles.chip} ${f.categories.includes(c.id) ? styles.on : ''}`} aria-pressed={f.categories.includes(c.id)} onClick={() => set({ categories: toggle(f.categories, c.id) })}>
              {c.label} <span className={styles.n}>{c.count}</span>
            </button>
          ))}
        </div>
      </div>

      <div className={styles.fields}>
        <label className={styles.field}><span>Received from</span>
          <input type="date" value={f.from} min={options.minDay} max={options.maxDay} onChange={e => set({ from: e.target.value })} /></label>
        <label className={styles.field}><span>Received to</span>
          <input type="date" value={f.to} min={options.minDay} max={options.maxDay} onChange={e => set({ to: e.target.value })} /></label>
        <label className={styles.field}><span>Provenance</span>
          <select value={f.provenance} onChange={e => set({ provenance: e.target.value as Filters['provenance'] })}>
            <option value="all">All</option><option value="synthetic">Synthetic</option><option value="real">Real only</option>
          </select></label>
        <label className={styles.field}><span>Signal status</span>
          <select value={f.status} onChange={e => set({ status: e.target.value as Filters['status'] })}>
            <option value="all">Any</option>{STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select></label>
        <label className={styles.field}><span>Evidence</span>
          <select value={f.evidence} onChange={e => set({ evidence: e.target.value as Filters['evidence'] })}>
            <option value="all">Any</option>{EVIDENCE.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select></label>
        <label className={styles.check}><input type="checkbox" checked={f.posterOnly} onChange={e => set({ posterOnly: e.target.checked })} /> Has poster</label>
      </div>

      <div className={styles.summary} role="status" aria-live="polite">
        <span>Showing <strong>{shown}</strong> of {total} signals</span>
        {n > 0 && <button type="button" className={styles.clear} onClick={() => onChange({ ...DEFAULT_FILTERS, sort: f.sort })}><X size={14} /> Clear {n} filter{n === 1 ? '' : 's'}</button>}
      </div>
    </section>
  );
}
