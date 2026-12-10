import { ArrowUpRight, Check, ClipboardCheck, FlaskConical, Info, ImageOff, X } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card, PageHeader, StatusBadge } from '../components/ui';
import { api, backendUrl, currentReplay, defaultDay, rerun, type ActionItem, type Event, type Finding, type Replay, type Review } from '../services/nxt24';
import s from './Connected.module.css';
import studio from './DecisionStudioPage.module.css';

export const money = (amount: number) => new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2}).format(amount);
export const ist = (value: string) => new Date(value).toLocaleString('en-IN', {timeZone:'Asia/Kolkata'});
export const field = (data: FormData, key: string) => String(data.get(key) ?? '');
export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

type ActionPreview = NonNullable<Finding['action_preview']>[number];

export function ActionEstimate({item}: {item: ActionPreview}) {
  const {cost} = item;
  if (!cost) return <span>Estimate unavailable</span>;
  const base = (cost.fixed ?? 0) + (cost.sends ?? 0) + (cost.rewards ?? 0);
  return <span className={s.inlineEstimate}>
    Cost estimate - (<strong>{money(base)}</strong>)
    {!!cost.media && <> · {money(cost.media)} media budget · {money(base + cost.media)} including media</>}
  </span>;
}

export function ActionPreviews({items}: {items?: ActionPreview[]}) {
  if (!items?.length) return null;
  const audience = items[0].estimated_audience;
  return <section className={s.actionPreview}>
    <h3>Action options</h3>
    {audience !== undefined && <small>Planning audience {audience.toLocaleString('en-IN')}</small>}
    <ul>{items.map(item => <li key={item.role}>
      <span><small>{item.role}</small><strong>{item.action_id} · {item.name}</strong></span>
      <ActionEstimate item={item} />
    </li>)}</ul>
  </section>;
}

const costLabels: Record<string, string> = {fixed: 'Fixed cost', sends: 'Messaging', rewards: 'Rewards', media: 'Media'};

export function Options({items}: {items: ActionItem[]}) {
  return <div className={s.grid}>{items.map(item => <article className={s.optionCard} key={item.role + item.action_id}>
    <StatusBadge tone={item.status === 'allowed' ? 'ok' : item.status === 'blocked' ? 'risk' : 'neutral'}>
      {item.role} · {item.status.replaceAll('_', ' ')}
    </StatusBadge>
    <h3>{item.action_id} · {item.name} · <ActionEstimate item={item} /></h3>
    {item.estimated_audience !== undefined && <small>Planning audience {item.estimated_audience.toLocaleString('en-IN')}</small>}
    {item.description && <p>{item.description}</p>}
    <dl className={s.costBreakdown}>{Object.entries(item.cost ?? {}).filter(([name, value]) => name !== 'media' || value > 0).map(([name, value]) =>
      <div key={name}><dt>{costLabels[name] ?? name}</dt><dd>{money(value)}</dd></div>)}</dl>
    {item.checks?.map((check, index) => <p key={index}>{check.rule_id} · {check.reason}</p>)}
  </article>)}</div>;
}

function FeedbackProvenance({monitoringOnly}: {monitoringOnly: boolean}) {
  const [value, setValue] = useState('simulated');
  const options = monitoringOnly ? ['Simulated'] : ['Simulated', 'Measured'];

  return <details className={s.feedbackProvenance}>
    <summary>Feedback provenance <strong>{value === 'measured' ? 'Measured' : 'Simulated'}</strong></summary>
    <fieldset aria-label="Feedback provenance options">
      {options.map(label => <label key={label}>
        <input type="radio" name="provenance" value={label.toLowerCase()} checked={value === label.toLowerCase()}
          onChange={e => setValue(e.currentTarget.value)} />
        {label}
      </label>)}
    </fieldset>
  </details>;
}

