import { CalendarDays, Compass, Radar, ClipboardPlus, History, LayoutDashboard, Radio, type LucideIcon } from 'lucide-react';

import { demoMode } from '../../services/nxt24';

export interface NavItem { path: string; label: string; stage: string; description: string; icon: LucideIcon }

/** Single source for sidebar links and route titles. Flow: SENSE > DECIDE > ACT > LEARN. */
export const NAV_ITEMS: NavItem[] = [
  { path: '/overview', label: 'Overview', stage: 'Command centre', description: 'Where things stand now', icon: LayoutDashboard },
  { path: '/signals', label: 'Signals', stage: 'Sense', description: 'Competitor moves', icon: Radio },
  ...(!demoMode ? [
    { path: '/live-watch', label: 'Live Watch', stage: 'Sense', description: 'Public competitor activity', icon: Radar },
    { path: '/manual-signals', label: 'Manual Signals', stage: 'Sense', description: 'Saved evidence', icon: ClipboardPlus },
    { path: '/cultural-events', label: 'Cultural Events', stage: 'Plan', description: 'Regional calendar', icon: CalendarDays },
  ] : []),
  { path: '/decision-studio', label: 'Decision Studio', stage: 'Decide', description: 'Actions and guardrails', icon: Compass },
  { path: '/history', label: 'History', stage: 'Record', description: 'Decisions taken', icon: History },
];
