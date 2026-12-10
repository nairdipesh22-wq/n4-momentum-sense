import type { CreativeTemplatesFile } from '../../../types';
import type { DecisionData, DecisionResult } from '../../decision/engine';
import { fmtDate } from '../../decision/engine/time';
import type { ApprovalStepState, Draft } from '../types';
import { generateCopy } from './copy';

export interface Eligibility { eligible: boolean; reason: string }

/** A draft can start only from a recommendation that is not blocked. Hold / Monitor and Do Nothing never produce one. */
export function draftEligibility(result: DecisionResult): Eligibility {
  if (result.outcome.kind === 'hold_monitor' || !result.recommended) return { eligible: false, reason: 'The outcome is Hold / Monitor. There is no action to draft.' };
  if (result.recommended.blocked) return { eligible: false, reason: `Blocked by ${result.recommended.blockingRules.join(', ')}.` };
  if (result.recommended.action.id === 'A00' || result.recommended.action.id === 'A17') return { eligible: false, reason: 'This action has no customer-facing message.' };
  return { eligible: true, reason: 'The recommended action passes every hard check that can be evaluated.' };
}

export function createDraft(result: DecisionResult, _data: DecisionData, templates: CreativeTemplatesFile, ids: { draftNo: number; seq: number }, role: string): Draft | null {
  if (!draftEligibility(result).eligible || !result.recommended) return null;
  const c = result.recommended;
  const { offer } = result.facts;
  const trig = result.triggerMatch.trigger;
  const gen = generateCopy(c.action, templates);
  const steps: ApprovalStepState[] = c.approval.steps.filter(s => s.required).map((s, i) => ({
    key: `S${i + 1}`, name: s.name, approver: s.approver, basis: s.basis, turnaround: s.turnaround,
    kind: s.name === 'Spend approval' ? 'spend' : 'special', decision: null,
  }));
  return {
    id: `DRF-${String(ids.draftNo).padStart(3, '0')}`, version: 1,
    offerId: offer.id, competitorName: offer.brandName, signalSummary: offer.summary ?? '',
    actionId: c.action.id, actionName: c.action.name, triggerId: trig?.id ?? '', triggerName: trig?.name ?? '',
    title: `${c.action.name}: response to signal ${offer.id}`,
    description: `Response to competitor signal ${offer.id} (${offer.brandName}: ${offer.summary ?? 'no summary'}). Trigger ${trig?.id ?? 'n/a'} ${trig?.name ?? ''}. Action ${c.action.id} ${c.action.name}, planned ${fmtDate(c.window.launchDate)} to ${fmtDate(c.window.endDate)}. From deterministic demo logic; needs human approval.`,
    copy: gen.blocks, templateId: gen.templateId, templateNote: gen.templateNote, hardCodedDates: gen.hardCodedDates,
    segment: c.audience.segmentNames.join('; ') || 'n/a', channels: c.action.channels, audience: c.audience.audience,
    costInr: c.cost.totalInr, costLowInr: c.cost.lowInr, costHighInr: c.cost.highInr,
    playWindow: { launchDate: c.window.launchDate, endDate: c.window.endDate },
    approvalNote: c.approval.note, steps,
    snapshot: {
      engineVersion: result.engine.version, outcomeKind: result.outcome.kind, confidence: result.confidence.level, counts: c.counts,
      failRuleIds: c.checks.filter(k => k.status === 'fail').map(k => k.ruleId), manualRuleIds: c.checks.filter(k => k.status === 'manual').map(k => k.ruleId),
    },
    manualAcknowledged: false, status: 'draft', creatorRole: role,
    events: [{ seq: ids.seq, type: 'created', role, note: `Created from recommendation ${c.action.id} for signal ${offer.id}.` }],
  };
}
