import { ProvenanceChip, StatusBadge } from '../../components/ui';
import type { Signal } from '../../types';
import { CHANNEL_LABEL, formatDateTimeIst } from '../../utils';
import { CHANNEL_ICON } from './SignalCard';
import styles from './SignalDetail.module.css';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className={styles.field}><dt>{label}</dt><dd>{children}</dd></div>;
}

/** One original message, shown exactly as stored. Never summarised or merged. */
export function EvidenceRecord({ signal: s, defaultOpen }: { signal: Signal; defaultOpen: boolean }) {
  const Icon = CHANNEL_ICON[s.channel];
  const c = s.content;
  return (
    <details className={styles.evidence} open={defaultOpen}>
      <summary>
        <span className={styles.evIcon}><Icon size={15} /></span>
        <strong>{s.id}</strong>
        <span className={styles.muted}>{CHANNEL_LABEL[s.channel]} · {formatDateTimeIst(s.receivedAt)}</span>
        <ProvenanceChip value={s.provenance} />
        {s.triggerMapping && <StatusBadge tone={s.triggerMapping.status === 'mapped' ? 'info' : 'neutral'}>{s.triggerMapping.id ?? s.triggerMapping.status.replaceAll('_',' ')}</StatusBadge>}
      </summary>
      <div className={styles.evBody}>
        <dl className={styles.fields}>
          <Field label="Source record">{s.source.sheet} sheet, row {s.source.row} ({s.source.id})</Field>
          <Field label="Language">{s.language ?? 'n/a'}</Field>
          {s.channel === 'email' && <><Field label="From">{s.sender.name} &lt;{s.sender.address}&gt;</Field><Field label="Subject">{c.subject}</Field>{c.preheader && <Field label="Preheader">{c.preheader}</Field>}</>}
          {s.channel === 'sms' && <><Field label="Sender header">{s.sender.header}</Field><Field label="DLT template ID">{s.sender.dltTemplateId}</Field><Field label="Characters">{c.characters ?? 'n/a'}</Field></>}
          {s.channel === 'whatsapp' && <><Field label="Business profile">{s.sender.businessProfile}</Field><Field label="Template category">{s.sender.templateCategory}</Field></>}
          <Field label="Received in">{s.receivedInSeedMetros.join(', ') || 'n/a'}</Field>
          {s.posterId && <Field label="Poster reference">{s.posterId}</Field>}
        </dl>
        <div className={styles.original}>
          <div className={styles.originalLabel}>Original {CHANNEL_LABEL[s.channel]} content</div>
          <pre lang={s.language === 'Hindi' ? 'hi' : 'en'}>{s.channel === 'email' ? c.bodyText : c.messageText}</pre>
          {s.channel === 'email' && c.callToAction && <p className={styles.cta}>Call to action: <strong>{c.callToAction}</strong></p>}
          {s.channel === 'whatsapp' && c.buttons && c.buttons.length > 0 && <p className={styles.cta}>Buttons: {c.buttons.map(b => <span key={b} className={styles.button}>{b}</span>)}</p>}
        </div>
      </div>
    </details>
  );
}