export function ReviewPanel({id, monitoringOnly = false, decisionFooter = false}: {
  id: string;
  monitoringOnly?: boolean;
  decisionFooter?: boolean;
}) {
  const decisionFormId = useId();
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
      ? {status: field(form,'status'), reviewer: decisionFooter ? 'Roast Republic workspace' : field(form,'reviewer'),
        reason: field(form, decisionFooter ? 'comments' : 'reason')}
      : {provenance: field(form,'provenance'), actual_spend: number('spend'), engagement_change_pct: number('engagement'),
        clicks: number('clicks'), conversions: number('conversions'), comments: field(form,'comments')};
    setBusy(true); setError('');
    try { setReview(await api<Review>(path + '/' + mode, payload)); } catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  return <Card title={<span className={s.reviewTitle}><span className={s.reviewIcon}><ClipboardCheck size={19} aria-hidden /></span>Review and feedback</span>}
    className={s.reviewPanel}
    action={<Link className={s.reviewHistoryLink} to="/history">Decision History <ArrowUpRight size={14} aria-hidden /></Link>}>
    <div className={s.reviewContent}>
      {error && <p className={s.reviewError} role="alert">{error}</p>}
      {!review ? !error && <p role="status">Loading review…</p> : <>
        <div className={s.reviewStatus} data-status={review.status} aria-live="polite">
          <StatusBadge tone={review.status === 'approved' ? 'ok' : review.status === 'rejected' ? 'risk' : 'warn'}>
            {review.status === 'pending' ? 'Awaiting decision' : review.status.replaceAll('_', ' ')}
          </StatusBadge>
          {review.reviewer && <span className={s.reviewByline}>{review.reviewer}</span>}
          {monitoringOnly && <span className={s.reviewNotice}><Info size={15} aria-hidden /> Approval confirms monitoring only.</span>}
          {review.reason && <p>{review.reason}</p>}
        </div>
        {!decisionFooter && review.status === 'pending' && <form className={s.reviewForm} onSubmit={e => void submit(e,'decision')}>
          <h3>Review decision</h3>
          <div className={s.reviewFields}>
            <label>Reviewer<input name="reviewer" required maxLength={120} /></label>
            <label>Reason<input name="reason" maxLength={2000} /></label>
          </div>
          <div className={s.reviewFormActions}>
            <button name="status" value="approved" disabled={busy}>{monitoringOnly ? 'Approve monitoring' : 'Approve'}</button>
            <button name="status" value="rejected" disabled={busy}>Reject</button>
            <button name="status" value="changes_requested" disabled={busy}>Request changes</button>
          </div>
        </form>}
        {(!decisionFooter || review.status === 'pending') && <form id={decisionFormId} className={s.reviewForm}
          onSubmit={e => void submit(e, decisionFooter ? 'decision' : 'feedback')}>
          {!decisionFooter && <>
            <h3>Feedback</h3>
            <div className={s.reviewFields}>
              <label>Actual spend (₹)<input name="spend" type="number" min="0" step="0.01" /></label>
              <label>Engagement change (%)<input name="engagement" type="number" min="-100" step="any" /></label>
              <label>Clicks<input name="clicks" type="number" min="0" /></label>
              <label>Conversions<input name="conversions" type="number" min="0" /></label>
            </div>
          </>}
          <label>Comment or measurement source
            <textarea name="comments" maxLength={2000} required={decisionFooter}
              aria-describedby={decisionFooter ? decisionFormId + '-hint' : undefined} />
          </label>
          {!decisionFooter && <FeedbackProvenance monitoringOnly={monitoringOnly} />}
          {decisionFooter && <small id={decisionFormId + '-hint'}>A comment is required when rejecting.</small>}
          {!decisionFooter && <div className={s.reviewFormActions}>
            <span role="status">{review.feedback.length} saved feedback entries</span>
            <button type="submit" disabled={busy}>Record feedback</button>
          </div>}
        </form>}
        {decisionFooter && <div className={s.dispositionActions}>
          <div className={s.reviewFooterButtons}>
            <button type="submit" form={decisionFormId} className={s.rejectFinding} name="status" value="rejected" disabled={busy || review.status !== 'pending'}>
              <X size={18} aria-hidden /> Reject
            </button>
            <button type="submit" form={decisionFormId} className={s.acceptFinding} name="status" value="approved" formNoValidate disabled={busy || review.status !== 'pending'}>
              <Check size={18} aria-hidden /> Accept
            </button>
          </div>
          {review.status !== 'pending' && <span>Decision already recorded.</span>}
        </div>}
      </>}
    </div>
  </Card>;
}

function EvidencePoster({id}: {id: string}) {
  const [failed, setFailed] = useState(false);
  const url = backendUrl('/api/posters/' + encodeURIComponent(id));
  return <figure className={s.posterCard}>
    {failed ? <div className={s.posterFrame}><ImageOff size={20} aria-hidden /> Poster unavailable</div> :
      <a className={s.posterFrame} href={url} target="_blank" rel="noreferrer" aria-label={`Open full-size poster ${id}`}>
        <img className={s.poster} src={url} alt={`Campaign poster evidence ${id}`} loading="lazy" onError={() => setFailed(true)} />
      </a>}
    <figcaption className={s.posterCaption}>
      <span>Poster evidence <strong>{id}</strong></span>
      {!failed && <a href={url} target="_blank" rel="noreferrer">Full size <ArrowUpRight size={14} aria-hidden /></a>}
    </figcaption>
  </figure>;
}

