import { Check, MinusCircle, RotateCcw } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { JOURNEY_STEPS, useJourney, type StepId } from './journey';
import { resetDemo } from './reset';
import styles from './Demo.module.css';

function target(id: StepId, offerId: string | null): string {
  const o = offerId ?? '';
  switch (id) {
    case 'overview': return '/overview';
    case 'signals': return o ? `/signals?q=${o}` : '/signals';
    case 'details': return o ? `/signals/${o}` : '/signals';
    case 'analyse': case 'studio': case 'constraints': case 'recommendation': return o ? `/decision-studio/${o}` : '/decision-studio';
    default: return '/history';
  }
}

/** Where the user is in the guided journey, and the demo reset. Marks come from real actions on the pages. */
export function JourneyBar() {
  const j = useJourney();
  const navigate = useNavigate();
  const offerId = j.scenario?.offerId ?? null;
  const visibleSteps = JOURNEY_STEPS.filter(step => !['draft', 'approval', 'feedback'].includes(step.id));
  const next = visibleSteps.find(s => !j.done.includes(s.id) && !j.skipped.includes(s.id));
  return (
    <nav className={styles.bar} aria-label="Demo journey">
      <span className={styles.title}>Demo journey</span>
      {j.scenario && <span className={styles.scn} title="Chosen scenario">{j.scenario.label}: {j.scenario.offerId}</span>}
      <ol className={styles.steps}>
        {visibleSteps.map((s, i) => {
          const done = j.done.includes(s.id), skipped = j.skipped.includes(s.id);
          return (
            <li key={s.id}>
              <Link to={target(s.id, offerId)} className={`${styles.step} ${done ? styles.done : ''} ${skipped ? styles.skipped : ''} ${next?.id === s.id ? styles.next : ''}`}
                title={skipped ? `${s.label}: skipped` : done ? `${s.label}: done` : next?.id === s.id ? `${s.label}: next` : s.label}
                aria-label={`Step ${i + 1}, ${s.label}${done ? ', done' : skipped ? ', skipped' : ''}`}>
                <span className={styles.num}>{done ? <Check size={11} aria-hidden /> : skipped ? <MinusCircle size={11} aria-hidden /> : i + 1}</span>
                <span className={styles.lbl}>{s.short}</span>
              </Link>
            </li>
          );
        })}
      </ol>
      <button type="button" className={styles.reset} onClick={() => {
        if (window.confirm('Reset the demo? This deletes every draft, logged decision, feedback record and journey mark in this browser, and returns to the original mock state.')) { resetDemo(); navigate('/overview'); }
      }}><RotateCcw size={13} aria-hidden /> Reset demo</button>
    </nav>
  );
}
