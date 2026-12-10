import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card, PageHeader, StatusBadge } from '../components/ui';
import { api, backendUrl, currentReplay, defaultDay, rerun, type ActionItem, type Event, type Replay, type Review } from '../services/nxt24';
import s from './Connected.module.css';
import studio from './DecisionStudioPage.module.css';

export const money = (amount: number) => new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',maximumFractionDigits:2}).format(amount);
export const ist = (value: string) => new Date(value).toLocaleString('en-IN', {timeZone:'Asia/Kolkata'});
export const field = (data: FormData, key: string) => String(data.get(key) ?? '');
export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

export function Options({items}: {items: ActionItem[]}) {
  return <div className={s.grid}>{items.map(item => <article key={item.role + item.action_id}>
    <StatusBadge tone="neutral">{item.role} · {item.status}</StatusBadge>
    <h3>{item.action_id} · {item.name}</h3><strong>{money(item.total_cost_inr)}</strong>
    {item.description && <p>{item.description}</p>}
    {Object.entries(item.cost ?? {}).map(([name, value]) => <div key={name}>{name} · {money(value)}</div>)}
    {item.checks?.map((check, index) => <p key={index}>{check.rule_id} · {check.reason}</p>)}
  </article>)}</div>;
}

export function ReviewPanel({id}: {id: string}) {
  const [review, setReview] = useState<Review>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = '/api/reviews/' + encodeURIComponent(id);
  useEffect(() => {
    let active = true;
    api<Review>(path).then(value => { if (active) setReview(value); }, error => { if (active) setError(errorText(error)); });
    return () => { active = false; };
  }, [path]);
  async function submit(e: FormEvent<HTMLFormElement>, mode: 'decision' | 'feedback') {
    e.preventDefault();
    const form = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    const number = (key: string) => field(form, key) === '' ? null : Number(field(form, key));
    const payload = mode === 'decision'
      ? {status: field(form,'status'), reviewer: field(form,'reviewer'), reason: field(form,'reason')}
      : {provenance: field(form,'provenance'), actual_spend: number('spend'), engagement_change_pct: number('engagement'),
        clicks: number('clicks'), conversions: number('conversions'), comments: field(form,'comments')};
    setBusy(true); setError('');
    try { setReview(await api<Review>(path + '/' + mode, payload)); } catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  return <Card title="Review and feedback"><div className={s.stack}>
    {error && <p role="alert">{error}</p>}
    {!review ? !error && <p role="status">Loading review…</p> : <>
      <div><StatusBadge tone="neutral">{review.status}</StatusBadge> {review.reviewer} {review.reason} · <Link to="/history">Decision history</Link></div>
      {review.status === 'pending' && <form className={s.form} onSubmit={e => void submit(e,'decision')}>
        <label>Reviewer<input name="reviewer" required maxLength={120} /></label>
        <label>Reason<input name="reason" maxLength={2000} /></label>
        <button name="status" value="approved" disabled={busy}>Approve</button>
        <button name="status" value="rejected" disabled={busy}>Reject</button>
        <button name="status" value="changes_requested" disabled={busy}>Request changes</button>
      </form>}
      <form className={s.form} onSubmit={e => void submit(e,'feedback')}>
        <label>Feedback provenance<select name="provenance"><option value="simulated">Simulated</option><option value="measured">Measured</option></select></label>
        <label>Actual spend (₹)<input name="spend" type="number" min="0" step="0.01" /></label>
        <label>Engagement change (%)<input name="engagement" type="number" min="-100" step="any" /></label>
        <label>Clicks<input name="clicks" type="number" min="0" /></label>
        <label>Conversions<input name="conversions" type="number" min="0" /></label>
        <label>Comment or measurement source<textarea name="comments" maxLength={2000} /></label>
        <button disabled={busy}>Record feedback</button>
      </form>
      <div role="status">{review.feedback.length} saved feedback entries</div>
    </>}
  </div></Card>;
}

export function EventDetails({event}: {event: Event}) {
  const { decision } = event;
  return <div className={s.stack}>
    <Card title={event.brand + ' · ' + event.offer_id}>
      <StatusBadge tone="neutral">{decision.trigger_id} · {decision.action_id} · {decision.status}</StatusBadge>
      <p>{decision.justification}</p><p>Selected cost {money(decision.total_cost_inr)} · {decision.approval_status}</p>
      {event.trigger_basis && <p>{event.trigger_basis}</p>}
      {decision.next_review_at && <p>Next review {ist(decision.next_review_at)} IST</p>}
      {event.insight?.summary && <p>{event.insight.summary}</p>}
      {decision.checks.map((check, index) => <p key={index}>{check.rule_id} · {check.reason}</p>)}
    </Card>
    <Card title="Roast Republic action options"><Options items={event.action_items} /></Card>
    <Card title="Source evidence" subtitle={[event.window.join(' to '),event.metros.join(', ')].filter(Boolean).join(' · ')}>
      {event.evidence.map(row => <article key={row.id}>
        <h3>{row.id} · {row.channel}</h3><p>{row.text}</p>
        <p>{row.provenance} · {ist(row.received_at)} IST {row.sheet && ' · ' + row.sheet + ', row ' + row.row} {row.trigger_mapping?.trigger_id && ' · ' + row.trigger_mapping.trigger_id}</p>
      </article>)}
      {event.poster_ids.map(id => <a key={id} href={backendUrl('/api/posters/' + encodeURIComponent(id))} target="_blank" rel="noreferrer"><img className={s.poster} src={backendUrl('/api/posters/' + encodeURIComponent(id))} alt={id} loading="lazy" /></a>)}
    </Card>
    {event.review_id && <ReviewPanel key={event.review_id} id={event.review_id} />}
  </div>;
}

export function ConnectedDecision() {
  const {offerId} = useParams();
  const [run,setRun] = useState<Replay>();
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [insight,setInsight] = useState<{summary:string;mode:string}>();
  const [channel,setChannel] = useState('');
  const [least,setLeast] = useState(false);
  const [trigger,setTrigger] = useState('');
  const [model,setModel] = useState<boolean>();
  useEffect(() => {
    currentReplay().then(setRun, error => setError(errorText(error)));
    api<{model_available:boolean}>('/api/insights/config').then(result => setModel(result.model_available), () => {});
  }, []);
  const event = run?.events.find(item => item.offer_id === offerId) ?? (!offerId ? run?.events[0] : undefined);
  const buckets = new Map<string, {signals: Set<string>; offers: Set<string>}>();
  let excluded = 0;
  for (const offer of run?.events ?? []) {
    for (const evidence of offer.evidence) {
      if (channel && evidence.channel !== channel) continue;
      const mapping = evidence.trigger_mapping;
      if (mapping?.status !== 'mapped' || !mapping.trigger_id) { excluded++; continue; }
      const bucket = buckets.get(mapping.trigger_id) ?? {signals: new Set<string>(), offers: new Set<string>()};
      bucket.signals.add(evidence.id);
      bucket.offers.add(offer.offer_id);
      buckets.set(mapping.trigger_id,bucket);
    }
  }
  const ranking = [...buckets].sort(([id,a],[other,b]) => (least ? a.signals.size-b.signals.size : b.signals.size-a.signals.size) || id.localeCompare(other));
  const visibleOffers = run?.events.filter(offer => !trigger || buckets.get(trigger)?.offers.has(offer.offer_id)) ?? [];
  async function replay(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = new FormData(e.currentTarget);
    setError(''); setBusy(true);
    try {setRun(await rerun(field(form,'day'), Number(field(form,'audience')))); setInsight(undefined); setTrigger('');}
    catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  async function summarize(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const channel = field(new FormData(e.currentTarget),'channel');
    setError(''); setBusy(true);
    try {setInsight(await api('/api/runs/' + encodeURIComponent(run!.run_id) + '/trigger-insight?channel=' + encodeURIComponent(channel), undefined, 'POST'));}
    catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  return <div className={s.stack}><PageHeader stage="Decide" title="Decision Studio" description="Review the replay evidence, costed actions and guardrails for Roast Republic." />
    {error && <p role="alert">{error}</p>}
    {!run ? !error && <p role="status">Loading replay…</p> : <>
      <Card title="Workbook replay" subtitle={'Run ' + run.run_id + ' · ' + ist(run.as_of) + ' IST'}>
        <form key={run.run_id} className={s.form} onSubmit={replay}>
          <label>Scenario date<input name="day" type="date" required defaultValue={run.as_of.slice(0,10) || defaultDay} /></label>
          <label>Planning audience<input name="audience" type="number" min="1" max="1200000" defaultValue={run.events.flatMap(item => item.action_items).find(item => item.estimated_audience !== undefined)?.estimated_audience ?? 1000} required /></label>
          <button disabled={busy}>Run replay</button>
        </form>
      </Card>
      <Card title="Workbook trigger ranking" subtitle={model === undefined ? undefined : model ? 'Model available' : 'Rules-based summary'}>
        <form className={s.form} onSubmit={summarize}><label>Channel<select name="channel" value={channel} onChange={e => {setChannel(e.target.value);setTrigger('');setInsight(undefined);}}><option value="">All channels</option><option>Emails</option><option>SMS</option><option>WhatsApp</option></select></label><label>Rank order<select value={least ? 'least' : 'most'} onChange={e => setLeast(e.target.value === 'least')}><option value="most">Most matched first</option><option value="least">Least matched first</option></select></label><button disabled={busy}>Summarize triggers</button></form>
        <div className={s.form}>{ranking.map(([id,bucket]) => <button key={id} aria-pressed={trigger === id} onClick={() => setTrigger(trigger === id ? '' : id)} title={run.trigger_labels?.[id]}>{id} · {bucket.signals.size} signals · {bucket.offers.size} offers</button>)}</div>
        <p>{excluded} unmapped or flagged observations excluded from ranking.</p>
        {insight && <p role="status">{insight.summary} · {insight.mode}</p>}
      </Card>
      <div className={studio.layout}><Card title="Offer queue">{visibleOffers.map(item => <p key={item.offer_id}>
        <Link aria-current={event?.offer_id === item.offer_id ? 'page' : undefined} to={'/decision-studio/' + encodeURIComponent(item.offer_id)}>{item.brand} · {item.offer_id}</Link> · {item.decision.trigger_id}
      </p>)}</Card><div>{event ? <EventDetails event={event} /> : <Card title="Offer unavailable"><Link to="/decision-studio">Open current replay</Link></Card>}</div></div>
      {!!run.stages?.length && <Card title="Run trace"><ol>{run.stages.map((stage,index) => <li key={index}>{stage.stage.replaceAll('_',' ')} · {ist(stage.timestamp)} IST</li>)}</ol></Card>}
    </>}
  </div>;
}
