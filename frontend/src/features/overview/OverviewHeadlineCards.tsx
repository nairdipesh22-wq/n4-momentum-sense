import { ArrowUpRight, CalendarDays, Radar, TrendingUp, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { AsyncState } from '../../hooks';
import { liveScanTime } from '../../hooks/useLiveScan';
import { demoMode, type CulturalCalendar, type LiveScan, type ManualSignal, type TrendingSnapshot } from '../../services/nxt24';
import type { Offer } from '../../types';
import styles from './Overview.module.css';

function HeadlineCard({ title, count, children, split = false, to, icon: Icon }: { title: string; count?: number; children?: ReactNode; split?: boolean; to?: string; icon: LucideIcon }) {
  const headingId = useId();
  return (
    <section className={styles.headlineCard} aria-labelledby={headingId}>
      <header className={styles.headlineRibbon}>
        <h2 id={headingId}><Icon size={17} aria-hidden />
          {to ? <Link to={to}>{title} <ArrowUpRight size={13} aria-hidden /></Link> : title}
        </h2>
        <span className={styles.headlineCount} aria-label={count === undefined ? 'Record count unavailable' : `${count} records`}>{count ?? '—'}</span>
      </header>
      <div className={split ? styles.headlineSplit : styles.headlineBody} tabIndex={children && !split ? 0 : undefined} role="group" aria-labelledby={headingId}>
        {children}
      </div>
    </section>
  );
}

export function OverviewHeadlineCards({ offers, manual, records, offersUnavailable, live, cultural, trending }: {
  offers?: Offer[];
  manual?: ManualSignal[];
  /** Signal records (messages), the same count as the Signal records tile. */
  records?: number;
  offersUnavailable: boolean;
  live: AsyncState<LiveScan | null>;
  cultural: AsyncState<CulturalCalendar | null>;
  trending: AsyncState<TrendingSnapshot | null>;
}) {
  const trends = trending.status === 'ready' ? trending.data : null;
  const events = cultural.status === 'ready' ? cultural.data?.events ?? [] : undefined;
  const findings = live.status === 'ready' ? live.data?.findings ?? [] : undefined;
  // Brand Signals = Custom Signal records + Live Watch findings, the same figures the two cards show.
  const brandCount = records !== undefined && findings ? records + findings.length : undefined;

  return (
    <div className={styles.headlineGrid}>
      <HeadlineCard title="Brand Signals" icon={Radar} count={brandCount} split to={demoMode ? '/signals' : '/live-watch'}>
        <section className={styles.headlineSource} aria-label="Live Watch findings">
          <h3>{demoMode ? 'Live Watch' : <Link to="/live-watch">Live Watch</Link>} <span>{findings?.length ?? '—'}</span></h3>
          <div className={styles.headlineBody} tabIndex={0} role="group" aria-label="Live findings list">
            {live.status === 'ready' && live.data && <p className={styles.muted}>
              Last scanned <time dateTime={live.data.captured_at}>{liveScanTime(live.data.captured_at)}</time> · Offer terms unverified
            </p>}
            {findings?.length ? <ul>{findings.map(finding => <li key={finding.signal_id}>
              <Link to={`/live-watch?signal=${encodeURIComponent(finding.signal_id)}`}>
                {finding.brand} · {finding.details?.product_title || finding.evidence_text}
              </Link>
            </li>)}</ul> : <p role="status">{live.status === 'error' ? 'Fresh live findings unavailable. Select Sense to retry.' :
              live.status === 'loading' ? 'Loading live findings…' :
              live.data ? 'No findings in the latest scan.' : 'No saved live scan.'}</p>}
          </div>
        </section>
        <section className={styles.headlineSource} aria-label="Custom signals">
          <h3>{demoMode ? 'Custom Signal' : <Link to="/manual-signals">Custom Signal</Link>} <span>{records ?? '—'}</span></h3>
          <div className={styles.headlineBody} tabIndex={0} role="group" aria-label="Custom signals list">
            {offers?.length || manual?.length ? <ul>
              {manual?.map(item => <li key={item.signal_id}><Link to="/manual-signals">Manual · {item.title}</Link></li>)}
              {offers?.map(offer => <li key={offer.id}>
              <Link to={demoMode ? `/signals/${encodeURIComponent(offer.id)}` : `/manual-signals?offer=${encodeURIComponent(offer.id)}`}>{offer.summary || offer.brandName}</Link>
            </li>)}
            </ul> : <p role="status">{offers ? 'No signals in this replay.' :
              offersUnavailable ? 'Signals unavailable.' : 'Loading signals…'}</p>}
          </div>
        </section>
      </HeadlineCard>
      <HeadlineCard title="Trending" icon={TrendingUp} to={demoMode ? undefined : "/trending"} count={trends?.items.length ?? (demoMode ? 0 : undefined)}>
        {trends ? trends.items.length ? <ul>{trends.items.map(item => <li key={item.url}>
          <Link to={item.signal_id ? `/trending?signal=${encodeURIComponent(item.signal_id)}` : "/trending"}>{item.title}</Link>
        </li>)}</ul> : <p>No keyword matches in the latest feeds.</p> :
          !demoMode && <p role="status">{trending.status === 'error' ?
            'Keyword feeds are unavailable. Select Sense to retry.' : 'Loading search trends…'}</p>}
      </HeadlineCard>
      <HeadlineCard title="Cultural Events" icon={CalendarDays} to={demoMode ? undefined : "/cultural-events"} count={events?.length}>
        {events ? <ul>{events.map(event => <li key={event.id}><Link to={`/cultural-events?event=${encodeURIComponent(event.id)}`}>{event.name}</Link></li>)}</ul> :
          <p role="status">{cultural.status === 'error' ? 'Cultural events unavailable.' : 'Loading cultural events…'}</p>}
      </HeadlineCard>
    </div>
  );
}
