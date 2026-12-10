import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, DataState, StatusBadge, type BadgeTone } from '../../components/ui';
import { analyseOffer, type DecisionResult } from '../decision/engine';
import { useDecisionData } from '../decision/useDecisionData';
import { startScenario } from './journey';
import { chooseScenarios } from './scenarios';
import styles from './Demo.module.css';

const TONE: Record<string, BadgeTone> = { allowed: 'ok', hold_guardrail: 'risk', hold_timing: 'warn' };

/** Scenarios picked from engine output for the supplied data. The pick is recomputed, not hard-coded. */
export function DemoScenarios() {
  const state = useDecisionData();
  const navigate = useNavigate();
  return (
    <Card title="Guided demo" subtitle="Follow one signal from Overview to Decision History. The scenarios below are chosen from the supplied data by what the rules actually allow.">
      <DataState state={state}>
        {data => <Inner data={data} onStart={(offerId, key, label) => { startScenario({ offerId, key, label }); navigate(`/signals?q=${offerId}`); }} />}
      </DataState>
    </Card>
  );
}

function Inner({ data, onStart }: { data: NonNullable<Parameters<typeof analyseOffer>[1]>; onStart: (offerId: string, key: string, label: string) => void }) {
  const scenarios = useMemo(() => chooseScenarios(data.offers.offers.map(o => analyseOffer(o.id, data)).filter((r): r is DecisionResult => !!r)), [data]);
  return (
    <>
      <div className={styles.scnGrid}>
        {scenarios.map(s => (
          <article key={s.key} className={styles.scnCard}>
            <StatusBadge tone={TONE[s.key]}>{s.result.outcome.kind === 'hold_monitor' ? 'Hold / Monitor' : 'Recommend'}</StatusBadge>
            <h3>{s.label}: signal {s.offerId}</h3>
            <p>{s.blurb}</p>
            <ul>{s.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul>
            <button type="button" className={styles.start} onClick={() => onStart(s.offerId, s.key, s.label)}>Start this scenario</button>
          </article>
        ))}
      </div>
      <p className={styles.note}>Scenario picks are recomputed from the fixtures each time. Nothing is sent. Use "Reset demo" in the bar above to return to the original mock state.</p>
    </>
  );
}
