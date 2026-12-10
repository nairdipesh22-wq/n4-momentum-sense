import type { BrandVoiceFile } from '../../../types';

/** Limits read from the supplied Brand Voice sheet. Defaults apply only if a line cannot be parsed. */
export interface VoiceLimits {
  avoidWords: string[];
  whatsappMax: number;
  smsMax: number;
  smsUnicodeMax: number;
  emailSubjectMax: number;
  maxExclamations: number;
  maxWhatsappEmoji: number;
  parsedFrom: string[];
}

const text = (v: BrandVoiceFile, id: string) => v.entries.find(e => e.id === id)?.text ?? '';

export function readVoiceLimits(voice: BrandVoiceFile): VoiceLimits {
  const from: string[] = [];
  const num = (id: string, re: RegExp, dflt: number) => {
    const m = re.exec(text(voice, id));
    if (m) { from.push(id); return Number(m[1]); }
    return dflt;
  };
  const avoid = text(voice, 'BV-08').split(',').map(s => s.trim().toLowerCase())
    .filter(s => s && !/terms$|claims$|names$/.test(s));
  if (avoid.length) from.push('BV-08');
  const sms = /(\d+) characters in English \((\d+)/.exec(text(voice, 'BV-11'));
  if (sms) from.push('BV-11');
  return {
    avoidWords: avoid.length ? avoid : ['cheapest', 'lowest price', 'price match', 'killer deal'],
    whatsappMax: num('BV-10', /(\d+) characters/, 300),
    smsMax: sms ? Number(sms[1]) : 160,
    smsUnicodeMax: sms ? Number(sms[2]) : 70,
    emailSubjectMax: num('BV-12', /Subject under (\d+)/i, 45),
    maxExclamations: num('BV-06', /At most (\w+) exclamation/i, 1) || 1,
    maxWhatsappEmoji: 1,
    parsedFrom: from,
  };
}
