import {rankTriggers} from './trigger-rank.mjs';
import {dailyActivity, observationDay} from './trends.mjs';

const $ = id => document.getElementById(id);
const legacyPages={'#live-watch':'live','#analytics':'analytics','#trigger-ranking-title':'analytics','#workspace':'analytics'};
const pageRoutes={brief:'/dashboard',analytics:'/dashboard/analytics',live:'/dashboard/live',signals:'/dashboard/signals',cultural:'/dashboard/cultural-events'};
const pageName=window.location.pathname===pageRoutes.cultural?'cultural':window.location.pathname===pageRoutes.signals?'signals':window.location.pathname===pageRoutes.live?'live':
  window.location.pathname===pageRoutes.analytics?'analytics':legacyPages[window.location.hash] || 'brief';
if(window.location.pathname!==pageRoutes[pageName]){
  history.replaceState(null,'',pageRoutes[pageName]+window.location.search+window.location.hash);
}
const pageParams=new URLSearchParams(window.location.search);
const requestedOffer=pageParams.get('offer')?.trim().toUpperCase();
for(const view of document.querySelectorAll('[data-view]')){
  view.hidden=view.dataset.view!==pageName;
}
for(const link of document.querySelectorAll('[data-page-link]')){
  if(link.dataset.pageLink===pageName)link.setAttribute('aria-current','page');
}
if(pageName==='analytics')$('analytics-controls').append($('replay-controls'));
if(/^\d{4}-\d{2}-\d{2}$/.test(pageParams.get('day') || ''))$('day').value=pageParams.get('day');
const linkedAudience=Number(pageParams.get('audience'));
if(Number.isInteger(linkedAudience)&&linkedAudience>=1&&linkedAudience<=1200000)$('audience').value=linkedAudience;

function replayLink(page,id,hash=''){
  const params=new URLSearchParams();
  if(id)params.set('offer',id);
  if($('day').value)params.set('day',$('day').value);
  if($('audience').value)params.set('audience',$('audience').value);
  return `${pageRoutes[page]}?${params}${hash}`;
}

function updateReplayLinks(){
  const id=selection?.offer_id || requestedOffer;
  for(const link of document.querySelectorAll('[data-page-link="brief"],[data-page-link="analytics"]')){
    link.href=replayLink(link.dataset.pageLink,id);
  }
  document.querySelector('[data-history-link]').href=replayLink('analytics',id,'#decision-history');
  const liveLink=document.querySelector('[data-page-link="live"]');
  const liveParams=new URLSearchParams({audience:$('audience').value});
  liveLink.href=`${pageRoutes.live}?${liveParams}`;
}
const triggerLabels={workbook:'Workbook mapping',workbook_no_trigger:'Workbook marks this as no trigger',
  mapping_needs_review:'Mapping needs review',conflicting_signal_mappings:'Signal mappings conflict',heuristic:'Text inference'};
const money = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0});
let events = [];
let revealReplayAnchor=pageName==='analytics' && window.location.hash==='#recommend-action-items';
let selection;
let chartFilter;
let activeRun;
let comparisonRequest;
let offerPage = 0;
const pageSize = 8;
function node(tag,text,cls) {
  const el=document.createElement(tag);
  if(text!=null) el.textContent=text;
  if(cls) el.className=cls;
  return el;
}
function showOffers(){
  const term=$('search').value.toLowerCase();
  const visible=events.filter(e=>(!chartFilter || chartFilter.match(e))
    && [e.brand,e.offer_id,e.decision.trigger_id].join(' ').toLowerCase().includes(term));
  if(!visible.includes(selection)){
    selection=visible[0];
    showDecision();
  }
  const filter=$('active-filter');
  filter.hidden=!chartFilter;
  filter.replaceChildren();
  if(chartFilter){
    const clear=node('button','Clear filter');
    clear.onclick=()=>{chartFilter=null;offerPage=0;showCharts();showOffers();};
    filter.append(node('span',chartFilter.label),clear);
  }
  $('offers').replaceChildren();
  const selectedIndex=visible.indexOf(selection);
  const pages=Math.max(1,Math.ceil(visible.length/pageSize));
  offerPage=Math.min(offerPage,pages-1);
  for(const event of visible.slice(offerPage*pageSize,(offerPage+1)*pageSize)){
    const button=node('button',null,'offer');
    button.setAttribute('aria-current',String(event===selection));
    const trigger=event.decision.trigger_id==='UNMATCHED'?'No trigger match':event.decision.trigger_id;
    const count=event.evidence.length;
    button.append(node('strong',event.brand),node('small',`${event.offer_id} · ${count} ${count===1?'observation':'observations'} · ${trigger}`));
    button.onclick=()=>{selection=event;showOffers();showDecision();};
    $('offers').append(button);
  }
  if(!visible.length)$('offers').append(node('p','No matching offers.'));
  if(pages>1){
    const nav=node('div',null,'offer-pagination');
    const back=node('button','Previous'),next=node('button','Next'),locate=node('button','Find selected');
    back.disabled=offerPage===0;next.disabled=offerPage===pages-1;
    locate.hidden=selectedIndex<0 || Math.floor(selectedIndex/pageSize)===offerPage;
    back.onclick=()=>{offerPage--;showOffers();$('offers').querySelector('.offer')?.focus();};
    next.onclick=()=>{offerPage++;showOffers();$('offers').querySelector('.offer')?.focus();};
    locate.onclick=()=>{offerPage=Math.floor(selectedIndex/pageSize);showOffers();$('offers').querySelector('[aria-current=true]')?.focus();};
    nav.append(back,node('span',`${offerPage+1} of ${pages}`),next,locate);$('offers').append(nav);
  }
}
function totals(items,key){
  const counts=new Map();
  for(const item of items){const value=key(item);counts.set(value,(counts.get(value)||0)+1);}
  return [...counts.entries()];
}
function applyFilter(kind,label,match){
  offerPage=0;
  chartFilter=chartFilter?.kind===kind && chartFilter.label===label ? null : {kind,label,match};
  showCharts();
  showOffers();
  const target=Array.from($('analytics').querySelectorAll('button')).find(
    button=>button.dataset.kind===kind && button.dataset.label===label
  );
  if(target)target.focus({preventScroll:true});
}
function renderBars(id,counts,kind,field){
  const panel=$(id);
  panel.replaceChildren();
  const max=Math.max(1,...counts.map(([,count])=>count));
  for(const [label,count] of counts){
    const button=node('button',null,'chart-button');
    button.type='button';
    button.dataset.kind=kind;button.dataset.label=label;
    button.setAttribute('aria-pressed',String(chartFilter?.kind===kind && chartFilter.label===label));
    const track=node('span',null,'chart-track'),fill=node('span',null,'chart-fill');
    fill.style.width=`${count/max*100}%`;
    track.append(fill);
    button.append(node('span',label),node('strong',count),track,
      node('span',`${count} offer${count===1?'':'s'} · Select to filter`,'tooltip'));
    button.onclick=()=>applyFilter(kind,label,event=>field(event)===label);
    panel.append(button);
  }
  if(!counts.length)panel.append(node('p','No observations in this replay.'));
}
const rankingPalette=['#69e2b4','#6cbcff','#ecb464','#bb9bf6','#ed8fa9','#5dd8de','#acdc77','#f1936c'];
let rankingRequest;
function showRankingInsight(result){
  rankingRequest?.abort();
  rankingRequest=null;
  $('refine-ranking').disabled=false;
  const rows=result.rows;
  if(!rows.length){
    $('ranking-insight').textContent='No workbook-verified matches in this view.';
  }else{
    const high=rows[0].signals;
    const leads=rows.filter(row=>row.signals===high);
    const leadText=leads.map(row=>`${row.id} covers ${row.offers} ${row.offers===1?'offer':'offers'}`).join('; ');
    $('ranking-insight').textContent=leads.length>1
      ? `${leads.map(row=>row.id).join(', ')} tie at ${high} signals each. ${leadText}.`
      : `${leads[0].id} leads with ${high} matched ${high===1?'signal':'signals'} across ${leads[0].offers} ${leads[0].offers===1?'offer':'offers'}.`;
  }
  $('ranking-insight-mode').textContent='Based on verified workbook mappings in this view.';
}
$('refine-ranking').onclick=async()=>{
  if(!activeRun?.id)return;
  const controller=new AbortController();
  rankingRequest?.abort();rankingRequest=controller;
  const button=$('refine-ranking');button.disabled=true;
  $('ranking-insight-mode').textContent='Checking the ranking insight…';
  try{
    const channel=$('ranking-channel').value;
    const response=await fetch(`/api/runs/${encodeURIComponent(activeRun.id)}/trigger-insight?channel=${encodeURIComponent(channel)}`,
      {method:'POST',signal:controller.signal});
    if(!response.ok)throw new Error('Insight refinement unavailable.');
    const insight=await response.json();
    if(rankingRequest!==controller)return;
    $('ranking-insight').textContent=insight.summary;
    $('ranking-insight-mode').textContent=insight.mode==='model_assisted'?'Model-selected emphasis · verified replay counts':
      insight.mode==='fallback'?'Model unavailable · verified rule-based summary':'Verified rule-based summary';
  }catch(error){
    if(rankingRequest===controller&&error.name!=='AbortError')$('ranking-insight-mode').textContent='Model unavailable · verified rule-based summary';
  }finally{
    if(rankingRequest===controller){rankingRequest=null;button.disabled=false;}
  }
};
if(pageName==='analytics'){
  fetch('/api/insights/config').then(response=>response.ok?response.json():null)
    .then(config=>{$('refine-ranking').hidden=!config?.model_available;}).catch(()=>{});
}

