import { Link } from 'react-router-dom';
import { Mail, MessageCircle, MessageSquare, type LucideIcon } from 'lucide-react';
import { ProvenanceChip } from '../../components/ui';
import type { Signal, SignalChannel } from '../../types';
import { CHANNEL_LABEL, formatDateTimeIst } from '../../utils';
import { signalHeadline } from './selectors';
import styles from './Overview.module.css';

const ICON: Record<SignalChannel, LucideIcon> = { email: Mail, sms: MessageSquare, whatsapp: MessageCircle };

export function RecentSignals({ signals }: { signals: (Signal & { hoursBeforeSnapshot: number })[] }) {
  return (
    <>
      <ul className={styles.rows}>
        {signals.map(s => {
          const Icon = ICON[s.channel];
          return (
            <li key={s.id} className={styles.item}>
              <span className={styles.chan} title={CHANNEL_LABEL[s.channel]}><Icon size={16} /></span>
              <div className={styles.itemMain}>
                <span className={styles.itemTitle}>{signalHeadline(s)}</span>
                <span className={`${styles.muted} ${styles.small}`}>{s.brandName} · offer {s.offerId} · {s.id} · {formatDateTimeIst(s.receivedAt)}</span>
              </div>
              <div className={styles.right}>
                <ProvenanceChip value={s.provenance} />
                <span className={`${styles.muted} ${styles.small}`}>{s.hoursBeforeSnapshot} h before snapshot</span>
              </div>
            </li>
          );
        })}
      </ul>
      <p className={styles.footnote}><Link to="/signals" className={styles.link}>All offers and evidence</Link></p>
    </>
  );
}
