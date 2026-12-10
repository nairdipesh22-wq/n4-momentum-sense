import type { Action } from '../../../types';
import { CULTURAL_REVIEW_WORKING_DAYS } from './config';
import { usesPromoMessaging } from './window';
import type { ApprovalPath, ApprovalStep, CostEstimate, DecisionData, SignalFacts } from './types';

/** Required approvers. Spend tier from the approval matrix (R01) on the estimated cost, plus special approvers from the matrix. */
export function approvalPath(action: Action, cost: CostEstimate, f: SignalFacts, data: DecisionData): ApprovalPath {
  const matrix = data.approvals.approvalMatrix;
  const tiers = matrix.filter(a => a.kind === 'spend_tier');
  const tierOf = (v: number) => tiers.find(t => v >= (t.minInr ?? 0) && (t.maxInr == null || v < t.maxInr)) ?? null;
  const steps: ApprovalStep[] = [];
  if (action.id === 'A00') {
    return { spendApprover: null, spendTierId: null, straddlesTier: false, steps: [], note: 'Logging and monitoring is not a spend decision. No approval tier applies.' };
  }
  const tier = tierOf(cost.totalInr);
  const straddles = tierOf(cost.lowInr)?.id !== tierOf(cost.highInr)?.id;
  if (tier) steps.push({ name: 'Spend approval', approver: tier.approver ?? 'n/a', basis: `${tier.decision} (R01)`, turnaround: tier.turnaround, required: true });
  const special = (id: string, name: string, required: boolean, basis: string) => {
    const row = matrix.find(m => m.id === id);
    if (row && required) steps.push({ name, approver: row.approver ?? 'n/a', basis, turnaround: row.turnaround, required });
  };
  special('APR-04', 'Legal review', action.id === 'A05', 'Points match terms need Legal before launch (R20)');
  special('APR-05', 'Cultural review', f.culturalMoments.length > 0, `${f.culturalMoments.join(', ')} content needs ${CULTURAL_REVIEW_WORKING_DAYS} working days (R16)`);
  special('APR-06', 'Price communications', action.id === 'A12', 'No price claims without Finance sign-off (R17)');
  special('APR-07', 'Operational notice', action.id === 'A13', 'Service notices need Operations (R28)');
  special('APR-08', 'Template registration', usesPromoMessaging(action) && action.channels.some(c => /sms|whatsapp/i.test(c)), 'DLT and WhatsApp template approval before any send (R31)');
  if (action.legalReviewRequired && action.id !== 'A05') steps.push({ name: 'Legal review', approver: 'Legal and Compliance', basis: 'Action Library marks legal review required', turnaround: null, required: true });
  return {
    spendApprover: tier?.approver ?? null, spendTierId: tier?.id ?? null, straddlesTier: straddles, steps,
    note: straddles ? 'The low and high cost estimates fall in different approval tiers. Confirm the approver once the audience and participation are fixed.' : 'Nothing is approved or published by this tool. A named human approver must record approve, edit or reject (R03).',
  };
}
