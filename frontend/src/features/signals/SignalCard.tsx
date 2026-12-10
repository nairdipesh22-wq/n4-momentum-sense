import { Link, useLocation } from 'react-router-dom';
import { Mail, MapPin, MessageCircle, MessageSquare, type LucideIcon } from 'lucide-react';
import { ProvenanceChip, StatusBadge } from '../../components/ui';
import type { SignalChannel } from '../../types';
import { CHANNEL_LABEL, formatWindow } from '../../utils';
import { PosterImage } from './PosterImage';
import type { SignalView } from './model';
import styles from './SignalCard.module.css';

export const CHANNEL_ICON: Record<SignalChannel, LucideIcon> = { email: Mail, sms: MessageSquare, whatsapp: MessageCircle };

export function validityText(v: SignalView): string {
  const { from, to, recurrence, timeOfDayNote } = v.offer.validity;
  const w = formatWindow(from, to) ?? recurrence ?? 'Dates not stated';
  return timeOfDayNote ? `${w}, ${timeOfDayNote}` : w;
}
export function locationSummary(v: SignalView, max = 3): string {
  const m = v.coverage.observedMetros.map(x => x.id);
  if (!m.length) return 'Not stated';
  return m.length <= max ? m.join(', ') : `${m.slice(0, max).join(', ')} +${m.length - max}`;
}

export function SignalCard({ view, selected }: { view: SignalView; selected: boolean }) {
  const { search } = useLocation();
  const { offer, poster } = view;
  return (
    <article className={`${styles.card} ${selected ? styles.selected : ''}`}>
      <Link to={`/signals/${offer.id}${search}`} className={styles.main} aria-label={`Open signal ${offer.id}, ${offer.brandName}: ${offer.summary ?? ''}`}>
        <div className={styles.body}>
          <div className={styles.top}>
            <span className={styles.brand}>{offer.brandName}</span>
            <span className={styles.id}>{offer.id}</span>
          </div>
          <h3 className={styles.title}>{offer.summary ?? 'Untitled offer'}</h3>
          {view.description && <p className={styles.desc}>{view.description}</p>}
          <dl className={styles.facts}>
            <div><dt>Category</dt><dd>{view.category.label}</dd></div>
            <div><dt>Valid</dt><dd>{validityText(view)}</dd></div>
            <div><dt><MapPin size={12} aria-label="Locations" /></dt><dd title={view.coverage.observedMetros.map(m => m.id).join(', ')}>{locationSummary(view)}</dd></div>
          </dl>
          <div className={styles.badges}>
            <StatusBadge tone={view.status.tone} title={view.status.detail}>{view.status.label}</StatusBadge>
            <StatusBadge tone={view.evidenceStatus.tone} title={view.evidenceStatus.detail}>{view.evidenceStatus.label}</StatusBadge>
            {offer.triggerId && <StatusBadge tone={offer.triggerId === 'UNMATCHED' ? 'neutral' : 'info'}>{offer.triggerId === 'UNMATCHED' ? 'No supported trigger' : offer.triggerId}</StatusBadge>}
            <ProvenanceChip value={view.hasReal ? 'REAL' : 'SYNTHETIC'} />
          </div>
          <div className={styles.foot}>
            <span className={styles.channels}>
              {offer.channels.map(c => { const Icon = CHANNEL_ICON[c]; return <span key={c} className={styles.ch} title={CHANNEL_LABEL[c]}><Icon size={13} />{CHANNEL_LABEL[c]}</span>; })}
            </span>
            <span className={styles.count}>{view.evidence.length} evidence record{view.evidence.length === 1 ? '' : 's'}</span>
          </div>
        </div>
        {poster && <div className={styles.thumb}><PosterImage poster={poster} /><span className={styles.thumbLabel}>{poster.id}</span></div>}
      </Link>
    </article>
  );
}