function showTriggerRanking(){
  const channel=$('ranking-channel').value;
  const result=rankTriggers(events,channel);
  showRankingInsight(result);
  const rows=$('ranking-order').value==='low'
    ? [...result.rows].sort((a,b)=>a.signals-b.signals||a.id.localeCompare(b.id))
    : result.rows;
  const bars=$('ranking-bars'), summary=$('ranking-high-low');
  bars.replaceChildren();summary.replaceChildren();
  if(result.rows.length){
    const high=result.rows[0].signals,low=result.rows.at(-1).signals;
    for(const [title,count] of [['Most matched',high],['Fewest matched',low]]){
      const ids=result.rows.filter(row=>row.signals===count).map(row=>row.id);
      const text=`${title} · ${ids.join(', ')} · ${count} ${count===1?'signal':'signals'} each`.replace(/ each$/,ids.length===1?'':' each');
      summary.append(node('div',text,'ranking-callout'));
    }
    const colors=new Map(result.rows.map((row,i)=>[row.id,rankingPalette[i%rankingPalette.length]]));
    for(const row of rows){
      const button=node('button',null,'ranking-row');
      button.type='button';button.dataset.kind='trigger';button.dataset.label=row.id;
      button.title=activeRun?.labels?.[row.id] || row.id;
      button.setAttribute('aria-pressed',String(chartFilter?.kind==='trigger'&&chartFilter.label===row.id));
      button.setAttribute('aria-label',`${row.id}, ${row.signals} matched signals, ${row.offers} unique offers. Filter PULSE.`);
      const track=node('span',null,'ranking-track'),fill=node('span',null,'ranking-fill');
      fill.style.width=`${100*row.signals/high}%`;fill.style.backgroundColor=colors.get(row.id);
      track.append(fill);
      button.append(node('strong',row.id),track,node('span',`${row.signals} ${row.signals===1?'signal':'signals'}`,'rank-signals'),
        node('small',`${row.offers} ${row.offers===1?'offer':'offers'}`));
      button.onclick=()=>applyFilter('trigger',row.id,event=>event.evidence.some(signal=>
        (!channel||signal.channel===channel)&&signal.trigger_mapping?.status==='mapped'&&signal.trigger_mapping.trigger_id===row.id));
      bars.append(button);
    }
  }else bars.append(node('p','No verified trigger matches for this view.','muted'));
  const notes=['Select a trigger to filter PULSE.'];
  if(result.unmapped)notes.push(`${result.unmapped} unmapped or flagged signals excluded.`);
  if(result.inferred)notes.push(`${result.inferred} signals without workbook mapping excluded.`);
  $('ranking-note').textContent=notes.join(' ');
}
$('ranking-order').onchange=showTriggerRanking;
$('ranking-channel').onchange=()=>{
  if(chartFilter?.kind==='trigger'){chartFilter=null;offerPage=0;showOffers();}
  showTriggerRanking();
};

function showCharts(){
  const brand=event=>event.brand;
  const outcome=event=>event.decision.status==='recommend'?'Recommend':
    event.decision.rejected_candidates.some(row=>row.status==='needs_data')?'Monitor · needs data':'Monitor';
  renderBars('brands',totals(events,brand).sort((a,b)=>b[1]-a[1]),'brand',brand);
  renderBars('outcomes',totals(events,outcome),'outcome',outcome);
  showTrend();
  showTriggerRanking();
}

let trendSeries=[];
let highlightedDay;
const seriesColors={messages:'#168567',offers:'#a76713'};
const shortDate = day => new Intl.DateTimeFormat('en-IN',{
  day:'numeric',month:'short',timeZone:'UTC',
}).format(new Date(day));

function plotGeometry(){
  const {width,height}=$('timeline').getBoundingClientRect();
  return {width,height,left:35,right:12,top:14,bottom:height-32};
}