export function EventDetails({event, decisionFooter = false}: {event: Event; decisionFooter?: boolean}) {
  const { decision } = event;
  return <div className={s.stack}>
    <Card className={s.decisionSummary} title={event.brand + ' · ' + event.offer_id}
      action={<StatusBadge tone={decision.status === 'recommend' ? 'ok' : 'warn'}>{decision.action_id} · {decision.status === 'recommend' ? 'Recommend' : 'Monitor'}</StatusBadge>}>
      <p className={s.decisionMeta}>{decision.trigger_id === 'UNMATCHED' ? 'No supported trigger' : decision.trigger_id}</p>
      <p className={s.decisionRationale}>{decision.justification}</p>
      <dl className={s.decisionMetrics}>
        <div><dt>Selected cost</dt><dd>{money(decision.total_cost_inr)}</dd></div>
        <div><dt>Approval</dt><dd>{decision.approval_status.replaceAll('_', ' ')}</dd></div>
      </dl>
      {decision.required_approver && <p>Required approver · {decision.required_approver}</p>}
      {event.trigger_basis && <p>{event.trigger_basis}</p>}
      {decision.next_review_at && <p>Next review {ist(decision.next_review_at)} IST</p>}
      {event.insight?.summary && <p>{event.insight.summary}</p>}
      {decision.checks.map((check, index) => <p key={index}>{check.rule_id} · {check.reason}</p>)}
    </Card>
    <Card title="Roast Republic action options"><Options items={event.action_items} /></Card>
    <Card title="Source evidence" subtitle={[event.window.join(' to '),event.metros.join(', ')].filter(Boolean).join(' · ')}>
      <div className={s.evidenceLayout}>
        <div className={event.poster_ids.length ? s.evidenceWithPosters : s.evidenceList}>
          <div className={s.evidenceList}>
            {event.evidence.map(row => <article className={s.evidenceRecord} key={row.id}>
              <h3>{row.id} · {row.channel}</h3><p>{row.text}</p>
              <p>{row.provenance} · {ist(row.received_at)} IST {row.sheet && ' · ' + row.sheet + ', row ' + row.row} {row.trigger_mapping?.trigger_id && ' · ' + row.trigger_mapping.trigger_id}</p>
            </article>)}
          </div>
          {!!event.poster_ids.length && <aside className={s.posterGallery} aria-label="Poster evidence">
            {event.poster_ids.map(id => <EvidencePoster key={id} id={id} />)}
          </aside>}
        </div>
      </div>
    </Card>
    {event.review_id && <ReviewPanel key={event.review_id} id={event.review_id} decisionFooter={decisionFooter} />}
  </div>;
}

export function ConnectedDecision() {
  const {offerId} = useParams();
  const [run,setRun] = useState<Replay>();
  const [demo, setDemo] = useState<{event: Event; planning_audience: number; eligibility: {
    consented_recipients: number; recipients_with_frequency_headroom: number;
    incremental_visits_pct: number; overlapping_campaign: boolean;
  }}>();
  const [demoError, setDemoError] = useState('');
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
  async function runDemo() {
    setBusy(true); setDemoError('');
    try {
      setDemo(await api('/api/demo/eligible-recommendation', undefined, 'POST'));
    } catch (error) {
      setDemoError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  async function summarize(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const channel = field(new FormData(e.currentTarget),'channel');
    setError(''); setBusy(true);
    try {setInsight(await api('/api/runs/' + encodeURIComponent(run!.run_id) + '/trigger-insight?channel=' + encodeURIComponent(channel), undefined, 'POST'));}
    catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  return <div className={s.stack}><PageHeader stage="Decide" title="Decision Studio" description="Review the replay evidence, costed actions and guardrails for Roast Republic." />
    <Card className={studio.demoCard} title="Simulated eligibility scenario" subtitle="SB01 workbook evidence with simulated recipient and capacity inputs."
      action={<button className={studio.demoButton} type="button" disabled={busy} onClick={() => void runDemo()}>
        <FlaskConical size={16} aria-hidden /> Run eligible demo
      </button>}>
      {demoError && <p role="alert">{demoError}</p>}
      {demo && <>
        <p>Simulated inputs · {demo.eligibility.consented_recipients.toLocaleString('en-IN')} recipients with consent · {demo.eligibility.recipients_with_frequency_headroom.toLocaleString('en-IN')} within frequency caps · {demo.eligibility.incremental_visits_pct}% projected visit uplift · {demo.eligibility.overlapping_campaign ? 'Campaign overlap' : 'No overlapping audience'}</p>
        <EventDetails key={demo.event.review_id} event={demo.event} />
      </>}
    </Card>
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
      <div className={studio.layout}><Card className={studio.offerQueue} title="Offer queue">{visibleOffers.map(item => <p key={item.offer_id}>
        <Link aria-current={event?.offer_id === item.offer_id ? 'page' : undefined} to={'/decision-studio/' + encodeURIComponent(item.offer_id)}>{item.brand} · {item.offer_id}</Link> · {item.decision.trigger_id}
      </p>)}</Card><div>{event ? <EventDetails event={event} /> : <Card title="Offer unavailable"><Link to="/decision-studio">Open current replay</Link></Card>}</div></div>
      {!!run.stages?.length && <Card title="Run trace"><ol>{run.stages.map((stage,index) => <li key={index}>{stage.stage.replaceAll('_',' ')} · {ist(stage.timestamp)} IST</li>)}</ol></Card>}
    </>}
  </div>;
}
