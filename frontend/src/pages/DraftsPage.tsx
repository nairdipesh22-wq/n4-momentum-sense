import { useParams } from 'react-router-dom';
import { DataState, EmptyState, PageHeader } from '../components/ui';
import { DraftDetail } from '../features/drafts/DraftDetail';
import { DraftsRail } from '../features/drafts/DraftsRail';
import { EligibleRecommendations } from '../features/drafts/EligibleRecommendations';
import { RoleSwitcher } from '../features/drafts/RoleSwitcher';
import { useDrafts } from '../features/drafts/draftStore';
import { useDraftInputs } from '../features/drafts/useDraftInputs';
import styles from '../features/drafts/Drafts.module.css';

export function DraftsPage() {
  const state = useDraftInputs();
  const { draftId } = useParams();
  const { drafts, role } = useDrafts();
  const draft = drafts.find(d => d.id === draftId);
  return (
    <>
      <PageHeader stage="Act · Local demo" title="Drafts and approvals"
        description="Use sample recommendations to draft copy, check brand guidelines and simulate approval. Drafts are stored in this browser."
        actions={<RoleSwitcher role={role} />} />
      <DataState state={state}>
        {inputs => (
          <div className={styles.layout}>
            <DraftsRail drafts={drafts} selectedId={draftId} />
            <div className={styles.stack}>
              {draftId && !draft && <EmptyState title={`Draft ${draftId} not found`}>Drafts are stored in this browser only. Pick one from the list or create a new one below.</EmptyState>}
              {draft && <DraftDetail key={`${draft.id}-${draft.version}-${draft.events.length}`} draft={draft} role={role} inputs={inputs} />}
              {!draft && <EligibleRecommendations inputs={inputs} />}
              {draft && <p className={styles.muted}>Drafts live in this browser (localStorage) as a demo. They are not shared and not sent anywhere.</p>}
            </div>
          </div>
        )}
      </DataState>
    </>
  );
}