function drawTrend(){
  const canvas=$('trend-canvas');
  const {width,height,left,right,top,bottom}=plotGeometry();
  if(!width||!height)return;
  const ratio=window.devicePixelRatio||1;
  canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
  const ctx=canvas.getContext('2d');
  ctx.setTransform(ratio,0,0,ratio,0,0);
  if(!trendSeries.length)return;
  const step=Math.max(1,Math.ceil(Math.max(...trendSeries.map(row=>row.messages))/4));
  const max=step*4;
  const x=i=>left+(width-left-right)*(i+.5)/trendSeries.length;
  const y=value=>bottom-(bottom-top)*value/max;
  ctx.font='11px system-ui';
  ctx.fillStyle='#536373';
  ctx.textAlign='right';ctx.textBaseline='middle';
  for(let i=0;i<=4;i++){
    const level=i*step;
    ctx.beginPath();ctx.moveTo(left,y(level));ctx.lineTo(width-right,y(level));
    ctx.strokeStyle='#dce5e1';ctx.lineWidth=1;ctx.stroke();
    ctx.fillText(level,left-8,y(level));
  }
  for(const [key,color] of Object.entries(seriesColors)){
    const points=trendSeries.map((row,i)=>[x(i),y(row[key])]);
    ctx.beginPath();ctx.moveTo(...points[0]);
    for(const point of points.slice(1))ctx.lineTo(...point);
    if(key==='messages'){
      ctx.lineTo(points[points.length-1][0],bottom);ctx.lineTo(points[0][0],bottom);
      ctx.closePath();
      const fill=ctx.createLinearGradient(0,top,0,bottom);
      fill.addColorStop(0,'rgba(115,226,182,.27)');fill.addColorStop(1,'rgba(115,226,182,.025)');
      ctx.fillStyle=fill;ctx.fill();
      ctx.beginPath();ctx.moveTo(...points[0]);
      for(const point of points.slice(1))ctx.lineTo(...point);
    }
    ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();
    if(points.length===1){ctx.beginPath();ctx.arc(...points[0],3,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();}
  }
  const active=trendSeries.findIndex(row=>row.day===highlightedDay);
  if(active>=0){
    ctx.beginPath();ctx.moveTo(x(active),top);ctx.lineTo(x(active),bottom);
    ctx.strokeStyle='#627b8b';ctx.setLineDash([3,4]);ctx.stroke();ctx.setLineDash([]);
    for(const [key,color] of Object.entries(seriesColors)){
      ctx.beginPath();ctx.arc(x(active),y(trendSeries[active][key]),3.5,0,2*Math.PI);
      ctx.fillStyle=color;ctx.fill();
    }
  }
  ctx.fillStyle='#536373';ctx.textAlign='center';
  const labelEvery=Math.max(1,Math.ceil(trendSeries.length/Math.max(2,Math.floor((width-left-right)/55))));
  trendSeries.forEach((row,i)=>{if(i%labelEvery===0)ctx.fillText(shortDate(row.day),x(i),bottom+15);});
}

function setTrendHover(row,button){
  highlightedDay=row?.day;
  const tip=$('trend-tooltip');
  tip.hidden=!row;
  if(row){
    const left=button.offsetLeft+button.offsetWidth/2+35;
    tip.style.left=`${Math.min(Math.max(65,left),$('timeline').clientWidth-65)}px`;
    tip.replaceChildren(node('strong',dayLabel(row.day)),node('span',`${row.messages} messages`),
      node('span',`${row.offers} unique offers`));
  }
  drawTrend();
}

function showTrend(){
  const channel=$('trend-channel').value, range=Number($('trend-range').value);
  trendSeries=dailyActivity(events,{channel,range,asOf:activeRun?.asOf});
  highlightedDay=undefined;
  $('trend-tooltip').hidden=true;
  const points=$('trend-points');points.replaceChildren();
  for(const row of trendSeries){
    const button=node('button',null,'trend-point');
    button.type='button';button.dataset.kind='day';button.dataset.label=row.day;
    button.setAttribute('aria-label',`${dayLabel(row.day)}: ${row.messages} messages, ${row.offers} unique offers`);
    button.setAttribute('aria-pressed',String(chartFilter?.kind==='day'&&chartFilter.label===row.day));
    button.onpointerenter=button.onfocus=()=>setTrendHover(row,button);
    button.onpointerleave=()=>{if(document.activeElement!==button)setTrendHover();};
    button.onblur=()=>setTrendHover();
    button.onclick=()=>applyFilter('day',row.day,event=>event.evidence.some(message=>
      observationDay(message.received_at)===row.day && (!channel || message.channel===channel)));
    points.append(button);
  }
  const messageCount=trendSeries.reduce((total,row)=>total+row.messages,0);
  $('trend-summary').textContent=trendSeries.length
    ? `${messageCount} messages in this view · Select a day to filter evidence`
    : 'No messages in this replay.';
  drawTrend();
}
function updateTrendControls(){
  if(chartFilter?.kind==='day'){chartFilter=null;offerPage=0;showOffers();}
  showTrend();
}
$('trend-channel').onchange=updateTrendControls;
$('trend-range').onchange=updateTrendControls;
new ResizeObserver(drawTrend).observe($('timeline'));

const dayLabel = date => new Intl.DateTimeFormat('en-IN',{
  day:'numeric', month:'short', year:'numeric', timeZone:'UTC'
}).format(new Date(date.slice(0,10)));
function outcomeLabel(decision){
  if (decision.status==='recommend') return 'Recommend';
  if (decision.rejected_candidates.some(candidate=>candidate.status==='needs_data')) return 'Monitor · needs data';
  return 'Monitor';
}
function decisionCard(title,value,detail){
  const card=node('div',null,'brief-stat');
  card.append(node('span',title),node('strong',value),node('small',detail));
  return card;
}
function reviewField(label,name,{type='text',required=false,min,max,step}={}){
  const wrapper=node('label',label), field=node('input');
  field.name=name;field.type=type;field.required=required;
  if(min!=null)field.min=min;
  if(max!=null)field.max=max;
  if(step!=null)field.step=step;
  wrapper.append(field);
  return wrapper;
}
function reviewNotes(label,name){
  const wrapper=node('label',label),field=node('textarea');
  field.name=name;field.rows=2;field.maxLength=2000;wrapper.append(field);
  return wrapper;
}
async function reviewRequest(path,fields){
  const response=await fetch(path,fields===undefined?undefined:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(fields),
  });
  const data=await response.json();
  if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:
    data.detail?.[0]?.msg || `Request failed (HTTP ${response.status}).`);
  return data;
}
const historyPageSize=20;
let historyOffset=0;
let historyRequest;
function historyTime(value){
  return new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST';
}
function feedbackMetrics(item){
  return [
    ['Spend',item.actual_spend==null?null:money.format(item.actual_spend)],
    ['Engagement',item.engagement_change_pct==null?null:`${item.engagement_change_pct}%`],
    ['Clicks',item.clicks],['Conversions',item.conversions],
  ].filter(([,value])=>value!=null).map(([label,value])=>`${label}: ${value}`);
}
async function loadDecisionHistory(){
  historyRequest?.abort();
  const controller=new AbortController();
  historyRequest=controller;
  const status=$('history-status'), previous=$('history-prev'), next=$('history-next');
  previous.disabled=next.disabled=true;
  status.textContent='Loading history…';
  try{
    const params=new URLSearchParams({kind:$('history-kind').value,limit:historyPageSize,offset:historyOffset});
    const response=await fetch(`/api/decision-history?${params}`,{signal:controller.signal});
    if(!response.ok)throw new Error(`History could not load (HTTP ${response.status}).`);
    const data=await response.json();
    if(historyRequest!==controller)return;
    $('history-entries').replaceChildren(...data.entries.map(entry=>{
      const row=node('article',null,'review-record');
      const label=entry.kind==='review'?entry.status.replaceAll('_',' '):`${entry.feedback.provenance} feedback`;
      const head=node('div',null,'history-entry-heading');
      head.append(node('span',label,'pill'),node('strong',entry.event_id),node('small',historyTime(entry.recorded_at)));
      row.append(head,node('small',`${entry.trigger_id} · ${entry.action_id} · ${money.format(entry.total_cost_inr)}`));
      if(entry.reviewer)row.append(node('p',`${entry.reviewer}${entry.reason?' · '+entry.reason:''}`));
      if(entry.feedback){
        const metrics=feedbackMetrics(entry.feedback);
        if(metrics.length)row.append(node('p',metrics.join(' · ')));
        if(entry.feedback.comments)row.append(node('p',entry.feedback.comments));
      }
      return row;
    }));
    status.textContent=data.entries.length
      ? `Showing ${historyOffset+1}–${historyOffset+data.entries.length}`
      : 'No recorded activity for this filter.';
    previous.disabled=historyOffset===0;
    next.disabled=!data.has_more;
  }catch(error){
    if(error.name!=='AbortError' && historyRequest===controller)status.textContent=error.message;
  }
}
$('history-kind').onchange=()=>{historyOffset=0;loadDecisionHistory();};
$('history-prev').onclick=()=>{historyOffset=Math.max(0,historyOffset-historyPageSize);loadDecisionHistory();};
$('history-next').onclick=()=>{historyOffset+=historyPageSize;loadDecisionHistory();};

