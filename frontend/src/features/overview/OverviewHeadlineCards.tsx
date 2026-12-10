import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks';
import { ApiError, api, demoMode, type CulturalCalendar, type LiveScan } from '../../services/nxt24';
import type { Offer } from '../../types';
import styles from './Overview.module.css';

function HeadlineCard({ title, count, children, split = false }: { title: string; count?: number; children?: ReactNode; split?: boolean }) {
  const headingId = useId();
  return (
    <section className={styles.headlineCard} aria-labelledby={headingId}>
      <header className={styles.headlineRibbon}>
        <h2 id={headingId}>{title}</h2>
        <span className={styles.headlineCount} aria-label={count === undefined ? 'Record count unavailable' : `${count} records`}>{count ?? '—'}</span>
      </header>
      <div className={split ? styles.headlineSplit : styles.headlineBody} tabIndex={children && !split ? 0 : undefined} role="group" aria-labelledby={headingId}>
        {children}
      </div>
    </section>
  );
}

export function OverviewHeadlineCards({ offers, offersUnavailable }: { offers?: Offer[]; offersUnavailable: boolean }) {
  const cultural = useAsync(() => demoMode
    ? Promise.resolve({ events: [] as CulturalCalendar['events'] })
    : api<CulturalCalendar>('/api/cultural-events'), []);
  const live = useAsync(() => demoMode ? Promise.resolve(null) :
    api<LiveScan>('/api/live-watch/latest').catch(error => {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }), []);
  const events = cultural.status === 'ready' ? cultural.data.events : undefined;
  const findings = live.status === 'ready' ? live.data?.findings ?? [] : undefined;
  const brandCount = offers && findings ? offers.length + findings.length : undefined;

  return (
    <div className={styles.headlineGrid}>
      <HeadlineCard title="Brand Signals" count={brandCount} split>
        <section className={styles.headlineSource} aria-label="Live Watch findings">
          <h3>{demoMode ? 'Live Watch' : <Link to="/live-watch">Live Watch</Link>} <span>{findings?.length ?? '—'}</span></h3>
          <div className={styles.headlineBody} tabIndex={0} role="group" aria-label="Live findings list">
            {findings?.length ? <ul>{findings.map(finding => <li key={finding.signal_id}>
              {finding.brand} · {finding.details?.product_title || finding.evidence_text}
            </li>)}</ul> : <p role="status">{live.status === 'error' ? 'Live findings unavailable.' :
              live.status === 'loading' ? 'Loading live findings…' :
              live.data ? 'No findings in the latest scan.' : 'No saved live scan.'}</p>}
          </div>
        </section>
        <section className={styles.headlineSource} aria-label="Workbook Replay signals">
          <h3>Workbook Replay <span>{offers?.length ?? '—'}</span></h3>
          <div className={styles.headlineBody} tabIndex={0} role="group" aria-label="Workbook signals list">
            {offers?.length ? <ul>{offers.map(offer => <li key={offer.id}>
              <Link to={`/signals/${encodeURIComponent(offer.id)}`}>{offer.summary || offer.brandName}</Link>
            </li>)}</ul> : <p role="status">{offers ? 'No signals in this replay.' :
              offersUnavailable ? 'Signals unavailable.' : 'Loading signals…'}</p>}
          </div>
        </section>
      </HeadlineCard>
      <HeadlineCard title="Trending" count={0} />
      <HeadlineCard title="Cultural Events" count={events?.length}>
        {events ? <ul>{events.map(event => <li key={event.id}>{event.name}</li>)}</ul> :
          <p role="status">{cultural.status === 'error' ? 'Cultural events unavailable.' : 'Loading cultural events…'}</p>}
      </HeadlineCard>
    </div>
  );
}
