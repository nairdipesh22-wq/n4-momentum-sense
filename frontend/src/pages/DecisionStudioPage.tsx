import { useEffect, useMemo, useRef, useState } from 'react';
import { markStep } from '../features/demo/journey';
import { LogDecisionCard } from '../features/history/LogDecisionCard';
import { useParams } from 'react-router-dom';
import { Card, DataState, EmptyState, PageHeader } from '../components/ui';
import { ConstraintCheckList } from '../features/decision/ConstraintCheckList';
import {
  AlternativesCard, ApprovalCard, AssumptionsCard, AudienceCard, BenchmarkCard, ConfidenceCard, CostCard, RelevanceCard, SignalCard, StepsCard, TriggerMatchCard,
} from '../features/decision/DecisionCards';
import { EngineNotice, RecommendationSummary } from '../features/decision/RecommendationSummary';
import { SignalPicker } from '../features/decision/SignalPicker';
import { analyseOffer, type DecisionResult } from '../features/decision/engine';
import { useDraftInputs, type DraftInputs } from '../features/drafts/useDraftInputs';
import styles from './DecisionStudioPage.module.css';

function Analysis({ result }: { result: DecisionResult }) {
  const initial = result.recommended?.action.id ?? result.candidates[0]?.action.id ?? 'A00';
  const [picked, setPicked] = useState<string | null>(null);
  const checksRef = useRef<HTMLDivElement>(null);
  useEffect(() => { markStep('studio'); markStep('recommendation'); }, []);
  // The constraint step counts as done once the checks have actually been scrolled into view.
  useEffect(() => {
    const el = checksRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { markStep('constraints'); return; }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { markStep('constraints'); io.disconnect(); } });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const all = [result.doNothing, ...result.candidates];
  const sel = all.find(c => c.action.id === (picked ?? initial)) ?? result.doNothing;
  const isA00 = sel.action.id === 'A00';
  return (
    <div className={styles.stack}>
      <EngineNotice result={result} />
      <SignalCard result={result} />
      <RecommendationSummary result={result} />
      <div className={styles.two}>
        <TriggerMatchCard result={result} />
        <RelevanceCard result={result} />
      </div>
      <AlternativesCard result={result} selectedId={sel.action.id} onSelect={setPicked} />
      {isA00 ? (
        <Card title="A00 Do Nothing">
          <p>{sel.action.name} is always a valid outcome. No audience is contacted and no money is spent. {result.outcome.kind === 'hold_monitor' ? 'This is the current outcome for this signal.' : 'Choose it if the reviewer decides not to act.'}</p>
        </Card>
      ) : (
        <>
          <div className={styles.two}>
            <AudienceCard c={sel} />
            <CostCard c={sel} />
          </div>
          <div className={styles.two}>
            <BenchmarkCard c={sel} />
            <ApprovalCard c={sel} />
          </div>
        </>
      )}
      <div ref={checksRef}>
      <Card title={`Constraint validation for ${sel.action.id} ${sel.action.name}`} subtitle={`${sel.counts.pass} pass, ${sel.counts.fail} fail, ${sel.counts.manual} manual review, ${sel.counts.na} not applicable. Any rule that cannot be evaluated reliably is Manual Review, never a silent pass.`}>
        <ConstraintCheckList checks={sel.checks} />
      </Card>
      </div>
      <LogDecisionCard result={result} />
      <div className={styles.two}>
        <ConfidenceCard result={result} />
        <AssumptionsCard result={result} />
      </div>
      <StepsCard result={result} />
    </div>
  );
}

function Studio({ inputs, offerId }: { inputs: DraftInputs; offerId: string | undefined }) {
  const data = inputs.data;
  const result = useMemo(() => (offerId ? analyseOffer(offerId, data) : null), [data, offerId]);
  return (
    <div className={styles.layout}>
      <SignalPicker offers={data.offers.offers} selectedId={offerId} />
      <div>
        {!offerId && <EmptyState title="Choose a signal">Select a competitor signal on the left to run the decision workflow.</EmptyState>}
        {offerId && !result && <EmptyState title={`Signal ${offerId} not found`}>Pick one from the list.</EmptyState>}
        {result && <Analysis key={result.facts.offer.id} result={result} />}
      </div>
    </div>
  );
}

export function DecisionStudioPage() {
  const state = useDraftInputs();
  const { offerId } = useParams();
  return (
    <>
      <PageHeader stage="Decide" title="Decision Studio" description="Analyse a signal with transparent rules: trigger, evidence, relevance, audience, cost, guardrails and approval. Demo logic, not AI." />
      <DataState state={state}>{inputs => <Studio inputs={inputs} offerId={offerId} />}</DataState>
    </>
  );
}
