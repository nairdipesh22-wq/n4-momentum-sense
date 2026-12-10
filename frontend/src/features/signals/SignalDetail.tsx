import { CheckCircle2, ExternalLink, Scale, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ProvenanceChip, StatusBadge } from '../../components/ui';
import { CHANNEL_LABEL, formatDate, formatDateTimeIst, posterUrl, relativeDays } from '../../utils';
import { markStep } from '../demo/journey';
import { EvidenceRecord } from './EvidenceRecord';
import { PosterImage } from './PosterImage';
import { validityText } from './SignalCard';
import type { SignalView } from './model';
import styles from './SignalDetail.module.css';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className={styles.section}><h3>{title}</h3>{children}</section>;
}
const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div className={styles.field}><dt>{k}</dt><dd>{children}</dd></div>;

export function SignalDetail({ view }: { view: SignalView }) {
  const { offer, poster, coverage } = view;
  const v = offer.validity;
  return (
    <div className={styles.detail}>
      <div className={styles.badges}>
        <StatusBadge tone={view.status.tone}>{view.status.label}</StatusBadge>
        <StatusBadge tone={view.evidenceStatus.tone}>{view.evidenceStatus.label}</StatusBadge>
        {offer.triggerId && <StatusBadge tone={offer.triggerId === 'UNMATCHED' ? 'neutral' : 'info'}>{offer.triggerId === 'UNMATCHED' ? 'No supported trigger' : offer.triggerId}</StatusBadge>}
            <ProvenanceChip value={view.hasReal ? 'REAL' : 'SYNTHETIC'} />
        <StatusBadge tone="neutral">{view.category.label} (heuristic)</StatusBadge>
      </div>

      <Link to={`/decision-studio/${offer.id}`} className={styles.analyse} onClick={() => markStep('analyse')}><Scale size={16} aria-hidden /> Analyse in Decision Studio</Link>

      <Section title="Extracted signal">
        <dl className={styles.fields}>
          <Row k="Competitor">{offer.brandName} ({offer.brandId})</Row>
          <Row k="Offer ID">{offer.id}</Row>
          <Row k="Offer">{offer.summary ?? 'n/a'}{offer.isTeaser && ' (teaser: final terms announced later)'}</Row>
          <Row k="Category">{view.category.label}, trigger family <code>{view.category.family}</code>. Derived by keyword rules; not in the source.</Row>
          <Row k="Channels">{offer.channels.map(c => CHANNEL_LABEL[c]).join(', ')}</Row>
          <Row k="Languages">{offer.languages.join(', ')}</Row>
          <Row k="First seen">{formatDateTimeIst(offer.firstSeenAt)}</Row>
          <Row k="Last seen">{formatDateTimeIst(offer.lastSeenAt)}</Row>
        </dl>
        <p className={styles.note}>Offer title, dates and category are curated readings of the message text. The original messages below are the authority.</p>
      </Section>

      <Section title="Offer validity">
        <dl className={styles.fields}>
          <Row k="Period">{validityText(view)}</Row>
          <Row k="Starts">{v.from ? `${formatDate(v.from)} (${relativeDays(v.from)})` : 'Not stated'}</Row>
          <Row k="Ends">{v.to ? `${formatDate(v.to)} (${relativeDays(v.to)})` : 'Not stated'}</Row>
          {v.recurrence && <Row k="Recurrence">{v.recurrence}</Row>}
          <Row k="Status">{view.status.label}. {view.status.detail}.</Row>
          <Row k="Basis">Read from message text. Year inferred from the dataset date.</Row>
        </dl>
      </Section>

      <Section title="Geographic coverage">
        <p className={styles.lead}>Seen on seed accounts in <strong>{coverage.observedMetros.length}</strong> metro{coverage.observedMetros.length === 1 ? '' : 's'}{coverage.regionNames.length > 0 && <> across {coverage.regionNames.join(', ')}</>}.</p>
        <div className={styles.chips}>{coverage.observedMetros.map(m => <span key={m.id} className={styles.metro}>{m.id} <small>{m.regionName}</small></span>)}</div>
        {coverage.availableNotObserved.length > 0 && <p className={styles.note}>Competitor has seed accounts in {coverage.availableNotObserved.join(', ')} too, where this offer was not received. This shows what the seed accounts saw. It does not prove the offer is limited to those metros.</p>}
      </Section>

      <Section title="Evidence verification">
        <p className={styles.lead}>{view.evidenceStatus.label}. {view.evidenceStatus.detail}.</p>
        <ul className={styles.checks}>
          {view.checks.map(c => (
            <li key={c.id} className={c.passed ? styles.pass : styles.fail}>
              {c.passed ? <CheckCircle2 size={16} aria-label="Passed" /> : <XCircle size={16} aria-label="Failed" />}
              <span><strong>{c.label}</strong><br /><small>{c.detail}</small></span>
            </li>
          ))}
        </ul>
        <dl className={styles.fields}>
          <Row k="Evidence tier">Not defined in the source data. Not assigned. A competitor's own-channel message is assumed Tier 1 (unconfirmed).</Row>
          <Row k="Verification">{view.hasReal ? 'Includes a message flagged REAL in the workbook.' : 'Synthetic sample. Cannot be verified against a real-world source.'}</Row>
        </dl>
      </Section>

      {poster && (
        <Section title="Related poster">
          <div className={styles.poster}>
            <a href={posterUrl(poster.fileName)} target="_blank" rel="noreferrer" className={`${styles.posterImg} ${poster.orientation === 'landscape' ? styles.land : ''}`} aria-label={`Open ${poster.id} full size`}>
              <PosterImage poster={poster} />
            </a>
            <dl className={styles.fields}>
              <Row k="Poster ID">{poster.id} <a href={posterUrl(poster.fileName)} target="_blank" rel="noreferrer" className={styles.ext}>Full size <ExternalLink size={12} /></a></Row>
              <Row k="Headline">{poster.headline}</Row>
              <Row k="Key terms">{poster.keyTerms}</Row>
              <Row k="Origin">Staged synthetic sample photo with a "SYNTHETIC SAMPLE" overlay.</Row>
              <Row k="Metadata">Transcribed by eye from the image{poster.finePrintLegible ? '' : '; fine print is not legible, use the message text for terms'}.</Row>
              <Row k="Linked messages">{poster.linkedSignalIds.join(', ')}</Row>
            </dl>
          </div>
        </Section>
      )}

      <Section title={`Original evidence (${view.evidence.length})`}>
        <p className={styles.note}>Every message that carries offer {offer.id}, unmodified. They are one signal, not {view.evidence.length} signals.</p>
        {view.evidence.map((s, i) => <EvidenceRecord key={s.id} signal={s} defaultOpen={i === 0} />)}
      </Section>

      <Section title="Source and provenance">
        <table className={styles.table}>
          <thead><tr><th>Record</th><th>Workbook</th><th>Sheet</th><th>Row</th><th>Provenance</th></tr></thead>
          <tbody>{view.evidence.map(s => <tr key={s.id}><td>{s.id}</td><td>{s.source.workbook}</td><td>{s.source.sheet}</td><td>{s.source.row}</td><td>{s.provenance}</td></tr>)}</tbody>
        </table>
        <p className={styles.note}>All data is synthetic except records flagged REAL. Competitor brand names are real; message content is staged. Received time is receipt on a seed account, not proven send time.</p>
      </Section>
    </div>
  );
}
