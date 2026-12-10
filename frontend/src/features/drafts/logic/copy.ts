import type { Action, CreativeTemplate, CreativeTemplatesFile } from '../../../types';
import type { CopyBlock } from '../types';

/**
 * Which supplied template fits which Action Library entry. The workbook ties templates to mechanics (M01..) and to
 * A12 / A13 directly, but gives no mechanic-to-action table, so these pairs are matched by name. Confirm before use.
 */
export const ACTION_TEMPLATE: Record<string, string> = {
  A02: 'TPL-M05', A05: 'TPL-M04', A06: 'TPL-M10', A09: 'TPL-M09', A10: 'TPL-M07',
  A11: 'TPL-M03', A12: 'TPL-A12', A13: 'TPL-A13', A14: 'TPL-M08', A15: 'TPL-M11',
};

type Field = 'whatsappText' | 'smsText' | 'pushBody' | 'inAppCard';
const channelField = (channel: string): Field | null => {
  const c = channel.toLowerCase();
  if (/utility/.test(c)) return 'whatsappText';
  if (c === 'whatsapp') return 'whatsappText';
  if (c === 'sms') return 'smsText';
  if (c === 'push') return 'pushBody';
  if (c === 'in-app') return 'inAppCard';
  return null;
};

/** Demo-composed lines for actions with no supplied template. Generic on purpose: no offer, price or date is invented. */
function compose(action: Action, channel: string): string {
  if (action.id === 'A07') return 'Fresh on the Roast Republic menu. Same adda, your usual spot. T&C apply.';
  if (action.id === 'A08') return 'Roast Republic. Chai-time, coffee-time. Find your nearest adda.';
  return `Roast Republic: ${action.name} on ${channel}. [Add offer details before submitting]`;
}

export interface GeneratedCopy { blocks: CopyBlock[]; templateId: string | null; templateNote: string; hardCodedDates: boolean }

/** Deterministic demo copy from the supplied Creative Templates. This is not AI-generated text. */
export function generateCopy(action: Action, templates: CreativeTemplatesFile): GeneratedCopy {
  const tplId = ACTION_TEMPLATE[action.id];
  const tpl: CreativeTemplate | undefined = tplId ? templates.templates.find(t => t.id === tplId) : undefined;
  const channels = action.channels.filter(c => !/^internal$/i.test(c));
  const blocks: CopyBlock[] = channels.map(channel => {
    const f = channelField(channel);
    const own = tpl && f ? tpl[f] : null;
    if (tpl && own) return { channel, source: tpl.id, text: own, edited: false };
    const base = tpl?.whatsappText ?? tpl?.inAppCard;
    if (tpl && base) return { channel, source: `${tpl.id} (adapted)`, text: base, edited: false };
    return { channel, source: 'Demo-composed', text: compose(action, channel), edited: false };
  });
  const note = tpl
    ? `Starting text from supplied template ${tpl.id} "${tpl.name}", matched to ${action.id} by name. Confirm the match.`
    : `No supplied template covers ${action.id}. Copy is demo-composed and generic; a copywriter must complete it.`;
  return { blocks, templateId: tpl?.id ?? null, templateNote: note, hardCodedDates: tpl?.hasHardCodedDates ?? false };
}
