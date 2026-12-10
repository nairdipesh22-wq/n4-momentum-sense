import type { SignalChannel } from '../types';

export const CHANNEL_LABEL: Record<SignalChannel, string> = { email: 'Email', sms: 'SMS', whatsapp: 'WhatsApp' };
export const CHANNEL_COLOR: Record<SignalChannel, string> = { email: 'var(--chart-1)', sms: 'var(--chart-2)', whatsapp: 'var(--chart-3)' };
export const CHANNELS: SignalChannel[] = ['email', 'sms', 'whatsapp'];
