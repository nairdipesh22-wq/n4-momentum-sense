import { ArrowUpRight, Check, ClipboardCheck, FlaskConical, Info, ImageOff, X } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card, CostEstimate, PageHeader, StatusBadge } from '../components/ui';
import { api, backendUrl, currentReplay, defaultDay, rerun, type ActionItem, type ActionPoint, type Event, type Finding, type Reasoning, type Replay, type Review, type ReturnEstimate } from '../services/nxt24';
import s from './Connected.module.css';
import { useAsync } from '../hooks';
import studio from './DecisionStudioPage.module.css';

export const money = (amount: number) => new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2}).format(amount);
export const ist = (value: string) => new Date(value).toLocaleString('en-IN', {timeZone:'Asia/Kolkata'});
export const field = (data: FormData, key: string) => String(data.get(key) ?? '');
export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

export function actionRoleLabel(role: string) {
  if (role === 'default') return 'First action';
  if (role === 'alternative') return 'Second action';
  return role === 'monitor' ? 'Monitor' : role;
}

type ActionPreview = NonNullable<Finding['action_preview']>[number];

export function ActionEstimate({item}: {item: ActionPreview}) {
  const {cost} = item;
  if (!cost) return <span>Estimate unavailable</span>;
  const base = (cost.fixed ?? 0) + (cost.sends ?? 0) + (cost.rewards ?? 0);
  return <span className={s.inlineEstimate}>
    Cost estimate - (<CostEstimate>{money(base)}</CostEstimate>)
    {!!cost.media && <> · {money(cost.media)} media budget · {money(base + cost.media)} including media</>}
  </span>;
}

export const percent = (value: number) => (value > 0 ? '+' : '') + value.toLocaleString('en-IN', {maximumFractionDigits: 1}) + '%';
export const signedMoney = (amount: number) => (amount < 0 ? '-' : '') + money(Math.abs(amount));

/** Expected return on the estimated spend. Figures come from past campaigns, computed by the backend. */
export function ActionReturn({estimate, compact = false}: {estimate?: ReturnEstimate | null; compact?: boolean}) {
  if (!estimate) return null;
  if (estimate.status !== 'estimated' || !estimate.roi_pct || !estimate.net_return_inr || !estimate.revenue_per_cost) {
    return <p className={s.returnEstimate}><span className={s.returnLabel}>Return estimate</span> <span className={s.muted}>{estimate.reason}</span></p>;
  }
  const {roi_pct: roi, net_return_inr: net, revenue_per_cost: ratio} = estimate;
  const tone = roi.expected >= 0 ? 'ok' : 'risk';
  if (compact) return <span className={s.inlineEstimate}>
    Expected return <StatusBadge tone={tone}>ROI {percent(roi.expected)}</StatusBadge> {signedMoney(net.expected)} net
  </span>;
  return <div className={s.returnEstimate}>
    <p><span className={s.returnLabel}>Return estimate</span> <StatusBadge tone={tone}>ROI {percent(roi.expected)}</StatusBadge>{' '}
      <strong>{signedMoney(net.expected)}</strong> expected net return
    </p>
    <dl className={s.costBreakdown}>
      <div><dt>ROI range (25th to 75th percentile)</dt><dd>{percent(roi.low)} to {percent(roi.high)}</dd></div>
      <div><dt>Revenue per ₹1 spent</dt><dd>₹{ratio.expected.toFixed(2)} (break-even ₹{estimate.break_even_revenue_per_cost?.toFixed(2)})</dd></div>
      {estimate.incremental_revenue_inr && <div><dt>Incremental revenue</dt><dd>{money(estimate.incremental_revenue_inr.expected)}</dd></div>}
      <div><dt>Evidence</dt><dd>{estimate.past_plays} past play{estimate.past_plays === 1 ? '' : 's'} · {estimate.confidence} confidence</dd></div>
    </dl>
    {estimate.basis && <small className={s.muted}>{estimate.basis}</small>}
  </div>;
}

