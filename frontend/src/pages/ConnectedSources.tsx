import { useEffect, useState, type FormEvent } from 'react';
import { Card, PageHeader, StatusBadge } from '../components/ui';
import { ApiError, api, defaultDay, replayInput, type Comparison, type CulturalCalendar, type Event, type Finding, type LiveScan, type ManualSignal } from '../services/nxt24';
import { EventDetails, errorText, field, ist, Options } from './ConnectedDecision';
import s from './Connected.module.css';

export function LiveWatchPage() {
  const [scan,setScan] = useState<LiveScan>();
  const [brand,setBrand] = useState('');
  const [trigger,setTrigger] = useState('');
  const [least,setLeast] = useState(false);
  const [audience,setAudience] = useState(1000);
  const [selected,setSelected] = useState('');
  const [comparison,setComparison] = useState<Comparison>();
  const [busy,setBusy] = useState(true);
  const [error,setError] = useState('');
  useEffect(() => {
    api<LiveScan>('/api/live-watch/latest').then(setScan, error => {
      if (!(error instanceof ApiError && error.status === 404)) setError(errorText(error));
    }).finally(() => setBusy(false));
  }, []);
  async function refresh() {
    setBusy(true); setError('');
    try {setScan(await api<LiveScan>('/api/live-watch', undefined, 'POST')); setSelected(''); setComparison(undefined); setBrand(''); setTrigger('');}
    catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  async function compare(id: string) {
    setBusy(true); setError(''); setSelected(id); setComparison(undefined);
    try {setComparison(await api<Comparison>('/api/live-watch/' + encodeURIComponent(id) + '/comparison?audience=' + audience));}
    catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  const all = scan?.findings ?? [];
  const byBrand = all.filter(finding => !brand || finding.brand === brand);
  const counts = new Map<string,number>();
  for (const finding of byBrand) {
    const id = finding.trigger_mapping?.id;
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const ranking = [...counts].sort(([id,a],[other,b]) => (least ? a-b : b-a) || id.localeCompare(other));
  const visible = byBrand.filter(finding => !trigger || finding.trigger_mapping?.id === trigger);
  function findingCard(finding: Finding) {
    return <Card key={finding.signal_id} title={finding.details?.product_title || finding.brand} subtitle={finding.brand + ' · ' + finding.source + ' · ' + finding.source_type}>
      <StatusBadge tone={finding.trigger_mapping?.id ? 'info' : 'neutral'}>{finding.trigger_mapping?.id ? finding.trigger_mapping.id + ' · Possible match' : 'No supported trigger'}</StatusBadge>
      <p>{finding.evidence_text}</p>
      <p>{finding.trigger_mapping?.basis}</p>
      {!!finding.details?.variants?.length && <details><summary>View {finding.details.variants.length} discounted variants</summary><ul>
        {finding.details.variants.map((variant,index) => <li key={index}>{variant.variant_title || 'Standard'} · ₹{variant.listed_price} · comparison price ₹{variant.compare_at_price}</li>)}
      </ul></details>}
      {finding.action_preview?.map(item => <p key={item.role}>{item.role} · {item.action_id} · {item.name}</p>)}
      {/^https?:\/\//i.test(finding.evidence_url) && <a href={finding.evidence_url} target="_blank" rel="noreferrer">View source</a>}
      <p><button disabled={busy || !Number.isInteger(audience) || audience < 1 || audience > 1200000} onClick={() => void compare(finding.signal_id)}>Compare with Roast Republic</button></p>
      {selected === finding.signal_id && comparison && <>
        <h3>A00 · Watch</h3><Options items={comparison.action_items} />
        {comparison.requirements.map(item => <p key={item}>{item}</p>)}
        {comparison.guardrails.map(item => <p key={item.id}>{item.id} · {item.rule}</p>)}
      </>}
    </Card>;
  }
  return <div className={s.stack}>
    <PageHeader stage="Live public sources" title="Live Watch" description="Review current findings and conditional playbook options. Offer eligibility requires verification." actions={<button disabled={busy} onClick={() => void refresh()}>Scan public sources</button>} />
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Loading Live Watch…</p>}
    {!scan ? !busy && !error && <Card title="No saved scan"><p>Scan public sources to load findings.</p></Card> : <>
      <Card title="Live trigger ranking" subtitle={scan.findings.length + ' findings · ' + ist(scan.captured_at) + ' IST'}>
        <div className={s.form}>
          <label>Competitor<select value={brand} onChange={e => {setBrand(e.target.value);setTrigger('');}}><option value="">All brands</option>{[...new Set(all.map(item => item.brand))].sort().map(name => <option key={name}>{name}</option>)}</select></label>
          <label>Planning audience<input type="number" min="1" max="1200000" value={audience || ''} onChange={e => {setAudience(Number(e.target.value));setComparison(undefined);}} /></label>
          <label>Rank order<select value={least ? 'least' : 'most'} onChange={e => setLeast(e.target.value === 'least')}><option value="most">Most matched first</option><option value="least">Least matched first</option></select></label>
          <label>Trigger<select value={trigger} onChange={e => setTrigger(e.target.value)}><option value="">All triggers</option>{ranking.map(([id,count]) => <option key={id} value={id}>{id} · {count}</option>)}</select></label>
        </div>
        {ranking.map(([id,count]) => <p key={id}>{id} <meter min={0} max={Math.max(...counts.values())} value={count} /> {count} findings</p>)}
      </Card>
      <div className={s.grid}>
        <section className={s.stack}><h2>Relevant</h2>{visible.filter(item => item.trigger_mapping?.id).map(findingCard)}{!visible.some(item => item.trigger_mapping?.id) && <p>No possible matches in this view.</p>}</section>
        <section className={s.stack}><h2>No supported trigger</h2>{visible.filter(item => !item.trigger_mapping?.id).map(findingCard)}{!visible.some(item => !item.trigger_mapping?.id) && <p>No unmatched findings in this view.</p>}</section>
      </div>
      <Card title="Source scan results">{scan.sources.map((source,index) => <p key={index}>{source.brand} · {source.source} · {source.status} · {source.count ?? 0} findings</p>)}</Card>
    </>}
  </div>;
}

export function ManualSignalsPage() {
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
    {adding && <Card title="Add a signal"><form className={s.form} onSubmit={save}>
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
    <Card title="Saved signals">
      {!signals.length && <p>{busy ? 'Loading signals…' : 'No signals saved.'}</p>}
      <div className={s.form}>{signals.map(item => <button key={item.signal_id} disabled={busy} onClick={() => void request(async () => setSignal(await api('/api/manual-signals/' + encodeURIComponent(item.signal_id))))}>{item.title} · {item.analyzed ? 'Analyzed' : 'Saved'}</button>)}</div>
    </Card>
    {signal && <><Card title={signal.title} subtitle={signal.provenance.replace('_',' ')}>
      <p>{signal.evidence_excerpt}</p>
      {/^https?:\/\//i.test(signal.source_url) && <a href={signal.source_url} target="_blank" rel="noreferrer">Open evidence source</a>}
      <form className={s.form} onSubmit={analyze}>
        <label>Analysis date<input name="day" type="date" defaultValue={defaultDay} required /></label>
        <label>Planning audience<input name="audience" type="number" min="1" max="1200000" defaultValue={1000} required /></label><button disabled={busy}>Analyze signal</button>
      </form>
    </Card>{signal.analysis && <EventDetails event={signal.analysis} />}</>}
  </div>;
}

export function CulturalPage() {
  const [calendar,setCalendar] = useState<CulturalCalendar>();
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(true);
  async function fetchCalendar(query = '') {
    setError(''); setBusy(true);
    try {setCalendar(await api<CulturalCalendar>('/api/cultural-events' + query));}
    catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  useEffect(() => {void fetchCalendar();}, []);
  return <div className={s.stack}>
    <PageHeader stage="Regional planning" title="Cultural Events" description="Review upcoming calendar moments, competitor evidence and conditional Roast Republic actions." />
    <Card title="Scenario filters"><form className={s.form} onSubmit={e => {
      e.preventDefault(); const data = new FormData(e.currentTarget);
      void fetchCalendar('?' + new URLSearchParams([...data].map(([key,value]) => [key,String(value)])));
    }}>
      <label>Scenario date<input name="as_of" type="date" defaultValue={defaultDay} required /></label>
      <label>Look ahead<select name="days" defaultValue="45"><option>21</option><option>45</option><option>90</option></select></label>
      <label>Market<select name="market"><option value="">All markets</option>{calendar?.markets.map(market => <option key={market}>{market}</option>)}</select></label>
      <label>Planning audience<input name="audience" type="number" min="1" max="1200000" defaultValue={1000} required /></label><button disabled={busy}>Apply filters</button>
    </form></Card>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Loading calendar…</p>}
    {calendar && <><p>{calendar.events.length} events · {calendar.scan_at ? 'Saved competitor scan ' + ist(calendar.scan_at) + ' IST' : 'No saved competitor scan'}</p>
      <div className={s.grid}>{calendar.events.map(item => <Card key={item.id} title={item.name} subtitle={item.start + (item.end !== item.start ? ' to ' + item.end : '')}>
        <StatusBadge tone={item.status === 'restricted' ? 'risk' : 'info'}>{item.decision} · {item.status} {item.trigger?.id && ' · ' + item.trigger.id}</StatusBadge>
        <p>{item.days_remaining ? item.days_remaining + ' days until the event date' : 'Event date reached'} · {item.markets.join(', ') || 'Markets unspecified'}</p>
        <p>{item.provenance} · {item.overlap_status.replaceAll('_',' ')}</p>
        {!!item.hours_until_event_date && <p>{item.hours_until_event_date} hours from the scenario time to the event date</p>}
        {item.source?.url && /^https?:\/\//i.test(item.source.url) && <a href={item.source.url} target="_blank" rel="noreferrer">Open event reference</a>}
        {item.source?.sheet && <p>{item.source.sheet} · row {item.source.row}</p>}
        {item.related_findings?.map((finding,index) => <p key={index}>{finding.brand} · {finding.evidence_text}</p>)}
        {item.guardrails.map(check => <p key={check.id}>{check.id} · {check.reason}</p>)}
        {item.checks.map(check => <p key={check}>{check}</p>)}
        <Options items={item.action_items} />
      </Card>)}</div></>}
  </div>;
}
