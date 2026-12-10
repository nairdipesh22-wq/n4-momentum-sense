import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, PageHeader, StatusBadge } from '../components/ui';
import { useAsync } from '../hooks';
import { liveScanTime, useLiveScan } from '../hooks/useLiveScan';
import { api, currentReplay, defaultDay, replayInput, type Comparison, type CulturalCalendar, type Event, type Finding, type ManualSignal, type TrendingSnapshot } from '../services/nxt24';
import { ActionPreviews, EventDetails, errorText, field, ist, money, Options, ReviewPanel } from './ConnectedDecision';
import s from './Connected.module.css';

const signalCollator = new Intl.Collator('en-IN', {sensitivity: 'base', numeric: true});
const formatEventDate = new Intl.DateTimeFormat('en-IN', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'});
const newestFirst = (a?: string | null, b?: string | null) =>
  (Date.parse(b ?? '') || 0) - (Date.parse(a ?? '') || 0);
const replayTitle = (event: Event) => event.insight?.headline || event.evidence.find(row => row.title)?.title || event.brand;

function SignalHeading({title, detail, status}: {title: string; detail: string; status?: string}) {
  return <>
    <span className={s.findingTitle}>{title}</span>
    <span className={s.signalMeta}>
      <span>{detail}</span>
      {status && <span className={s.signalTag}>{status}</span>}
    </span>
  </>;
}

function SignalGroupHeading({title, count}: {title: string; count?: number}) {
  return <div className={s.signalGroupHeading}>
    <h2>{title}</h2>
    {count !== undefined && <span aria-label={`${count} signals`}>{count}</span>}
  </div>;
}

function DiscountedVariants({variants}: {variants: NonNullable<NonNullable<Finding['details']>['variants']>}) {
  return <details className={s.variantDisclosure}>
    <summary>View {variants.length} discounted {variants.length === 1 ? 'variant' : 'variants'}</summary>
    <ul className={s.variantList}>
      {variants.map((variant, index) => {
        const current = Number(variant.listed_price);
        const comparison = Number(variant.compare_at_price);
        const validPrices = Number.isFinite(current) && Number.isFinite(comparison) && current > 0 && comparison > current;
        return <li key={index} className={s.variantRow}>
          <strong>{variant.variant_title || 'Standard'}</strong>
          <dl className={s.variantPrices}>
            <div><dt>Current price</dt><dd>{validPrices ? money(current) : 'Unavailable'}</dd></div>
            <div><dt>Comparison price</dt><dd>{validPrices ? money(comparison) : 'Unavailable'}</dd></div>
            <div className={s.variantSaving}><dt>Savings</dt><dd>{validPrices ? money(comparison - current) : 'Unavailable'}</dd></div>
          </dl>
        </li>;
      })}
    </ul>
  </details>;
}

function MonitoringReview({id, source}: {id: string; source: 'live-watch' | 'manual-signals' | 'trending' | 'cultural-events'}) {
  const review = useAsync(() => api<{review_id: string}>(
    '/api/' + source + '/' + encodeURIComponent(id) + '/review', undefined, 'POST',
  ), [id, source]);
  if (review.status === 'loading') return <p role="status">Loading review…</p>;
  if (review.status === 'error') return <p role="alert">{review.error.message}</p>;
  return <ReviewPanel id={review.data.review_id} monitoringOnly decisionFooter />;
}

export function LiveWatchPage() {
  const [search] = useSearchParams();
  const targetId = search.get('signal');
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const {state: live, refresh: refreshLive} = useLiveScan();
  const scan = live.status === 'ready' ? live.data : null;
  const [brand,setBrand] = useState('');
  const [trigger,setTrigger] = useState('');
  const [least,setLeast] = useState(false);
  const [audience,setAudience] = useState(1000);
  const [selected,setSelected] = useState('');
  const [comparison,setComparison] = useState<Comparison>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  useEffect(() => {
    if (!targetId || !scan) return;
    const card = document.getElementById('finding-' + targetId);
    if (!card) return;
    card.focus({preventScroll: true});
    card.scrollIntoView({block: 'center'});
  }, [scan, targetId]);
  async function refresh() {
    setBusy(true); setError('');
    try {await refreshLive(); setSelected(''); setComparison(undefined); setBrand(''); setTrigger('');}
    catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  async function compare(id: string) {
    setBusy(true); setError(''); setSelected(id); setComparison(undefined);
    try {setComparison(await api<Comparison>('/api/live-watch/' + encodeURIComponent(id) + '/comparison?audience=' + audience));}
    catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  const all = scan?.findings ?? [];
  const byBrand = all.filter(finding => !brand || finding.brand === brand);
  const counts = new Map<string, {name: string; count: number}>();
  for (const finding of byBrand) {
    const mapping = finding.trigger_mapping;
    if (!mapping?.id) continue;
    const group = counts.get(mapping.id);
    counts.set(mapping.id, {name: mapping.name ?? group?.name ?? mapping.id, count: (group?.count ?? 0) + 1});
  }
  const ranking = [...counts].sort(([id,a],[other,b]) =>
    (least ? a.count-b.count : b.count-a.count) || id.localeCompare(other));
  const matchedCount = ranking.reduce((total, [, item]) => total + item.count, 0);
  const visible = byBrand.filter(finding => !trigger || finding.trigger_mapping?.id === trigger);
  function findingCard(finding: Finding) {
    const highlighted = finding.signal_id === targetId;
    return <div key={finding.signal_id} id={'finding-' + finding.signal_id} tabIndex={-1}
      className={highlighted ? s.highlightedFinding : undefined} aria-label={highlighted ? 'Selected live finding' : undefined}>
      <Card className={s.signalCard}>
        <details key={highlighted ? 'routed' : 'list'} open={highlighted}
          onToggle={e => {
            const open = e.currentTarget.open;
            setOpened(previous => previous[finding.signal_id] === open ? previous : {...previous, [finding.signal_id]: open});
          }}>
          <summary className={s.findingSummary}>
            <SignalHeading title={finding.details?.product_title || finding.evidence_text || finding.brand}
              detail={`${finding.brand} · ${finding.source}`} status={finding.trigger_mapping?.id ?? undefined} />
          </summary>
          {opened[finding.signal_id] && <div className={s.signalDetails}>
            <section className={s.signalEvidence}>
              <h3>Source evidence</h3>
              {highlighted && <StatusBadge tone="accent">Selected signal</StatusBadge>}
              {finding.details?.product_title && <p>{finding.evidence_text}</p>}
              {finding.trigger_mapping?.basis && <p>{finding.trigger_mapping.basis}</p>}
              {/^https?:\/\//i.test(finding.evidence_url) && <a href={finding.evidence_url} target="_blank" rel="noreferrer">View source</a>}
              {!!finding.details?.variants?.length && <DiscountedVariants variants={finding.details.variants} />}
            </section>
            {!(selected === finding.signal_id && comparison) && <ActionPreviews items={finding.action_preview} />}
            <div><button disabled={busy || !Number.isInteger(audience) || audience < 1 || audience > 1200000} onClick={() => void compare(finding.signal_id)}>Compare with Roast Republic</button></div>
            {selected === finding.signal_id && comparison && <Card title="Roast Republic comparison" subtitle="A00 · Watch">
              <Options items={comparison.action_items} />
              {comparison.requirements.map(item => <p key={item}>{item}</p>)}
              {comparison.guardrails.map(item => <p key={item.id}>{item.id} · {item.rule}</p>)}
            </Card>}
            <MonitoringReview id={finding.signal_id} source="live-watch" />
          </div>}
        </details>
      </Card>
    </div>;
  }
  return <div className={s.stack}>
    <PageHeader stage="Live public sources" title="Live Watch" description="Review current findings and conditional playbook options. Offer eligibility requires verification." actions={<button disabled={busy || live.status === 'loading'} onClick={() => void refresh()}>Scan public sources</button>} />
    {error && <p role="alert">{error}</p>}
    {live.status === 'error' && <p role="alert">{live.error.message}</p>}
    {(busy || live.status === 'loading') && <p role="status">Checking public sources…</p>}
    {targetId && scan && !all.some(finding => finding.signal_id === targetId) &&
      <p role="status">This signal is no longer in the latest scan.</p>}
    {scan && <>
      <Card className={s.liveRanking} title="Live trigger ranking" subtitle={scan.findings.length + ' findings · Last scanned ' + liveScanTime(scan.captured_at)}>
        <div className={s.rankingFilters}>
          <label>Competitor<select value={brand} onChange={e => {setBrand(e.target.value);setTrigger('');}}><option value="">All brands</option>{[...new Set(all.map(item => item.brand))].sort().map(name => <option key={name}>{name}</option>)}</select></label>
          <label>Planning audience<input type="number" min="1" max="1200000" value={audience || ''} onChange={e => {setAudience(Number(e.target.value));setComparison(undefined);}} /></label>
          <label>Rank order<select value={least ? 'least' : 'most'} onChange={e => setLeast(e.target.value === 'least')}><option value="most">Most matched first</option><option value="least">Least matched first</option></select></label>
          <label>Trigger<select value={trigger} onChange={e => setTrigger(e.target.value)}><option value="">All triggers</option>{ranking.map(([id,item]) => <option key={id} value={id}>{id} · {item.count}</option>)}</select></label>
        </div>
        <div className={s.rankingResults}>
          <p className={s.rankingTotals}><strong>{matchedCount}</strong> possible matches · <strong>{byBrand.length - matchedCount}</strong> unmatched</p>
          {ranking.length ? <ul className={s.rankingList}>
            {ranking.map(([id,item]) => <li key={id}>
              <button type="button" className={s.rankingRow} aria-pressed={trigger === id}
                onClick={() => setTrigger(trigger === id ? '' : id)}>
                <span className={s.rankingTrigger}>
                  <span className={s.rankingId}>{id}</span>
                  {item.name !== id && <span className={s.rankingName}>{item.name}</span>}
                </span>
                <span className={s.rankingTrack} aria-hidden="true">
                  <span style={{width: `${item.count / byBrand.length * 100}%`}} />
                </span>
                <span className={s.rankingCount}>{item.count} {item.count === 1 ? 'finding' : 'findings'}</span>
              </button>
            </li>)}
          </ul> : <p className={s.groupEmpty}>No possible trigger matches for the selected brand.</p>}
          {ranking.length > 0 && <small>Bars show share of findings for the selected brand. Select a row to filter the results.</small>}
        </div>
        <p className={s.rankingNote}>Refreshes after 10 minutes. Offer dates and eligibility require verification.</p>
      </Card>
      {([true, false] as const).map(matched => {
        const items = visible.filter(item => Boolean(item.trigger_mapping?.id) === matched);
        return <section key={String(matched)} className={s.signalGroup}>
          <SignalGroupHeading title={matched ? 'Relevant' : 'No supported trigger'} count={items.length} />
          {items.length ? items.map(findingCard) : <p className={s.groupEmpty}>No findings in this group.</p>}
        </section>;
      })}
      <Card title="Source scan results">{scan.sources.map((source,index) => <p key={index}>{source.brand} · {source.source} · {source.status} · {source.count ?? 0} findings</p>)}</Card>
    </>}
  </div>;
}

export function TrendingPage() {
  const [search, setSearch] = useSearchParams();
  const targetId = search.get('signal');
  const triggerId = search.get('trigger');
  const initial = useAsync(() => api<TrendingSnapshot>('/api/trending/latest'), []);
  const [refreshed, setRefreshed] = useState<TrendingSnapshot>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [audience, setAudience] = useState(1000);
  const [comparison, setComparison] = useState<{id: string; audience: number; data: Comparison}>();
  const snapshot = refreshed ?? (initial.status === 'ready' ? initial.data : undefined);

  useEffect(() => {
    if (!targetId || !snapshot) return;
    const card = document.getElementById(targetId);
    card?.focus({preventScroll: true});
    card?.scrollIntoView({block: 'start'});
  }, [snapshot, targetId]);

  async function refresh() {
    setBusy(true); setError('');
    try {
      setRefreshed(await api<TrendingSnapshot>('/api/trending', undefined, 'POST', AbortSignal.timeout(12000)));
      setComparison(undefined);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function compare(id: string) {
    setBusy(true); setError('');
    try {
      const data = await api<Comparison>(`/api/trending/${encodeURIComponent(id)}/comparison?audience=${audience}`);
      setComparison({id, audience, data});
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <div className={s.stack}>
    <PageHeader stage="Sense" title="Trending" description="Explore search trends and keyword news from India."
      actions={<button type="button" disabled={busy} onClick={() => void refresh()}>Refresh trends</button>} />
    {(error || (!snapshot && initial.status === 'error')) && <p role="alert">{error || (initial.status === 'error' && initial.error.message)}</p>}
    {(busy || (!snapshot && initial.status === 'loading')) && <p role="status">Loading Trending data…</p>}
    {snapshot && <>
      <Card className={s.signalFilters} title="Search coverage" subtitle={`${snapshot.items.length} findings · Fetched ${ist(snapshot.captured_at)} IST`}>
        <p>{snapshot.keywords.join(' · ')}</p>
        {!!snapshot.unavailable.length && <p>{snapshot.unavailable.join(', ')} temporarily unavailable.</p>}
        {snapshot.trigger_mapping_status === 'workbook_unavailable' && <p>Trigger workbook unavailable.</p>}
        <div className={s.form}><label>Planning audience<input type="number" value={audience || ''} min="1" max="1200000"
          onChange={e => setAudience(Number(e.target.value))} /></label></div>
      </Card>
      {targetId && !snapshot.items.some(item => item.signal_id === targetId) && <p role="status">This signal is no longer in the latest Trending scan.</p>}
      {triggerId && <p>Filtered to {triggerId} · <button type="button" onClick={() => setSearch({})}>Show all signals</button></p>}
      {([true, false] as const).map(matched => {
        const items = snapshot.items
          .filter(item => Boolean(item.trigger_mapping?.id) === matched && (!triggerId || item.trigger_mapping?.id === triggerId))
          .sort((a,b) => newestFirst(a.published_at,b.published_at) || signalCollator.compare(a.title,b.title));
        return <section key={String(matched)} className={s.signalGroup}>
          <SignalGroupHeading title={matched ? 'Relevant' : 'No supported trigger'} count={items.length} />
          {items.map(item => {
            const id = item.signal_id;
            const open = Boolean(id && id === targetId);
            return <div key={item.url} id={id} tabIndex={-1} className={open ? s.highlightedFinding : undefined}>
              <Card className={s.signalCard}><details open={open}>
                <summary className={s.findingSummary} onClick={id ? e => {
                  e.preventDefault();
                  setSearch(previous => {
                    const next = new URLSearchParams(previous);
                    if (open) next.delete('signal'); else next.set('signal', id);
                    return next;
                  });
                } : undefined}>
                  <SignalHeading title={item.title} detail={`${item.source} · ${item.keyword}`}
                    status={item.trigger_mapping?.id ?? undefined} />
                </summary>
                {(open || !id) && <div className={s.signalDetails}>
                  <section className={s.signalEvidence}>
                  <h3>Source evidence</h3>
                  <p>{item.trigger_mapping?.basis}</p>
                  {item.trigger_mapping?.evidence_required && <p>Evidence required · {item.trigger_mapping.evidence_required}</p>}
                  {item.trigger_mapping?.id && <p>{item.trigger_mapping.verification_note ?? 'Verify dates, markets and primary offer evidence.'}</p>}
                  {item.published_at && <p>Published {ist(item.published_at)} IST</p>}
                  {item.approx_traffic && <p>Approx. {item.approx_traffic} searches</p>}
                  <a href={item.url} target="_blank" rel="noreferrer">View source</a>
                  </section>
                  {!(comparison && comparison.id === id && comparison.audience === audience) && <ActionPreviews items={item.action_preview} />}
                  {id && matched && <div><button type="button" disabled={busy || !Number.isInteger(audience) || audience < 1 || audience > 1200000}
                    onClick={() => void compare(id)}>Compare with Roast Republic</button></div>}
                  {comparison && comparison.id === id && comparison.audience === audience &&
                    <Card title="Conditional action estimates"><Options items={comparison.data.action_items} />
                      {comparison.data.requirements.map(requirement => <p key={requirement}>{requirement}</p>)}
                    </Card>}
                  {id && <MonitoringReview key={id} id={id} source="trending" />}
                </div>}
              </details></Card>
            </div>;
          })}
        </section>;
      })}
    </>}
  </div>;
}

export function ManualSignalsPage() {
  const [search, setSearch] = useSearchParams();
  const offerId = search.get('offer');
  const replay = useAsync(currentReplay, []);
  const replayEvents = replay.status === 'ready' ? [...replay.data.events].sort((a,b) =>
    signalCollator.compare(a.brand,b.brand) || signalCollator.compare(replayTitle(a),replayTitle(b))) : [];
  const replayEvent = replayEvents.find(event => event.offer_id === offerId);
  useEffect(() => {
    if (replayEvent) document.getElementById('custom-offer-' + replayEvent.offer_id)?.scrollIntoView({block: 'start'});
  }, [replayEvent]);
  const [signals,setSignals] = useState<ManualSignal[]>([]);
  const [signal,setSignal] = useState<ManualSignal>();
  const [adding,setAdding] = useState(false);
  const [busy,setBusy] = useState(true);
  const [error,setError] = useState('');
  const list = () => api<{signals: ManualSignal[]}>('/api/manual-signals').then(result => setSignals(result.signals));
  useEffect(() => { void list().catch(error => setError(errorText(error))).finally(() => setBusy(false)); }, []);
  async function request(action: () => Promise<void>) {
    setBusy(true); setError('');
    try {await action();} catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    void request(async () => {
      setSignal(await api('/api/manual-signals', {...data, offer_start: data.offer_start || null, offer_end: data.offer_end || null}));
      setSearch({});
      setAdding(false); await list();
    });
  }
  function analyze(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!signal) return;
    const data = new FormData(e.currentTarget);
    void request(async () => {
      const analysis = await api<Event>('/api/manual-signals/' + encodeURIComponent(signal.signal_id) + '/analyze',
        replayInput(field(data,'day'),Number(field(data,'audience'))));
      setSignal({...signal,analysis}); await list();
    });
  }
  return <div className={s.stack}>
    <PageHeader stage="Sense" title="Manual Signals" description="Save a source-backed observation or label it as simulated before analysis." actions={<button onClick={() => setAdding(!adding)} disabled={busy}>{adding ? 'Close form' : '+ Add signal'}</button>} />
    {error && <p role="alert">{error}</p>}
    {adding && <Card className={s.signalFilters} title="Add a signal"><form className={s.form} onSubmit={save}>
      <label>Signal title<input name="title" required maxLength={160} /></label>
      <label>Signal type<select name="signal_type"><option value="competitor_offer">Competitor offer</option><option value="market_trend">Market trend</option><option value="scheduled_moment">Scheduled moment</option><option value="other">Other</option></select></label>
      <label>Brand<input name="brand" maxLength={120} /></label>
      <label>Description<textarea name="description" required maxLength={2000} /></label>
      <label>Source name<input name="source_name" required maxLength={160} /></label>
      <label>Source URL<input name="source_url" type="url" maxLength={1000} /></label>
      <label>Evidence excerpt<textarea name="evidence_excerpt" required maxLength={3000} /></label>
      <label>Data provenance<select name="provenance"><option value="simulated">Simulated</option><option value="source_backed">Source-backed</option></select></label>
      <label>Offer start<input name="offer_start" type="date" /></label><label>Offer end<input name="offer_end" type="date" /></label>
      <label>Markets (comma-separated)<input name="markets" maxLength={500} /></label><button disabled={busy}>Save signal</button>
    </form></Card>}
    <section className={s.signalGroup} aria-label="Custom Signals">
      <SignalGroupHeading title="Custom Signals" count={replay.status === 'ready' ? replayEvents.length : undefined} />
      {replay.status === 'loading' && <p role="status">Loading custom signals…</p>}
      {replay.status === 'error' && <p role="alert">{replay.error.message}</p>}
      {replay.status === 'ready' && !replayEvents.length && <p>No offers in the latest replay.</p>}
      {replayEvents.map(event => {
        const open = event === replayEvent;
        return <Card key={event.offer_id} className={open ? `${s.signalCard} ${s.highlightedFinding}` : s.signalCard}>
          <details id={'custom-offer-' + event.offer_id} open={open}>
            <summary className={s.findingSummary} onClick={e => {
              e.preventDefault();
              setSearch(open ? {} : {offer: event.offer_id});
            }}>
              <SignalHeading title={replayTitle(event)} detail={`${event.brand} · ${event.offer_id}`}
                status={event.decision.trigger_id === 'UNMATCHED' ? 'No supported trigger' : event.decision.trigger_id} />
            </summary>
            {open && <div className={s.signalDetails}>
              <EventDetails event={event} decisionFooter />
            </div>}
          </details>
        </Card>;
      })}
      {offerId && replay.status === 'ready' && !replayEvent && <p role="status">This offer is no longer in the latest replay.</p>}
    </section>
    <section className={s.signalGroup} aria-label="Saved manual signals">
      <SignalGroupHeading title="Saved manual signals" count={signals.length} />
      {!signals.length && <p>{busy ? 'Loading signals…' : 'No signals saved.'}</p>}
      {[...signals].sort((a,b) => newestFirst(a.captured_at,b.captured_at) || signalCollator.compare(a.title,b.title)).map(item => {
        const opened = signal?.signal_id === item.signal_id && !offerId ? signal : undefined;
        return <Card key={item.signal_id} className={opened ? `${s.signalCard} ${s.highlightedFinding}` : s.signalCard}>
          <details open={!!opened}>
            <summary className={s.findingSummary} onClick={e => {
              e.preventDefault();
              if (busy) return;
              if (opened) {setSignal(undefined); return;}
              void request(async () => {
                setSignal(await api('/api/manual-signals/' + encodeURIComponent(item.signal_id)));
                setSearch({});
              });
            }}>
              <SignalHeading title={item.title}
                detail={item.provenance === 'source_backed' ? 'Source-backed' : 'Simulated'} status={item.analyzed ? 'Analyzed' : 'Saved'} />
            </summary>
            {opened && <div className={s.signalDetails}>
              <section className={s.signalEvidence}><h3>Submitted evidence</h3><p>{opened.evidence_excerpt}</p>
              {/^https?:\/\//i.test(opened.source_url) && <a href={opened.source_url} target="_blank" rel="noreferrer">Open evidence source</a>}
              </section>
              <form className={s.form} onSubmit={analyze}>
                <label>Analysis date<input name="day" type="date" defaultValue={defaultDay} required /></label>
                <label>Planning audience<input name="audience" type="number" min="1" max="1200000" defaultValue={1000} required /></label>
                <button disabled={busy}>Analyze signal</button>
              </form>
              {opened.analysis ? <EventDetails event={opened.analysis} decisionFooter /> :
                <MonitoringReview key={item.signal_id} id={item.signal_id} source="manual-signals" />}
            </div>}
          </details>
        </Card>;
      })}
    </section>
  </div>;
}

export function CulturalPage() {
  const [search, setSearch] = useSearchParams();
  const eventId = search.get('event');
  const [query, setQuery] = useState('');
  const [triggerFilter, setTriggerFilter] = useState('');
  const [calendar,setCalendar] = useState<CulturalCalendar>();
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(true);
  async function fetchCalendar(query = '') {
    setError(''); setBusy(true);
    try {setCalendar(await api<CulturalCalendar>('/api/cultural-events' + query));}
    catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  useEffect(() => {void fetchCalendar(query);}, [query]);
  useEffect(() => {
    if (!calendar || !eventId) return;
    const card = document.getElementById('cultural-' + eventId);
    card?.focus({preventScroll: true});
    card?.scrollIntoView({block: 'start'});
  }, [calendar, eventId]);
  const counts = new Map<string, number>();
  for (const item of calendar?.events ?? []) {
    if (item.trigger) counts.set(item.trigger.id, (counts.get(item.trigger.id) ?? 0) + 1);
  }
  const groups = [
    {title: 'Relevant', items: calendar?.events.filter(item => item.trigger && item.status !== 'restricted' && (!triggerFilter || item.trigger.id === triggerFilter)) ?? []},
    {title: 'Restricted', items: calendar?.events.filter(item => item.status === 'restricted' && (!triggerFilter || item.trigger?.id === triggerFilter)) ?? []},
    {title: 'No supported trigger', items: calendar?.events.filter(item => !item.trigger && item.status !== 'restricted' && !triggerFilter) ?? []},
  ];
  return <div className={s.stack}>
    <PageHeader stage="Regional planning" title="Cultural Events" description="Review upcoming calendar moments, competitor evidence and conditional Roast Republic actions." actions={<button type="button" disabled={busy} onClick={() => void fetchCalendar(query)}>Refresh events</button>} />
    <Card className={s.signalFilters} title="Scenario filters"><form className={s.form} onSubmit={e => {
      e.preventDefault(); const data = new FormData(e.currentTarget);
      const next = '?' + new URLSearchParams([...data].map(([key,value]) => [key,String(value)]));
      setTriggerFilter('');
      setSearch({});
      if (next === query) void fetchCalendar(query); else setQuery(next);
    }}>
      <label>Scenario date<input name="as_of" type="date" defaultValue={defaultDay} required /></label>
      <label>Look ahead<select name="days" defaultValue="45"><option value="21">21 days</option><option value="45">45 days</option><option value="90">90 days</option></select></label>
      <label>Market<select name="market"><option value="">All markets</option>{[...(calendar?.markets ?? [])].sort(signalCollator.compare).map(market => <option key={market}>{market}</option>)}</select></label>
      <label>Planning audience<input name="audience" type="number" min="1" max="1200000" defaultValue={1000} required /></label><button disabled={busy}>Apply filters</button>
    </form></Card>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Loading calendar…</p>}
    {calendar && <><p>{calendar.events.length} events · {calendar.scan_at ? 'Saved competitor scan ' + ist(calendar.scan_at) + ' IST' : 'No saved competitor scan'}</p>
      <Card title="Cultural trigger ranking">
        <div className={s.form}>{[...counts].sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id,count]) =>
          <button type="button" key={id} aria-pressed={id === triggerFilter} onClick={() => {
            setTriggerFilter(id === triggerFilter ? '' : id);
            setSearch({});
          }}>{id} · {count} events</button>)}</div>
      </Card>
      {eventId && !calendar.events.some(item => item.id === eventId) && <p role="status">This event is outside the selected calendar filters.</p>}
      {groups.map(group => <section key={group.title} className={s.signalGroup}>
        <SignalGroupHeading title={group.title} count={group.items.length} />
        {[...group.items].sort((a,b) => a.start.localeCompare(b.start) || signalCollator.compare(a.name,b.name)).map(item => {
          const open = item.id === eventId;
          return <div key={item.id} id={'cultural-' + item.id} tabIndex={-1} className={open ? s.highlightedFinding : undefined}>
            <Card className={s.signalCard}><details open={open}>
              <summary className={s.findingSummary} onClick={e => {
                e.preventDefault();
                setSearch(open ? {} : {event: item.id});
              }}>
                <SignalHeading title={item.name} detail={item.start === item.end ?
                  formatEventDate.format(new Date(item.start)) :
                  formatEventDate.formatRange(new Date(item.start), new Date(item.end))}
                  status={[item.trigger?.id ?? 'No supported trigger', item.status === 'restricted' ? 'Restricted' : 'Watch'].join(' · ')} />
              </summary>
              {open && <div className={s.signalDetails}>
                <section className={s.signalEvidence}>
                  <h3>Event evidence and guardrails</h3>
                  <StatusBadge tone={item.status === 'restricted' ? 'risk' : 'info'}>{item.decision} · {item.status}</StatusBadge>
                  {item.trigger && <p>{item.trigger.id} · {item.trigger.name}</p>}
                  <p>{item.days_remaining > 0 ? `${item.days_remaining} days until the event date` : 'Event date reached'} · {item.markets.join(', ') || 'Markets unspecified'}</p>
                  {!!item.hours_until_event_date && <p>{item.hours_until_event_date} hours from the scenario time to the event date</p>}
                  <p>{item.provenance} · {item.overlap_status.replaceAll('_',' ')}</p>
                  {item.source?.url && /^https?:\/\//i.test(item.source.url) && <a href={item.source.url} target="_blank" rel="noreferrer">Open event reference</a>}
                  {item.source?.sheet && <p>{item.source.sheet} · row {item.source.row}</p>}
                  {item.related_findings?.map((finding,index) => <p key={index}>{finding.brand} · {finding.evidence_text}
                    {/^https?:\/\//i.test(finding.evidence_url) && <> · <a href={finding.evidence_url} target="_blank" rel="noreferrer">View competitor source</a></>}
                  </p>)}
                  {item.guardrails.map(check => <p key={check.id}>{check.id} · {check.reason}</p>)}
                  {item.checks.map(check => <p key={check}>{check}</p>)}
                </section>
                <ActionPreviews items={item.action_items} />
                {!!item.action_items.length && <details>
                  <summary>Compare with Roast Republic</summary>
                  <Options items={item.action_items} />
                </details>}
                <MonitoringReview key={item.id} id={item.id} source="cultural-events" />
              </div>}
            </details></Card>
          </div>;
        })}
      </section>)}
    </>}
  </div>;
}
