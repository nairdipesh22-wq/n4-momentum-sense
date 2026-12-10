import { draftStore } from '../drafts/draftStore';
import { feedbackStore } from '../learning/feedback';
import { decisionLogStore } from '../history/decisionLog';
import { journeyStore } from './journey';

/** Return the app to its original mock state: drop every draft, decision, feedback record and journey mark. */
export function resetDemo(): void {
  draftStore.reset();
  decisionLogStore.reset();
  feedbackStore.reset();
  journeyStore.reset();
}

export const STORAGE_KEYS = ['momentum-sense.drafts.v1', 'momentum-sense.decisions.v1', 'momentum-sense.feedback.v1', 'momentum-sense.journey.v1'];
