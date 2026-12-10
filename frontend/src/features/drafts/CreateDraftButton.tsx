import { FilePlus2, FileText } from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import type { DecisionResult } from '../decision/engine';
import { addDraft, useDrafts } from './draftStore';
import { createDraft, draftEligibility } from './logic/createDraft';
import type { DraftInputs } from './useDraftInputs';
import styles from './Drafts.module.css';

/** Creates a draft from an eligible recommendation. Opens the existing one instead of making a duplicate. */
export function CreateDraftButton({ result, inputs }: { result: DecisionResult; inputs: Pick<DraftInputs, 'data' | 'templates'> }) {
  const navigate = useNavigate();
  const { drafts } = useDrafts();
  const el = draftEligibility(result);
  const existing = drafts.find(d => d.offerId === result.facts.offer.id && d.actionId === result.recommended?.action.id);
  if (!el.eligible) return <p className={styles.muted}>No draft: {el.reason}</p>;
  if (existing) return <Link className={styles.btn} to={`/drafts/${existing.id}`}><FileText size={15} aria-hidden /> Open draft {existing.id}</Link>;
  return (
    <button type="button" className={styles.btnPrimary} onClick={() => {
      const d = addDraft((ids, role) => createDraft(result, inputs.data, inputs.templates, ids, role));
      if (d) navigate(`/drafts/${d.id}`);
    }}><FilePlus2 size={15} aria-hidden /> Create draft from this recommendation</button>
  );
}