/** The model's short return-on-investment summary, written after the analysis from the figures above. */
export function ReturnSummary({note}: {note?: Reasoning | null}) {
  if (!note?.return_summary) return null;
  return <section className={s.returnSummary} aria-label="Return on investment summary">
    <h3>Return on investment</h3>
    <p>{note.return_summary}</p>
    <small className={s.muted}>AI summary{note.model ? ' · ' + note.model : ''} · figures computed from past campaigns</small>
  </section>;
}

export function ActionPreviews({items}: {items?: ActionPreview[]}) {
  if (!items?.length) return null;
  const audience = items[0].estimated_audience;
  return <section className={s.actionPreview}>
    <h3>Action options</h3>
    {audience !== undefined && <small>Planning audience {audience.toLocaleString('en-IN')}</small>}
    <ul>{items.map(item => <li key={actionRoleLabel(item.role)}>
      <span><small>{actionRoleLabel(item.role)}</small><strong>{item.action_id} · {item.name}</strong></span>
      <ActionEstimate item={item} />
      <ActionReturn estimate={item.return_estimate} compact />
    </li>)}</ul>
  </section>;
}

const costLabels: Record<string, string> = {fixed: 'Fixed cost', sends: 'Messaging', rewards: 'Rewards', media: 'Media'};

