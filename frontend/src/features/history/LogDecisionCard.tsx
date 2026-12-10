import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, StatusBadge } from '../../components/ui';
import type { DecisionResult } from '../decision/engine';
import { useDrafts } from '../drafts/draftStore';
import { CHOICE_LABEL, logDecision, useDecisionLog, type LoggedChoice } from './decisionLog';
import styles from './History.module.css';

/**
 * Lets the reviewer record a decision that does not become a draft: accept Hold / Monitor,
 * or choose Do Nothing (A00) over a recommendation. A00 is always a valid choice.
 */
export function LogDecisionCard({ result }: { result: DecisionResult }) {
  const { role } = useDrafts();
  const { entries } = useDecisionLog();
  const [note, setNote] = useState('');
  const hold = result.outcome.kind === 'hold_monitor';
  const choice: LoggedChoice = hold ? 'hold_monitor' : 'do_nothing_instead';
  const offer = result.facts.offer;
  const existing = entries.find(e => e.offerId === offer.id && e.choice === choice);
  return (
    <Card title={hold ? 'Record the Hold / Monitor decision' : 'Choose Do Nothing (A00) instead'}
      subtitle={hold ? 'No action is recommended. Log that the reviewer accepts holding.' : 'A00 is always valid. Use it if the reviewer decides not to act on this recommendation.'}>
      {existing ? (
        <p><StatusBadge tone="ok">Logged as {existing.id}</StatusBadge> <Link to="/history">Open decision history</Link>.</p>
      ) : (
        <form className={styles.logRow} onSubmit={e => {
          e.preventDefault();
          logDecision({ offerId: offer.id, competitorName: offer.brandName, signalSummary: offer.summary ?? '', engineOutcome: result.outcome.kind, engineActionId: result.recommended?.action.id ?? null, choice, note, role });
          setNote('');
        }}>
          <label>Reviewer note (optional)<textarea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder={hold ? `Why hold? ${result.outcome.reviewDate ? `Review from ${result.outcome.reviewDate}.` : ''}` : 'Why not act?'} /></label>
          <div><button type="submit" className={styles.btn}>{CHOICE_LABEL[choice]}: log decision</button> <span className={styles.muted}>Acting as {role}. Nothing is sent.</span></div>
        </form>
      )}
    </Card>
  );
}