function attachReview(container,event){
  if(!event.review_id)return;
  const block=node('section',null,'review-panel');
  block.append(node('h4','Review and feedback'),node('p','Loading review…'));
  container.append(block);
  const endpoint=`/api/reviews/${encodeURIComponent(event.review_id)}`;

  function render(record,message=''){
    if(!block.isConnected)return;
    block.replaceChildren(node('h4','Review and feedback'));
    const status=record.status.replaceAll('_',' ');
    block.append(node('span',status,'pill'));
    if(record.reviewer)block.append(node('p',`${record.reviewer} · ${new Date(record.reviewed_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST`));
    if(record.reason)block.append(node('p',record.reason));
    block.append(node('p',event.decision.status==='monitor'
      ? 'Approval confirms monitoring only. No campaign is launched.'
      : 'Approval records internal sign-off. No campaign is launched.','muted'));
    const historyLink=node('a','View Decision History','text-link');
    historyLink.href=replayLink('analytics',event.offer_id?.startsWith('MAN-')?null:event.offer_id,'#decision-history');
    block.append(historyLink);
    const notice=node('p',message,'review-notice');notice.setAttribute('role','status');
    block.append(notice);
    const submit=async(form,path,fields,success)=>{
      const buttons=[...form.querySelectorAll('button')];
      buttons.forEach(button=>{button.disabled=true;});
      notice.textContent='Saving…';
      try{
        render(await reviewRequest(endpoint+path,fields),success);
        if(pageName==='analytics'){historyOffset=0;loadDecisionHistory();}
      }
      catch(error){notice.textContent=error.message;}
      finally{buttons.forEach(button=>{button.disabled=false;});}
    };

    if(record.status==='pending'){
      const form=node('form',null,'review-form');
      const reviewer=reviewField('Reviewer','reviewer',{required:true});
      reviewer.querySelector('input').maxLength=120;
      form.append(reviewer,reviewNotes('Reason (required to reject or request changes)','reason'));
      const actions=node('div',null,'review-buttons');
      for(const [value,label] of [['approved',event.decision.status==='monitor'?'Approve monitoring':'Approve'],['rejected','Reject'],['changes_requested','Request changes']]){
        const button=node('button',label,'secondary');
        button.type='submit';button.value=value;actions.append(button);
      }
      form.append(actions);
      form.onsubmit=e=>{
        e.preventDefault();
        const fields=Object.fromEntries(new FormData(form));
        fields.status=e.submitter?.value;
        if(fields.status!=='approved' && !fields.reason.trim()){
          notice.textContent='Provide a reason for rejection or requested changes.';
          return;
        }
        submit(form,'/decision',fields,'Review decision saved.');
      };
      block.append(form);
    }

    const feedback=node('details',null,'review-feedback');
    feedback.open=message==='Feedback saved.';
    feedback.append(node('summary','Record feedback'));
    const form=node('form',null,'review-form');
    const provenance=node('label','Feedback provenance'),select=node('select');
    select.name='provenance';
    for(const [value,label] of [['simulated','Simulated'],['measured','Measured']]){
      const option=node('option',label);option.value=value;
      if(value==='measured' && !(record.status==='approved' && event.decision.status==='recommend'))option.disabled=true;
      select.append(option);
    }
    provenance.append(select);form.append(provenance);
    const metrics=node('div',null,'review-metrics');
    metrics.append(reviewField('Actual spend (₹)','actual_spend',{type:'number',min:0,step:.01}),
      reviewField('Engagement change (%)','engagement_change_pct',{type:'number',min:-100,step:'any'}),
      reviewField('Clicks','clicks',{type:'number',min:0,step:1}),
      reviewField('Conversions','conversions',{type:'number',min:0,step:1}));
    const save=node('button','Save feedback','secondary');save.type='submit';
    form.append(metrics,reviewNotes('Comment or measurement source','comments'),save);
    form.onsubmit=e=>{
      e.preventDefault();
      const fields=Object.fromEntries(new FormData(form));
      for(const key of ['actual_spend','engagement_change_pct','clicks','conversions']){
        fields[key]=fields[key]===''?null:Number(fields[key]);
      }
      submit(form,'/feedback',fields,'Feedback saved.');
    };
    feedback.append(form);block.append(feedback);
    for(const item of record.feedback){
      const row=node('article',null,'review-record');
      const metrics=feedbackMetrics(item);
      row.append(node('strong',`${item.provenance} feedback`),
        node('small',new Date(item.recorded_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST'));
      if(metrics.length)row.append(node('p',metrics.join(' · ')));
      if(item.comments)row.append(node('p',item.comments));
      block.append(row);
    }
  }

  reviewRequest(endpoint).then(record=>render(record)).catch(error=>{
    if(block.isConnected)block.replaceChildren(node('h4','Review and feedback'),node('p',error.message));
  });
}

function showBrief(){
  comparisonRequest?.abort();
  comparisonRequest=null;
  $('comparison').hidden=true;
  $('comparison').replaceChildren();
  $('compare').disabled=!selection?.decision.next_review_at;
  const box=$('brief-content');
  box.replaceChildren();
  if(!selection){
    $('brief-title').textContent='Decision brief';
    box.append(node('p','No offer selected.','muted'));
    return;
  }
  const event=selection, decision=event.decision;
  $('brief-title').textContent=`${event.brand} · ${event.offer_id}`;
  const story=node('div',null,'brief-story');
  const badges=node('div',null,'decision-badges');
  badges.append(node('span',`${decision.action_id} · ${outcomeLabel(decision)}`,'pill'));
  if(decision.trigger_id!=='UNMATCHED'){
    badges.append(node('span',`Trigger ${decision.trigger_id} · ${triggerLabels[event.trigger_source] || 'Source unspecified'}`,'trigger-badge'));
  }
  story.append(badges);
  if(event.insight)story.append(signalInsight(event.insight));
  story.append(node('p',decision.justification));
  const evidenceLink=node('a','Inspect evidence','text-link');
  evidenceLink.href=replayLink('analytics',event.offer_id,'#workspace');
  story.append(evidenceLink);
  const stats=node('div',null,'brief-stats');
  const dateText=event.window.length?event.window.map(dayLabel).join(' to '):'Dates unconfirmed';
  stats.append(
    decisionCard('Offer window',dateText,`${event.evidence.length} message observations`),
    decisionCard('Selected cost',money.format(decision.total_cost_inr),decision.status==='monitor'?'Monitoring action':'Estimated campaign cost'),
    decisionCard('Next review',decision.next_review_at?dayLabel(decision.next_review_at):'No date scheduled',
      decision.rejected_candidates.some(candidate=>candidate.status==='needs_data')?'Missing inputs are shown below':'Replay uses IST')
  );
  box.append(story,stats);
  const items=event.action_items || event.estimates;
  const trigger=decision.trigger_id==='UNMATCHED'?null:decision.trigger_id;
  box.append(decisionPath([
    ['Evidence', `${event.evidence.length} message observations`, `${new Set(event.evidence.map(item=>item.channel)).size} channels`],
    ['Trigger', trigger || 'No trigger', triggerLabels[event.trigger_source] || 'Source unspecified'],
    ['Playbook', items.length ? items.map(item=>item.action_id).join(' / ') : 'No mapped actions', 'Workbook options'],
    ['Decision', `${decision.action_id} · ${outcomeLabel(decision)}`, money.format(decision.total_cost_inr)],
  ]));
  if(items.length){
    box.append(actionPreview(items,{costs:true,link:replayLink('analytics',event.offer_id,'#recommend-action-items')}));
  }
  if(pageName==='brief')attachReview(box,event);
}
async function requestReplay(payload, signal){
  const response=await fetch('/api/replay',{method:'POST',signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(!response.ok){
    const problem=await response.json().catch(()=>null);
    throw new Error(typeof problem?.detail==='string'?problem.detail:`Replay failed (HTTP ${response.status}).`);
  }
  return response.json();
}
$('compare').onclick=async()=>{
  if(!selection?.decision.next_review_at || !activeRun)return;
  const current=selection, baseline=activeRun, controller=new AbortController();
  comparisonRequest?.abort();
  comparisonRequest=controller;
  const panel=$('comparison');
  $('compare').disabled=true;
  panel.hidden=false;
  panel.replaceChildren(node('p','Running the policy checks at the next review date…'));
  try{
    const next=await requestReplay({as_of:current.decision.next_review_at,
      planning_audience:baseline.audience},controller.signal);
    if(comparisonRequest!==controller)return;
    const subsequent=next.events.find(e=>e.offer_id===current.offer_id && e.brand===current.brand);
    panel.replaceChildren(node('h3','Decision at each replay date'));
    const cards=node('div',null,'compare-grid');
    for(const [timestamp,event] of [[baseline.asOf,current],[next.as_of,subsequent]]){
      const card=node('article',null,'compare-card');
      card.append(node('small',dayLabel(timestamp)));
      if(event){
        card.append(node('h4',`${event.decision.action_id} · ${outcomeLabel(event.decision)}`),
          node('p',event.decision.justification));
        if(event.estimates.length){
          const estimateList=node('ul',null,'compare-costs');
          for(const option of event.estimates){
            estimateList.append(node('li',`${option.action_id} · ${money.format(option.total_cost_inr)} · ${option.status.replaceAll('_',' ')}`));
          }
          card.append(estimateList);
        }
      }else card.append(node('p','Offer unavailable for this replay.'));
      cards.append(card);
    }
    panel.append(cards);
  }catch(error){
    if(comparisonRequest===controller && error.name!=='AbortError')panel.replaceChildren(node('p',error.message));
  }finally{
    if(comparisonRequest===controller){
      comparisonRequest=null;
      $('compare').disabled=false;
    }
  }
};
function signalInsight(insight){
  const block=node('div',null,'signal-insight');
  block.append(node('strong',insight.headline),node('p',insight.summary));
  return block;
}

/** LLM analyst note. It explains the policy decision and never changes it. */
function reasoningNote(note){
  const block=node('div',null,'signal-insight ai-note');
  block.append(node('strong','AI analyst note'),node('p',note.summary),node('p',note.reasoning));
  if(note.return_summary){
    block.append(node('small','Return on investment'),node('p',note.return_summary));
  }
  if(note.watch_next?.length){
    block.append(node('small','What would change this decision'));
    const list=node('ul');
    for(const item of note.watch_next)list.append(node('li',item));
    block.append(list);
  }
  if(note.suggested_trigger_id){
    block.append(node('p',`Possible trigger (unverified): ${note.suggested_trigger_id}`));
    const checks=node('ul');
    for(const item of note.suggested_trigger_conditions||[])checks.append(node('li',`${item.met?'Met':'Not met'} · ${item.condition}`));
    block.append(checks);
  }
  block.append(node('small',`Generated by ${note.model || 'model'} · confidence ${note.confidence} · advisory only; the decision comes from the workbook rules.`));
  return block;
}

function showDecision(){
  showBrief();
  updateReplayLinks();
  const panel=$('detail'); panel.replaceChildren();
  if(!selection){panel.append(node('p','No offer was observed by this replay date.'));return;}
  const e=selection,d=e.decision;
  panel.append(node('span',`${d.action_id} · ${d.status.toUpperCase()}`,'pill'),
    node('h3',`${e.brand} · ${e.offer_id}`),node('p',d.justification),
    node('p',`Selected action cost ${money.format(d.total_cost_inr)}`));
  if(e.insight)panel.append(signalInsight(e.insight));
  if(e.reasoning)panel.append(reasoningNote(e.reasoning));
  panel.append(node('p',`Trigger: ${d.trigger_id==='UNMATCHED'?'No trigger':d.trigger_id} · ${triggerLabels[e.trigger_source] || 'Unspecified source'}`,'muted'));
  if(e.window.length)panel.append(node('p',`Offer window ${e.window.join(' to ')}`,'muted'));
  if(e.metros.length)panel.append(node('p',`Observed markets ${e.metros.join(', ')}`,'muted'));
  if(d.next_review_at)panel.append(node('p',`Next review ${d.next_review_at.replace('T',' ')}`));
  const actionItems=e.action_items || e.estimates;
  if(actionItems.length){
    const heading=node('h4','Playbook action items');
    heading.id='recommend-action-items';
    panel.append(heading);
  }
  for(const estimate of actionItems){
    const row=node('details');
    row.append(node('summary',`${optionRole(estimate.role)}${estimate.action_id} · ${estimate.name} · ${money.format(estimate.total_cost_inr)}`));
    if(estimate.description)row.append(node('p',estimate.description));
    if(estimate.action_id!=='A00' && estimate.min_lead_time_hours!=null)row.append(node('small',`KPI ${estimate.kpi} · Lead time ${estimate.min_lead_time_hours} h`));
    const bar=node('div',null,'bar'),list=node('ul');
    for(const [label,value] of Object.entries(estimate.cost)){
      const segment=node('span'); segment.style.flexGrow=value; bar.append(segment);
      list.append(node('li',`${label}: ${money.format(value)}`));
    }
    const rejected=d.rejected_candidates.find(c=>c.action_id===estimate.action_id);
    row.append(node('p',`${estimate.status.replace('_',' ')} · Planning audience ${estimate.estimated_audience.toLocaleString('en-IN')}`),bar,list);
    for(const check of estimate.checks ?? rejected?.checks ?? [])row.append(node('p',`${check.rule_id} · ${check.reason}`));
    panel.append(row);
  }
  if(pageName==='analytics')attachReview(panel,e);
  panel.append(node('h4','Source evidence'));
  for(const source of e.evidence){
    const row=node('details');
    const mapping=source.trigger_mapping;
    const mappedLabel=mapping?.trigger_id || (mapping?.status==='no_trigger'?'No trigger':mapping?'Mapping needs review':'');
    row.append(node('summary',`${source.id} · ${source.channel} · ${source.provenance}${mappedLabel?' · '+mappedLabel:''}`),
      node('p',source.text),node('small',`${source.sheet}, row ${source.row} · ${source.received_at}`));
    if(mapping?.sheet)row.append(node('small',`Trigger mapping: ${mapping.sheet}, row ${mapping.row}`));
    if(mapping?.status==='text_mismatch')row.append(node('p','The mapping workbook text differs from the original message. This row was excluded from trigger selection.'));
    panel.append(row);
  }
  for(const id of e.poster_ids){
    const row=node('details'),img=node('img',null,'poster');
    img.loading='lazy';img.alt=`Competitor poster attachment ${id}`;img.src=`/api/posters/${encodeURIComponent(id)}`;
    row.append(node('summary',`Poster attachment · ${id}`),img);panel.append(row);
  }
}
$('search').oninput=()=>{offerPage=0;showOffers();};
$('replay').onsubmit=async event=>{
  event?.preventDefault();
  $('run').disabled=true;$('status').textContent='Running dataset replay…';
  try{
    const payload={as_of:`${$('day').value}T07:00:00+05:30`,planning_audience:$('audience').valueAsNumber};
    const run=await requestReplay(payload);
    activeRun={id:run.run_id,asOf:run.as_of,audience:payload.planning_audience,labels:run.trigger_labels};
    events=run.events;chartFilter=null;offerPage=0;
    selection=events.find(item=>item.offer_id===selection?.offer_id && item.brand===selection?.brand)
      ||events.find(item=>item.offer_id===requestedOffer)||events.find(item=>item.offer_id==='SB04')||events[0];
    if(selection){
      const selectedIndex=events.indexOf(selection);
      if(!$('search').value.trim())offerPage=Math.floor(selectedIndex/pageSize);
    }
    $('metrics').replaceChildren();
    for(const [key,value] of Object.entries(run.counts)){
      const labels={sheets:'Workbook sheets',offers:'Offer events',images:'Poster assets',messages:'Message observations'};
      const card=node('div',null,'metric');card.append(node('strong',value),node('span',labels[key]));$('metrics').append(card);
    }
    const traceLabels={ingest_started:'Read source files',ingest_complete:'Validate workbook and asset counts',
      trigger_mapping_validated:'Validate signal-to-trigger workbook',pulse_ranked:'Group and rank offer events',decisions_complete:'Evaluate and save decisions'};
    $('trace').replaceChildren(...run.stages.map(stage=>{
      const item=node('li');
      const metrics=Object.entries(stage).filter(([key])=>!['stage','timestamp'].includes(key));
      item.append(node('strong',traceLabels[stage.stage]||stage.stage),
        node('small',`${stage.timestamp.slice(11,19)} IST${metrics.length?' · '+metrics.map(([key,value])=>`${value} ${key}`).join(' · '):''}`));
      return item;
    }));
    $('status').textContent=`Replay complete · ${run.run_id.slice(0,8)}`;
    const mapping=$('mapping-status');
    mapping.hidden=false;
    mapping.textContent=run.trigger_mapping
      ? `Workbook mapping · ${run.trigger_mapping.mapped} verified · ${run.trigger_mapping.issues.length} to review`
      : 'Trigger workbook unavailable · using text inference';
    showCharts();showOffers();showDecision();
    if(revealReplayAnchor){
      revealReplayAnchor=false;
      document.getElementById('recommend-action-items')?.scrollIntoView({block:'start'});
    }
  }catch(error){$('status').textContent=error.message;}
  finally{$('run').disabled=false;}
};
if(pageName==='analytics')loadDecisionHistory();
if(pageName==='brief'||pageName==='analytics')$('replay').requestSubmit();
else updateReplayLinks();

const liveBrands=['Blue Tokai','Starbucks'];
const requestedBrand=new URLSearchParams(window.location.search).get('live_brand');
let selectedLiveBrand=liveBrands.includes(requestedBrand)?requestedBrand:'All brands';

function optionRole(role){
  return role==='default'?'First action · ':role==='alternative'?'Second action · ':'';
}

function decisionPath(stages){
  const section=node('section',null,'decision-path');
  section.append(node('h4','Signal to decision'));
  const list=node('ol');
  for(const [label,value,detail] of stages){
    const step=node('li');
    step.append(node('span',label),node('strong',value),node('small',detail));
    list.append(step);
  }
  section.append(list);
  return section;
}

const costCategories={fixed:'Fixed',sends:'Messaging',rewards:'Rewards',media:'Media'};
function actionCostBar(item,max){
  const components=item.cost || item.cost_inr || {};
  const legend=Object.entries(costCategories)
    .filter(([key])=>Number(components[key])>0);
  const bar=node('div',null,'action-cost-bar');
  bar.setAttribute('role','img');
  bar.setAttribute('aria-label',legend.map(([key,label])=>`${label} ${money.format(components[key])}`).join(', ') || 'Zero estimated cost');
  for(const [key,label] of legend){
    const segment=node('span',null,`cost-segment cost-${key}`);
    segment.style.width=`${100*components[key]/max}%`;
    segment.title=`${label} · ${money.format(components[key])}`;
    bar.append(segment);
  }
  return bar;
}

function actionPreview(items,{costs=false,link}={}){
  const area=node('section',null,'action-preview');
  area.append(node('h4','Roast Republic action items'));
  const list=node('ul');
  const maxCost=Math.max(1,...items.map(item=>item.total_cost_inr ?? item.total_inr ?? 0));
  for(const item of items){
    const row=node('li');
    row.append(node('small',item.role==='default'?'First action':'Second action'),
      node('strong',`${item.action_id} · ${item.name}`));
    if(costs){
      const status={not_evaluated:'Not evaluated',needs_data:'Needs data',blocked:'Blocked',monitor:'Monitor'};
      row.append(node('small',`${money.format(item.total_cost_inr ?? item.total_inr)} · ${status[item.status] || item.status}`),
        actionCostBar(item,maxCost));
    }
    list.append(row);
  }
  area.append(list);
  if(costs && maxCost>1){
    const legend=node('div',null,'action-cost-legend');
    for(const [key,label] of Object.entries(costCategories)){
      if(!items.some(item=>(item.cost || item.cost_inr || {})[key]>0))continue;
      const chip=node('span',label,`cost-legend-key cost-${key}`);
      legend.append(chip);
    }
    area.append(legend);
  }
  if(link){
    const detail=node('a','View costs and rule checks','text-link');detail.href=link;area.append(detail);
  }
  return area;
}

function renderBrandComparison(panel,finding,comparison){
  const grid=node('div',null,'live-compare-grid');
  const rival=node('div',null,'live-compare-side');
  rival.append(node('h4',finding.brand),node('p',finding.evidence_text),
    node('small','Offer dates and eligible markets need verification.'));
  const own=node('div',null,'live-compare-side');
  own.append(node('h4','Roast Republic'),node('span','A00 · Watch · ₹0','pill'));
  const trigger=comparison.trigger;
  own.append(node('p',trigger?`Possible match ${trigger.id} · ${trigger.name}`:'No playbook trigger identified from this excerpt.'));
  if(trigger)own.append(node('small',trigger.evidence_required));
  const items=comparison.action_items || comparison.options;
  if(items.some(item=>item.status==='conditional'))own.append(node('small',`Conditional estimates · planning audience ${comparison.planning_audience.toLocaleString('en-IN')}`));
  if(items.length)own.append(actionPreview(items,{costs:true}));
  for(const option of items){
    const item=node('details');
    item.append(node('summary',`${optionRole(option.role)}${option.action_id || option.id} · ${option.name} · ${money.format(option.total_cost_inr ?? option.total_inr)}`),
      node('p',option.description),node('small',`KPI ${option.kpi} · Minimum lead time ${option.min_lead_time_hours} h`),
      node('p',option.restrictions));
    const costs=node('ul');
    for(const [label,amount] of Object.entries(option.cost || option.cost_inr))costs.append(node('li',`${label}: ${money.format(amount)}`));
    item.append(costs);
    own.append(item);
  }
  const requirements=node('details');
  const checks=node('ul');
  for(const requirement of comparison.requirements)checks.append(node('li',requirement));
  for(const rule of comparison.guardrails)checks.append(node('li',`${rule.id} · ${rule.rule}`));
  requirements.append(node('summary','What needs verification'),checks);
  own.append(requirements);
  grid.append(rival,own);
  panel.replaceChildren(grid);
}

let selectedLiveTrigger;
let latestLiveScan;
function renderLiveRanking(findings){
  const counts=totals(findings.filter(item=>item.trigger_mapping?.status==='possible_match' && item.trigger_mapping.id),
    item=>item.trigger_mapping.id);
  const highFirst=counts.sort(([a,x],[b,y])=>y-x||a.localeCompare(b));
  const rows=$('live-ranking-order').value==='low'
    ? [...highFirst].sort(([a,x],[b,y])=>x-y||a.localeCompare(b)) : highFirst;
  const summary=$('live-ranking-summary'), bars=$('live-ranking-bars'), note=$('live-ranking-note');
  summary.replaceChildren();bars.replaceChildren();
  const max=highFirst[0]?.[1] || 0;
  const min=highFirst.at(-1)?.[1] || 0;
  $('live-ranking-order').closest('label').hidden=rows.length<2;
  if(max){
    for(const [label,count] of (rows.length>1?[['Most matched',max],['Fewest matched',min]]:[])){
      const ids=highFirst.filter(([,value])=>value===count).map(([id])=>id);
      summary.append(node('div',`${label} · ${ids.join(', ')} · ${count} ${count===1?'finding':'findings'}${ids.length>1?' each':''}`,'ranking-callout'));
    }
    const colors=new Map(highFirst.map(([id],index)=>[id,rankingPalette[index%rankingPalette.length]]));
    for(const [id,count] of rows){
      const button=node('button',null,'ranking-row');
      button.type='button';button.dataset.trigger=id;
      if(rows.length===1)button.classList.add('single-live-trigger');
      button.setAttribute('aria-pressed',String(selectedLiveTrigger===id));
      button.setAttribute('aria-label',`${id}, ${count} possible live matches. Filter findings.`);
      const track=node('span',null,'ranking-track'), fill=node('span',null,'ranking-fill');
      fill.style.width=`${100*count/max}%`;fill.style.backgroundColor=colors.get(id);
      track.append(fill);
      button.append(node('strong',id));
      if(rows.length>1)button.append(track);
      button.append(node('span',`${count} ${count===1?'possible match':'possible matches'}`,'rank-signals'));
      button.onclick=()=>{
        selectedLiveTrigger=selectedLiveTrigger===id?null:id;
        renderLiveFindings(latestLiveScan);
        Array.from(bars.children).find(item=>item.dataset.trigger===id)?.focus({preventScroll:true});
      };
      bars.append(button);
    }
  }else bars.append(node('p','No possible trigger matches in this view.','muted'));
  const excluded=findings.length-highFirst.reduce((sum,[,count])=>sum+count,0);
  note.textContent=`${excluded} ${excluded===1?'finding has':'findings have'} no ranked trigger. Select a bar to filter live findings.`;
  if(selectedLiveTrigger){
    const clear=node('button',`Clear ${selectedLiveTrigger} filter`,'secondary live-ranking-clear');
    clear.type='button';
    clear.onclick=()=>{selectedLiveTrigger=null;renderLiveFindings(latestLiveScan);$('live-ranking-source').focus();};
    summary.append(clear);
  }
}
$('live-ranking-source').onchange=()=>{
  selectedLiveTrigger=null;
  if(latestLiveScan)renderLiveFindings(latestLiveScan);
};
$('live-ranking-order').onchange=()=>{if(latestLiveScan)renderLiveFindings(latestLiveScan);};

function renderLiveFindings(scan){
  const results=$('live-results'),filters=$('live-brands');
  const brands=['All brands', ...new Set([...liveBrands,...scan.findings.map(item=>item.brand)])];
  const source=$('live-ranking-source').value;
  const candidates=scan.findings.filter(item=>(selectedLiveBrand==='All brands'||item.brand===selectedLiveBrand)
    && (!source||item.source_type===source));
  const visible=selectedLiveTrigger?candidates.filter(item=>item.trigger_mapping?.id===selectedLiveTrigger):candidates;
  renderLiveRanking(candidates);
  filters.replaceChildren();
  for(const brand of brands){
    const count=brand==='All brands'?scan.findings.length:scan.findings.filter(item=>item.brand===brand).length;
    const filter=node('button',null,'live-brand-filter');
    filter.type='button';filter.dataset.brand=brand;
    filter.setAttribute('aria-pressed',String(brand===selectedLiveBrand));
    filter.append(node('span',brand),node('strong',count));
    filter.onclick=()=>{
      selectedLiveBrand=brand;selectedLiveTrigger=null;
      renderLiveFindings(scan);
      Array.from(filters.children).find(button=>button.dataset.brand===brand)?.focus({preventScroll:true});
    };
    filters.append(filter);
  }
  results.replaceChildren();
  const groups=[
    {id:'relevant',label:'Possible trigger matches',description:'Grouped by trigger. Verify the evidence before acting.',items:[]},
    {id:'non-relevant',label:'No trigger identified',description:'Available evidence did not match a supported trigger.',items:[]},
    {id:'unavailable',label:'Mapping unavailable',description:'Trigger mapping could not be loaded for these findings.',items:[]},
  ];
  for(const finding of visible){
    const mapping=finding.trigger_mapping;
    const group=mapping?.id?groups[0]:mapping?.status==='no_match'?groups[1]:groups[2];
    group.items.push(finding);
  }
  for(const group of groups){
    if(group.id==='unavailable' && !group.items.length)continue;
    const column=node('section',null,'live-relevance-group');
    column.id=`live-${group.id}`;
    const heading=node('h3',group.label);
    heading.append(node('span',group.items.length,'relevance-count'));
    column.append(heading,node('p',group.description,'muted'));
    if(group.id==='relevant'){
      for(const [id,count] of totals(group.items,item=>item.trigger_mapping.id)){
        const cluster=group.items.filter(item=>item.trigger_mapping.id===id);
        const box=node('article',null,'live-trigger-cluster');
        box.append(node('h4',`${id} · ${cluster[0].trigger_mapping.name}`),
          node('p',`${count} findings · ${[...new Set(cluster.map(item=>item.brand))].join(', ')}`,'muted'));
        box.append(renderLiveCard(cluster[0]));
        if(cluster.length>1){
          const rest=node('details',null,'live-cluster-more');
          rest.append(node('summary',`View ${cluster.length-1} more ${id} findings`));
          for(const finding of cluster.slice(1))rest.append(renderLiveCard(finding,false));
          box.append(rest);
        }
        column.append(box);
      }
    }else{
      for(const finding of group.items)column.append(renderLiveCard(finding));
    }
    if(!group.items.length)column.append(node('p','No findings in this group for the current filters.','live-group-empty'));
    results.append(column);
  }
}

let liveComparisonRequest;
let liveComparisonOrigin;
$('close-live-comparison').onclick=()=>{
  liveComparisonRequest?.abort();
  liveComparisonRequest=null;
  $('live-comparison-panel').hidden=true;
  if(liveComparisonOrigin?.isConnected)liveComparisonOrigin.focus();
};
async function openLiveComparison(finding,button){
  const panel=$('live-comparison-panel'), body=$('live-comparison-body'), title=$('live-comparison-title');
  liveComparisonRequest?.abort();
  const controller=new AbortController();
  liveComparisonRequest=controller;
  liveComparisonOrigin=button;
  title.textContent=`${finding.details?.product_title || finding.brand} · Roast Republic comparison`;
  panel.hidden=false;
  body.replaceChildren(node('p','Loading workbook action options…'));
  title.focus({preventScroll:true});
  panel.scrollIntoView({block:'start'});
  try{
    const audience=$('audience').valueAsNumber || 1000;
    const url=`/api/live-watch/${encodeURIComponent(finding.signal_id)}/comparison?audience=${audience}`;
    const response=await fetch(url,{signal:controller.signal});
    const data=await response.json();
    if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:`Comparison failed (HTTP ${response.status}).`);
    if(liveComparisonRequest===controller)renderBrandComparison(body,finding,data);
  }catch(error){
    if(liveComparisonRequest===controller && error.name!=='AbortError')body.replaceChildren(node('p',error.message));
  }finally{
    if(liveComparisonRequest===controller)liveComparisonRequest=null;
  }
}
function renderLiveCard(finding, showActions=true){
  const card=node('article',null,'live-card');
  const sourceLink=node('a','View source','text-link');
  sourceLink.href=finding.evidence_url;sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';
  const title=finding.details?.product_title || finding.brand;
  const mapping=finding.trigger_mapping;
  const badges=node('div',null,'decision-badges');
  badges.append(node('span',finding.brand,'pill'));
  badges.append(node('span',mapping?.id?`${mapping.id} · Possible match`:
    mapping?'No supported trigger':'Mapping unavailable','trigger-badge'));
  card.append(badges,node('h3',title),
    node('small',`${finding.source} · ${finding.source_type.replaceAll('_',' ')}`),
    node('p',finding.evidence_text),
    node('small',finding.text_kind==='generated_summary'?'Product listing · terms unverified':'Source excerpt · terms unverified'));
  if(mapping?.id){
    card.append(signalInsight({
      headline:`${mapping.id} · ${mapping.name}`,
      summary:`${mapping.basis} Watch until offer dates, markets, and evidence tier are verified.`,
    }));
    if(showActions && finding.action_preview?.length)card.append(actionPreview(finding.action_preview));
  }
  if(finding.details?.variants?.length){
    const variants=node('details');
    const list=node('ul');
    for(const variant of finding.details.variants){
      list.append(node('li',`${variant.variant_title} · ${money.format(Number(variant.listed_price))} (listed comparison ${money.format(Number(variant.compare_at_price))})`));
    }
    variants.append(node('summary',`View ${finding.details.variants.length} discounted variants`),list);
    card.append(variants);
  }
  const compare=node('button','Compare with Roast Republic','secondary live-compare-button');
  compare.type='button';
  compare.setAttribute('aria-controls','live-comparison-panel');
  compare.onclick=()=>openLiveComparison(finding,compare);
  card.append(sourceLink,compare);
  return card;
}

function showLiveScan(scan){
  latestLiveScan=scan;selectedLiveTrigger=null;
  liveComparisonRequest?.abort();
  liveComparisonRequest=null;
  $('live-comparison-panel').hidden=true;
  const unavailable=scan.sources.filter(source=>source.status==='unavailable').length;
  const timestamp=scan.captured_at
    ? new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(scan.captured_at))+' IST'
    : '';
  $('live-status').textContent=`${scan.findings.length} findings · ${unavailable} of ${scan.sources.length} sources unavailable${timestamp?' · '+timestamp:''}`;
  $('live-sources').replaceChildren(...scan.sources.map(source=>node('li',
    `${source.brand} · ${source.source} · ${source.status==='ok'?`${source.count} matches`:'Unavailable'}`)));
  $('live-diagnostics').hidden=false;
  renderLiveFindings(scan);
}

let scanRequested=false;
async function scanLiveSources(){
  const button=$('live-fetch'), status=$('live-status');
  if(button.disabled)return;
  scanRequested=true;
  button.disabled=true;
  status.textContent='Scanning public sources…';
  try{
    const response=await fetch('/api/live-watch',{method:'POST'});
    if(!response.ok)throw new Error(`Scan failed (HTTP ${response.status}).`);
    showLiveScan(await response.json());
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
}
$('live-fetch').onclick=scanLiveSources;
async function restoreLiveScan(){
  const status=$('live-status');
  status.textContent='Loading latest live findings and action items…';
  try{
    const response=await fetch('/api/live-watch/latest',{cache:'no-store'});
    if(scanRequested)return;
    if(response.status===404){
      await scanLiveSources();
      return;
    }
    if(!response.ok)throw new Error(`Could not load the latest scan (HTTP ${response.status}).`);
    const scan=await response.json();
    if(!scanRequested)showLiveScan(scan);
  }catch(error){
    if(!scanRequested)status.textContent=error.message;
  }
}
if(pageName==='live')restoreLiveScan();

let manualRecords=[];
let manualSelected;
let manualRequest;
function drawManualList(){
  const list=$('manual-list');list.replaceChildren();
  for(const signal of manualRecords){
    const button=node('button',null,'offer');button.type='button';
    button.setAttribute('aria-current',String(signal.signal_id===manualSelected));
    const label=signal.provenance==='simulated'?'Simulated':'Source-backed';
    button.append(node('strong',signal.title),node('small',`${label} · ${signal.analyzed?'Analyzed':'Saved, awaiting analysis'}`));
    button.onclick=()=>openManualSignal(signal.signal_id);
    list.append(button);
  }
  if(!list.children.length)list.append(node('p','No manual signals saved yet.','muted'));
}

function showManualSignal(signal){
  const detail=$('manual-detail');detail.replaceChildren();
  detail.append(node('span',signal.provenance==='simulated'?'Simulated':'Source-backed · verification pending','pill'),
    node('h3',signal.title),node('p',signal.description),node('small',`Source: ${signal.source_name}`),
    node('h4','Evidence excerpt'),node('p',signal.evidence_excerpt));
  if(signal.source_url){
    const link=node('a','Open evidence source','text-link');
    link.href=signal.source_url;link.target='_blank';link.rel='noopener noreferrer';detail.append(link);
  }
  const form=node('form',null,'manual-analyze');
  const dateField=reviewField('Analysis date (07:00 IST)','as_of',{type:'date',required:true});
  dateField.querySelector('input').value=signal.analysis?.as_of?.slice(0,10) || observationDay(new Date());
  const audienceField=reviewField('Planning audience','audience',{type:'number',min:1,max:1200000,step:1,required:true});
  audienceField.querySelector('input').value=$('audience').value || 1000;
  const analyze=node('button','Analyze signal','secondary');analyze.type='submit';
  const status=node('p');status.setAttribute('role','status');
  form.append(dateField,audienceField,analyze,status);detail.append(form);
  const result=node('div');detail.append(result);
  function showAnalysis(event){
    result.replaceChildren();
    const trigger=event.decision.trigger_id;
    result.append(node('h4','Analysis result'),node('span',`${event.decision.action_id} · ${outcomeLabel(event.decision)}`,'pill'),
      node('p',trigger==='UNMATCHED'?'No supported trigger identified':`Possible match · ${trigger}`),
      node('p',event.trigger_basis,'muted'),node('p',event.decision.justification));
    if(event.insight)result.append(signalInsight(event.insight));
    if(event.reasoning)result.append(reasoningNote(event.reasoning));
    if(event.action_items.length)result.append(actionPreview(event.action_items,{costs:true}));
    attachReview(result,event);
  }
  if(signal.analysis)showAnalysis(signal.analysis);
  form.onsubmit=async event=>{
    event.preventDefault();analyze.disabled=true;status.textContent='Analyzing saved evidence…';
    const data=new FormData(form);
    try{
      const analysis=await reviewRequest(`/api/manual-signals/${signal.signal_id}/analyze`,{
        as_of:`${data.get('as_of')}T07:00:00+05:30`,planning_audience:Number(data.get('audience')),
      });
      if(!detail.contains(form))return;
      status.textContent='Analysis saved.';
      showAnalysis(analysis);
      manualRecords=manualRecords.map(item=>item.signal_id===signal.signal_id?{...item,analyzed:true}:item);
      drawManualList();
    }catch(error){status.textContent=error.message;}
    finally{analyze.disabled=false;}
  };
}

async function openManualSignal(id){
  manualSelected=id;drawManualList();
  const request={};manualRequest=request;
  const detail=$('manual-detail');
  detail.replaceChildren(node('p','Loading signal…'));
  try{
    const signal=await reviewRequest(`/api/manual-signals/${encodeURIComponent(id)}`);
    if(manualRequest===request)showManualSignal(signal);
  }catch(error){if(manualRequest===request)detail.replaceChildren(node('p',error.message));}
}

async function loadManualSignals(){
  const status=$('manual-status');
  status.textContent='Loading saved signals…';
  try{
    const data=await reviewRequest('/api/manual-signals');
    manualRecords=data.signals;drawManualList();
    status.textContent='';
    if(manualRecords.length)await openManualSignal(manualRecords[0].signal_id);
  }catch(error){status.textContent=error.message;}
}

$('open-manual-form').onclick=()=>{
  const form=$('manual-form');form.hidden=!form.hidden;
  $('open-manual-form').setAttribute('aria-expanded',String(!form.hidden));
  if(!form.hidden)form.elements.title.focus();
};
$('manual-form').onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget,button=form.querySelector('button'),status=$('manual-status');
  button.disabled=true;status.textContent='Saving signal…';
  const payload=Object.fromEntries(new FormData(form));
  for(const key of ['offer_start','offer_end'])if(!payload[key])payload[key]=null;
  try{
    const saved=await reviewRequest('/api/manual-signals',payload);
    manualRecords=[saved,...manualRecords];form.reset();form.hidden=true;
    $('open-manual-form').setAttribute('aria-expanded','false');
    status.textContent='Signal saved. Select Analyze signal when you are ready.';
    await openManualSignal(saved.signal_id);
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
};
if(pageName==='signals')loadManualSignals();


function culturalCountdown(event, scenarioTime){
  const countdown=node('div',null,'cultural-countdown');
  if(event.days_remaining>0){
    const calendarDays=event.days_remaining;
    const hours=event.hours_until_event_date;
    const duration=`${Math.floor(hours/24)}d ${hours%24}h`;
    countdown.append(node('strong',`${calendarDays} calendar ${calendarDays===1?'day':'days'} away`),
      node('small',`${duration} until the start of the calendar date, from ${scenarioTime} IST. Event start time unspecified.`));
  }else{
    countdown.append(node('strong',event.days_remaining===0?'Starts today':'Within event date range'),
      node('small','Event start time unspecified.'));
  }
  return countdown;
}

function culturalGuardrailPanel(checks){
  const panel=node('section',null,'cultural-guardrails');
  panel.append(node('h4','Guardrail Check'));
  for(const check of checks){
    const blocked=check.status==='blocked';
    const row=node('details',null,`cultural-guardrail ${blocked?'is-blocked':'is-pending'}`);
    row.open=true;
    row.append(node('summary',`${check.id} · ${blocked?'Blocked':'Needs verification'}`),
      node('p',check.reason));
    if(check.rule && !blocked){
      const rule=node('details');
      rule.append(node('summary','View workbook rule'),node('p',check.rule));
      row.append(rule);
    }
    panel.append(row);
  }
  return panel;
}

function culturalCard(event, scenarioTime){
  const card=node('article',null,'chart cultural-card');
  const labels=node('div',null,'decision-badges');
  labels.append(node('span',event.status==='restricted'?'Restricted · A00':'Watch · A00','pill'));
  if(event.trigger)labels.append(node('span',`${event.trigger.id} · Candidate`,'trigger-badge'));
  card.append(labels,node('h3',event.name),node('p',event.start===event.end?dayLabel(event.start):
    `${dayLabel(event.start)} to ${dayLabel(event.end)}`),culturalCountdown(event,scenarioTime));
  const markets=event.markets.length?event.markets.join(', '):event.audience && event.audience!=='n/a'?
    `Workbook audience: ${event.audience}`:'Markets unspecified';
  card.append(node('small',markets));
  if(event.provenance==='workbook_calendar'){
    card.append(node('small',`Workbook calendar · ${event.source.sheet}, row ${event.source.row} · ${event.calendar_status}`));
  }else{
    const link=node('a','Supplied reference · unverified','text-link');link.href=event.source.url;
    link.target='_blank';link.rel='noopener noreferrer';card.append(link);
  }
  const overlap={
    related_mentions:'Related competitor mentions · confirm dates and markets',
    none_observed:'No related mentions in the saved scan',
    scan_unavailable:'No usable Live Watch scan available',
  };
  card.append(node('p',overlap[event.overlap_status],'cultural-overlap'));
  if(event.related_findings.length){
    const details=node('details'),list=node('ul');
    details.append(node('summary','View related competitor evidence'));
    for(const finding of event.related_findings){
      const link=node('a',`${finding.brand} · ${finding.evidence_text}`,'text-link');
      link.href=finding.evidence_url;link.target='_blank';link.rel='noopener noreferrer';
      const row=node('li');row.append(link);list.append(row);
    }
    details.append(list);card.append(details);
  }
  if(event.guardrails?.length)card.append(culturalGuardrailPanel(event.guardrails));
  if(event.action_items.length)card.append(actionPreview(event.action_items,{costs:true}));
  const checks=node('ul',null,'cultural-checks');
  for(const check of event.checks)checks.append(node('li',check));
  if(checks.children.length)card.append(checks);
  return card;
}

let culturalRequest;
async function loadCulturalEvents(){
  const status=$('cultural-status'),market=$('cultural-market'),button=$('cultural-filters').querySelector('button');
  culturalRequest?.abort();
  const controller=new AbortController();culturalRequest=controller;
  const selectedMarket=market.value;
  const params=new URLSearchParams({as_of:$('cultural-day').value,days:$('cultural-days').value,
    market:selectedMarket,audience:$('cultural-audience').value});
  status.textContent='Loading cultural events…';button.disabled=true;
  try{
    const response=await fetch(`/api/cultural-events?${params}`,{signal:controller.signal});
    if(!response.ok)throw new Error(`Cultural events could not load (HTTP ${response.status}).`);
    const data=await response.json();
    if(culturalRequest!==controller)return;
    market.replaceChildren(new Option('All markets',''),...data.markets.map(name=>new Option(name,name)));
    market.value=selectedMarket;
    $('cultural-events').replaceChildren(...data.events.map(event=>culturalCard(event,data.scenario_time_ist)));
    const stamp=data.scan_at?new Date(data.scan_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST':'No saved scan';
    status.textContent=`${data.events.length} events · Competitor evidence: ${stamp}`;
    if(!data.events.length)$('cultural-events').append(node('p','No events for these filters.','muted'));
  }catch(error){
    if(error.name!=='AbortError' && culturalRequest===controller)status.textContent=error.message;
  }finally{
    if(culturalRequest===controller)button.disabled=false;
  }
}
$('cultural-filters').onsubmit=event=>{event.preventDefault();loadCulturalEvents();};
if(pageName==='cultural'){
  $('cultural-day').value=$('day').value;
  $('cultural-audience').value=$('audience').value;
  loadCulturalEvents();
}