export function Options({items}: {items: ActionItem[]}) {
  return <div className={s.grid}>{items.map(item => <article className={s.optionCard} key={item.role + item.action_id}>
    <StatusBadge tone={item.status === 'allowed' ? 'ok' : item.status === 'blocked' ? 'risk' : 'neutral'}>
      {actionRoleLabel(item.role)} · {item.status.replaceAll('_', ' ')}
    </StatusBadge>
    <h3>{item.action_id} · {item.name} · <ActionEstimate item={item} /></h3>
    {item.estimated_audience !== undefined && <small>Planning audience {item.estimated_audience.toLocaleString('en-IN')}</small>}
    {item.description && <p>{item.description}</p>}
    <dl className={s.costBreakdown}>{Object.entries(item.cost ?? {}).filter(([name, value]) => name !== 'media' || value > 0).map(([name, value]) =>
      <div key={name}><dt>{costLabels[name] ?? name}</dt><dd>{money(value)}</dd></div>)}</dl>
    <ActionReturn estimate={item.return_estimate} />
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

export function ReviewPanel({id, monitoringOnly = false, decisionFooter = false, action, onRecorded, title = 'Review and feedback'}: {
  id: string;
  monitoringOnly?: boolean;
  decisionFooter?: boolean;
  action?: ActionPoint;
  onRecorded?: (review: Review) => void;
  title?: string;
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
  // One submission records the decision and, when anything was filled in, the feedback.
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    const number = (key: string) => field(form, key) === '' ? null : Number(field(form, key));
    const comments = field(form, 'comments').trim();
    const status = field(form, 'status');
    if (action && !comments) {
      setError('Enter a comment before submitting your response.');
      return;
    }
    const provenance = decisionFooter ? 'simulated' : field(form, 'provenance');
    const measures = {actual_spend: number('spend'), engagement_change_pct: number('engagement'),
      clicks: number('clicks'), conversions: number('conversions')};
    const hasFeedback = !!comments || Object.values(measures).some(value => value !== null);
    if (provenance === 'measured' && status !== 'approved') {
      setError('Measured feedback requires an approved recommendation. Approve it, or choose Simulated.');
      return;
    }
    const decision = {status, reviewer: decisionFooter ? 'Roast Republic workspace' : field(form, 'reviewer'),
      reason: decisionFooter ? comments : field(form, 'reason')};
    setBusy(true); setError('');
    try {
      const saved = await api<Review>(path + '/decision', decision);
      setReview(saved);
      if (action) onRecorded?.(saved);
      else if (hasFeedback) setReview(await api<Review>(path + '/feedback', {provenance, comments, ...measures}));
    } catch (error) {setError(errorText(error));} finally {setBusy(false);}
  }
  return <Card title={<span className={s.reviewTitle}><span className={s.reviewIcon}><ClipboardCheck size={19} aria-hidden /></span>{title}</span>}
    className={s.reviewPanel}
    action={<Link className={s.reviewHistoryLink} to="/history">Decision History <ArrowUpRight size={14} aria-hidden /></Link>}>
    <div className={s.reviewContent}>
      {action && <div className={s.actionReviewSubject}><span>{actionRoleLabel(action.role)}</span>
        <strong>{action.action_id} · {action.name}</strong>
        <CostEstimate>{money(action.total_cost_inr)}</CostEstimate>
      </div>}
      {error && <p className={s.reviewError} role="alert">{error}</p>}
      {!review ? !error && <p role="status">Loading review…</p> : <>
        <div className={s.reviewStatus} data-status={review.status} aria-live="polite">
          <StatusBadge tone={review.status === 'approved' ? 'ok' : review.status === 'rejected' ? 'risk' : 'warn'}>
            {review.status === 'pending' ? 'Awaiting decision' : review.status.replaceAll('_', ' ')}
          </StatusBadge>
          {review.reviewer && <span className={s.reviewByline}>{review.reviewer}</span>}
          {(action || monitoringOnly) && <span className={s.reviewNotice}><Info size={15} aria-hidden />
            {action ? 'This response is about the action option.' : 'Approval confirms monitoring only.'}
          </span>}
          {review.reason && <p>{review.reason}</p>}
        </div>
        {review.status === 'pending' && !decisionFooter && <form id={decisionFormId} className={s.reviewForm} onSubmit={e => void submit(e)}>
          <div className={s.reviewFields}>
            <label>Reviewer<input name="reviewer" required maxLength={120} /></label>
            <label>Reason<input name="reason" maxLength={2000} /></label>
            <label>Actual spend (₹)<input name="spend" type="number" min="0" step="0.01" /></label>
            <label>Engagement change (%)<input name="engagement" type="number" min="-100" step="any" /></label>
            <label>Clicks<input name="clicks" type="number" min="0" /></label>
            <label>Conversions<input name="conversions" type="number" min="0" /></label>
          </div>
          <label>Comment or measurement source<textarea name="comments" maxLength={2000} /></label>
          <FeedbackProvenance monitoringOnly={monitoringOnly} />
          <div className={s.reviewFormActions}>
            <button name="status" value="approved" disabled={busy}>{monitoringOnly ? 'Approve monitoring' : 'Approve'}</button>
            <button name="status" value="rejected" disabled={busy}>Reject</button>
            <button name="status" value="changes_requested" disabled={busy}>Request changes</button>
          </div>
        </form>}
        {review.status === 'pending' && decisionFooter && <form id={decisionFormId} className={s.reviewForm} onSubmit={e => void submit(e)}>
          <label>Comment<textarea name="comments" maxLength={2000} required
            aria-describedby={decisionFormId + '-hint'} /></label>
          <small id={decisionFormId + '-hint'}>{action ? 'Add a comment for this action before continuing.' : 'A comment is required when rejecting.'}</small>
        </form>}
        {review.status !== 'pending' && !!review.feedback.length && <div className={s.reviewForm}>
          <h3>Feedback recorded</h3>
          <ul className={s.feedbackList}>{review.feedback.map(item =>
            <li key={item.id}><small>{new Date(item.recorded_at).toLocaleString('en-IN', {timeZone: 'Asia/Kolkata'})} IST</small> {item.comments}</li>)}</ul>
        </div>}
        {decisionFooter && review.status === 'pending' && <div className={s.dispositionActions}>
          <div className={s.reviewFooterButtons}>
            <button type="submit" form={decisionFormId} className={s.rejectFinding} name="status" value="rejected" disabled={busy}>
              <X size={18} aria-hidden /> Reject
            </button>
            <button type="submit" form={decisionFormId} className={s.acceptFinding} name="status" value="approved" formNoValidate={!action} disabled={busy}>
              <Check size={18} aria-hidden /> Accept
            </button>
          </div>
        </div>}
      </>}
    </div>
  </Card>;
}

type ActionReview = ActionPoint & {review_id: string; status: string};

export function ActionReviewSequence({id, monitoringOnly = false, decisionFooter = false, keepCampaignApproval = false}: {
  id: string;
  monitoringOnly?: boolean;
  decisionFooter?: boolean;
  keepCampaignApproval?: boolean;
}) {
  const result = useAsync(() => api<{actions: ActionReview[]}>(
    '/api/reviews/' + encodeURIComponent(id) + '/actions', undefined, 'POST',
  ), [id]);
  const [completed, setCompleted] = useState<Record<string, string>>({});
  if (result.status === 'loading') return <p role="status">Loading action reviews…</p>;
  if (result.status === 'error') return <p role="alert">{result.error.message}</p>;
  const entries = result.data.actions;
  if (!entries.length) return <ReviewPanel id={id} monitoringOnly={monitoringOnly} decisionFooter={decisionFooter} />;
  const status = (entry: ActionReview) => completed[entry.review_id] ?? entry.status;
  const next = entries.find(entry => status(entry) === 'pending');
  const done = entries.filter(entry => status(entry) !== 'pending').length;
  return <div className={s.stack}>
    <Card className={s.actionReviewProgress} title="Action responses"
      subtitle={`${done} of ${entries.length} recorded`}>
      <ol>
        {entries.map(entry => <li key={entry.review_id} aria-current={entry === next ? 'step' : undefined}>
          <span>{actionRoleLabel(entry.role)} · {entry.action_id} · {entry.name}</span>
          <StatusBadge tone={status(entry) === 'approved' ? 'ok' : status(entry) === 'rejected' ? 'risk' : 'neutral'}>
            {entry === next ? 'In review' : status(entry) === 'pending' ? 'Waiting' : status(entry).replaceAll('_', ' ')}
          </StatusBadge>
        </li>)}
      </ol>
    </Card>
    {next && <ReviewPanel key={next.review_id} id={next.review_id} action={next} decisionFooter
      onRecorded={review => setCompleted(previous => ({...previous, [review.review_id]: review.status}))}
      title={`Review and feedback · ${actionRoleLabel(next.role)}`} />}
    {!next && <p role="status">All action responses recorded. <Link to="/history">View Decision History</Link></p>}
    {!next && keepCampaignApproval && <ReviewPanel id={id} title="Campaign approval" />}
  </div>;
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
  const note = event.reasoning ?? decision.reasoning;
  return <div className={s.stack}>
    <Card className={s.decisionSummary} title={event.brand + ' · ' + event.offer_id}
      action={<StatusBadge tone={decision.status === 'recommend' ? 'ok' : 'warn'}>{decision.action_id} · {decision.status === 'recommend' ? 'Recommend' : 'Monitor'}</StatusBadge>}>
      <p className={s.decisionMeta}>{decision.trigger_id === 'UNMATCHED' ? 'Non Relevant' : decision.trigger_id}</p>
      <p className={s.decisionRationale}>{decision.justification}</p>
      <dl className={s.decisionMetrics}>
        <div><dt>Selected cost</dt><dd><CostEstimate variant="highlight">{money(decision.total_cost_inr)}</CostEstimate></dd></div>
        <div><dt>Approval</dt><dd>{decision.approval_status.replaceAll('_', ' ')}</dd></div>
      </dl>
      {decision.required_approver && <p>Required approver · {decision.required_approver}</p>}
      {event.trigger_basis && <p>{event.trigger_basis}</p>}
      {decision.next_review_at && <p>Next review {ist(decision.next_review_at)} IST</p>}
      {event.insight?.summary && <p>{event.insight.summary}</p>}
      {decision.checks.map((check, index) => <p key={index}>{check.rule_id} · {check.reason}</p>)}
      <ReturnSummary note={note} />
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
    {event.review_id && <ActionReviewSequence key={event.review_id} id={event.review_id}
      decisionFooter={decisionFooter} keepCampaignApproval={!decisionFooter && decision.status === 'recommend'} />}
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
