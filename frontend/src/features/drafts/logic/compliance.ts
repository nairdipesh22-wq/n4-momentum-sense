import type { CompetitorsFile } from '../../../types';
import { CULTURAL_TERMS } from '../../decision/engine/config';
import type { CheckStatus, RuleCheck } from '../../decision/engine';
import type { Draft } from '../types';
import type { VoiceLimits } from './voice';

type Out = { status: CheckStatus; explanation: string };
const ok = (explanation: string): Out => ({ status: 'pass', explanation });
const bad = (explanation: string): Out => ({ status: 'fail', explanation });
const review = (explanation: string): Out => ({ status: 'manual', explanation });

export function competitorNames(c: CompetitorsFile, extra: string[] = []): string[] {
  const names = new Set<string>();
  for (const n of [...c.brands.map(b => b.name), ...extra]) {
    names.add(n);
    const short = n.replace(/\s+(India|Cafe)$/i, '');
    if (short.length >= 5) names.add(short);
  }
  names.add('CCD');
  return [...names].filter(Boolean);
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PRICE = /\b(lowest price|cheapest|price freeze|price match|price drop|sabse sasta)\b/i;
const MENTAL = /\b(feeling low|blue monday|depress\w*|anxiety|anxious|mental health|stress relief)\b/i;
const FLAG = /\b(flag|tricolou?r|tiranga|ashoka|chakra|emblem)\b/i;
const FOOD = /\b(snack|combo|cookie|sandwich|bite|food|meal|latte|menu)\b/i;
const DATE = /\b\d{1,2}\s?(jan|feb|mar|dec|nov)\w*\b/i;
const EMOJI = /\p{Extended_Pictographic}/gu;

const mk = (ruleId: string, description: string, strength: 'Hard' | 'Soft', r: Out): RuleCheck => ({
  ruleId, uid: `draft:${ruleId}:${description.slice(0, 12)}`, description, strength, category: 'Brand compliance', status: r.status, explanation: r.explanation,
});

/** Where a pattern hits, as "WhatsApp, SMS". Empty when it does not. */
const where = (d: Draft, test: (t: string) => boolean) => d.copy.filter(b => test(b.text)).map(b => b.channel);

/**
 * Brand compliance checks on the draft copy. Deterministic string rules from the supplied Brand Voice and guardrails.
 * Anything that needs a human eye (cultural review, template registration, veg symbol, dates) is Manual Review.
 */
export function checkDraft(d: Draft, limits: VoiceLimits, competitors: string[]): RuleCheck[] {
  const out: RuleCheck[] = [];
  const empty = d.copy.filter(b => !b.text.trim()).map(b => b.channel);
  out.push(mk('COPY', 'Every channel has copy', 'Hard', empty.length ? bad(`No copy for ${empty.join(', ')}.`) : ok('All channels have text.')));

  const ph = where(d, t => /\[[^\]]+\]/.test(t));
  out.push(mk('PLACEHOLDER', 'No unresolved placeholders', 'Hard', ph.length ? bad(`Square-bracket placeholder left in ${ph.join(', ')}. Replace it with real wording.`) : ok('No placeholders left.')));

  const compRe = new RegExp(`\\b(${competitors.map(esc).join('|')})\\b`, 'i');
  const comp = where(d, t => compRe.test(t));
  out.push(mk('R12', 'Copy never names a competitor or refers to their stores or controversies', 'Hard', comp.length ? bad(`A competitor name appears in ${comp.join(', ')}.`) : ok(`None of ${competitors.length} known competitor names appears. Checks names only; wording about stores or controversies needs a reader.`)));

  const price = where(d, t => PRICE.test(t));
  out.push(mk('R17', 'No lowest-price, price-freeze or price-match claims', 'Hard', price.length ? bad(`Price claim in ${price.join(', ')}.`) : ok('No price-claim wording found.')));

  const avoid = new RegExp(`\\b(${limits.avoidWords.map(esc).join('|')})\\b`, 'i');
  const av = where(d, t => avoid.test(t));
  out.push(mk('BV-08', `Avoid words (${limits.avoidWords.join(', ')})`, 'Hard', av.length ? bad(`Avoided wording in ${av.join(', ')}.`) : ok('None of the listed words appears.')));

  const mh = where(d, t => MENTAL.test(t));
  out.push(mk('R14', 'No mental-health framing', 'Hard', mh.length ? bad(`Mental-health framing in ${mh.join(', ')}.`) : ok('No mental-health wording found.')));

  const fl = where(d, t => FLAG.test(t));
  out.push(mk('R34', 'No national flag, emblem or Ashoka Chakra reference', 'Hard', fl.length ? bad(`Flag or emblem wording in ${fl.join(', ')}. Use the tricolour as colour only.`) : ok('No flag or emblem wording found. Artwork is not checked here.')));

  const ex = where(d, t => (t.match(/!/g)?.length ?? 0) > limits.maxExclamations);
  const emoji = d.copy.filter(b => /whatsapp/i.test(b.channel) && (b.text.match(EMOJI)?.length ?? 0) > limits.maxWhatsappEmoji).map(b => b.channel);
  out.push(mk('BV-06', `At most ${limits.maxExclamations} exclamation mark per message and ${limits.maxWhatsappEmoji} emoji per WhatsApp message`, 'Soft',
    ex.length || emoji.length ? bad(`Too many ${ex.length ? 'exclamation marks' : 'emoji'} in ${[...ex, ...emoji].join(', ')}.`) : ok('Within the punctuation limits.')));

  const wa = d.copy.filter(b => /^whatsapp$/i.test(b.channel));
  if (wa.length) {
    const over = wa.filter(b => b.text.length > limits.whatsappMax);
    out.push(mk('BV-10', `WhatsApp copy under ${limits.whatsappMax} characters`, 'Hard', over.length ? bad(`WhatsApp copy is ${over[0].text.length} characters.`) : ok(`WhatsApp copy is ${wa[0].text.length} characters.`)));
  }
  const sms = d.copy.find(b => /^sms$/i.test(b.channel));
  if (sms) {
    const uni = /[^\x00-\x7F]/.test(sms.text);
    const max = uni ? limits.smsUnicodeMax : limits.smsMax;
    const problems: string[] = [];
    if (sms.text.length > max) problems.push(`${sms.text.length} characters, limit ${max}${uni ? ' (Unicode)' : ''}`);
    if (!/^ROASTR:/.test(sms.text)) problems.push('does not start with the sender ID "ROASTR:" used in the supplied templates');
    if (!/opt out:\s*STOP/i.test(sms.text)) problems.push('does not end with the opt-out text');
    out.push(mk('BV-11', `SMS under ${limits.smsMax} characters, sender ID first, opt-out text`, 'Hard', problems.length ? bad(`SMS ${problems.join('; ')}.`) : ok(`SMS is ${sms.text.length} characters with sender ID and opt-out.`)));
  }

  const cult = where(d, t => CULTURAL_TERMS.test(t));
  out.push(mk('R16', 'Cultural and religious moments need Brand and Inclusion review', 'Hard', cult.length ? review(`Cultural term in ${cult.join(', ')}. Only approved cultural content may be used.`) : ok('No named cultural moment in the copy.')));

  const dated = d.hardCodedDates || where(d, t => DATE.test(t)).length > 0;
  out.push(mk('DATES', 'Dates in the copy match the play window', 'Hard', dated ? review(`The copy carries a fixed date or comes from a template with fixed dates. Planned play window is ${d.playWindow.launchDate} to ${d.playWindow.endDate}. Check by hand.`) : ok('No fixed dates in the copy.')));

  if (d.copy.some(b => /^(sms|whatsapp)/i.test(b.channel))) {
    out.push(mk('R31', 'SMS uses a registered DLT template; WhatsApp uses an approved template', 'Hard', review('This draft is not registered. Compliance and Campaign Ops must register the SMS template and approve the WhatsApp template before any send.')));
  }
  const food = where(d, t => FOOD.test(t));
  if (food.length) out.push(mk('R33', 'Food promotions show the veg or non-veg symbol', 'Hard', review(`Food wording in ${food.join(', ')}. The symbol belongs on the creative; confirm it is added.`)));

  return out;
}
