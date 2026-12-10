import type { RuleCheck } from '../../decision/engine';
import type { ApprovalStepState, Draft, DraftEvent, DraftEventType } from '../types';
import { CREATOR_ROLE, roleById, spendRankOf } from './roles';

/**
 * Draft workflow rules. Pure functions: they return a new draft and never mutate the old one.
 * Nothing here sends or publishes anything. "Approved" only records that people signed off.
 */

export const STATUS_LABEL: Record<Draft['status'], string> = {
  draft: 'Draft', pending_approval: 'Pending approval', approved: 'Approved (not sent)', rejected: 'Rejected',
};

export interface Gate { allowed: boolean; reasons: string[] }

export const canEdit = (d: Draft): boolean => d.status === 'draft';

/** Submission needs: no failing brand check, no failing engine rule, and an acknowledgement of Manual Review items. */
export function submitGate(d: Draft, checks: RuleCheck[], acknowledged: boolean): Gate {
  const reasons: string[] = [];
  if (d.status !== 'draft') reasons.push('Only a draft can be submitted.');
  const fails = checks.filter(c => c.status === 'fail');
  if (fails.length) reasons.push(`Fix ${fails.length} failing brand check${fails.length > 1 ? 's' : ''}: ${fails.map(f => f.ruleId).join(', ')}.`);
  if (d.snapshot.failRuleIds.length) reasons.push(`The recommendation has failing guardrails: ${d.snapshot.failRuleIds.join(', ')}.`);
  if (d.steps.length === 0) reasons.push('No approval path is defined for this draft.');
  const manual = checks.filter(c => c.status === 'manual').length + d.snapshot.manualRuleIds.length;
  if (manual > 0 && !acknowledged) reasons.push(`Confirm that the ${manual} Manual Review item${manual > 1 ? 's' : ''} have been looked at.`);
  return { allowed: reasons.length === 0, reasons };
}

/** Can this role record a decision on this step? Higher spend roles may approve lower spend tiers. */
export function decisionGate(d: Draft, step: ApprovalStepState, roleId: string): Gate {
  const role = roleById(roleId);
  if (d.status !== 'pending_approval') return { allowed: false, reasons: ['The draft is not pending approval.'] };
  if (step.decision) return { allowed: false, reasons: [`Already ${step.decision.outcome}.`] };
  if (roleId === CREATOR_ROLE || d.creatorRole === roleId) return { allowed: false, reasons: ['The author cannot approve their own draft.'] };
  if (step.kind === 'spend') {
    const need = spendRankOf(step.approver);
    if (role.spendRank === 0 || role.spendRank < need) return { allowed: false, reasons: [`Needs ${step.approver} or a higher spend approver.`] };
    return { allowed: true, reasons: [] };
  }
  if (role.match?.test(step.approver)) return { allowed: true, reasons: [] };
  return { allowed: false, reasons: [`Needs ${step.approver}.`] };
}

const ev = (seq: number, type: DraftEventType, role: string, note: string): DraftEvent => ({ seq, type, role, note });

export function submit(d: Draft, role: string, acknowledged: boolean, seq: number): Draft {
  return { ...d, status: 'pending_approval', manualAcknowledged: acknowledged, events: [...d.events, ev(seq, 'submitted', role, 'Submitted for approval. Steps: ' + d.steps.map(s => s.name).join(', ') + '.')] };
}

export function withdraw(d: Draft, role: string, seq: number): Draft {
  return { ...d, status: 'draft', steps: d.steps.map(s => ({ ...s, decision: null })), events: [...d.events, ev(seq, 'withdrawn', role, 'Withdrawn to draft. Earlier decisions are cleared.')] };
}

/** After a rejection the author can reopen the draft. Decisions are cleared and the version number goes up. */
export function revise(d: Draft, role: string, seq: number): Draft {
  return { ...d, version: d.version + 1, status: 'draft', manualAcknowledged: false, steps: d.steps.map(s => ({ ...s, decision: null })), events: [...d.events, ev(seq, 'revised', role, `Reopened as version ${d.version + 1}.`)] };
}

export function decide(d: Draft, stepKey: string, role: string, outcome: 'approved' | 'rejected', comment: string, seq: number): Draft {
  const step = d.steps.find(s => s.key === stepKey);
  if (!step || !decisionGate(d, step, role).allowed) return d;
  if (outcome === 'rejected' && !comment.trim()) return d;
  const steps = d.steps.map(s => (s.key === stepKey ? { ...s, decision: { outcome, byRole: role, comment: comment.trim(), seq } } : s));
  const events = [...d.events, ev(seq, outcome === 'approved' ? 'step_approved' : 'step_rejected', role, `${step.name}: ${outcome}${comment.trim() ? `. ${comment.trim()}` : ''}`)];
  if (outcome === 'rejected') return { ...d, steps, status: 'rejected', events };
  if (steps.every(s => s.decision?.outcome === 'approved')) {
    // One event per action, so event numbers stay unique.
    const last = ev(seq, 'fully_approved', role, `${step.name}: approved${comment.trim() ? `. ${comment.trim()}` : ''}. All required approvals are recorded. The draft stays unsent: this tool cannot send or publish.`);
    return { ...d, steps, status: 'approved', events: [...d.events, last] };
  }
  return { ...d, steps, events };
}

export function applyEdit(d: Draft, patch: Pick<Draft, 'title' | 'description' | 'copy'>, role: string, seq: number): Draft {
  if (!canEdit(d)) return d;
  const changed = patch.title !== d.title || patch.description !== d.description || patch.copy.some((b, i) => b.text !== d.copy[i]?.text);
  if (!changed) return d;
  const copy = patch.copy.map((b, i) => ({ ...b, edited: b.edited || b.text !== d.copy[i]?.text }));
  return { ...d, ...patch, copy, manualAcknowledged: false, events: [...d.events, ev(seq, 'edited', role, 'Draft edited and saved.')] };
}
