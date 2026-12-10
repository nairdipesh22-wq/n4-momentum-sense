import { CalendarDays, Compass, Radar, ClipboardPlus, History, LayoutDashboard, TrendingUp, type LucideIcon } from 'lucide-react';

import { demoMode } from '../../services/nxt24';

export interface NavItem { path: string; label: string; subtitle?: string; stage: string; description: string; icon: LucideIcon }

/** Single source for sidebar links and route titles. Flow: SENSE > DECIDE > ACT > LEARN. */
export const NAV_ITEMS: NavItem[] = [
  { path: '/overview', label: 'Overview', subtitle: 'What’s Brewing?', stage: 'Command centre', description: 'Where things stand now', icon: LayoutDashboard },
  ...(!demoMode ? [
    { path: '/live-watch', label: 'Live Watch', subtitle: 'Fresh Pour', stage: 'Sense', description: 'Public competitor activity', icon: Radar },
    { path: '/trending', label: 'Trending', subtitle: 'Heating Up', stage: 'Sense', description: 'Search trends and keyword news', icon: TrendingUp },
    { path: '/manual-signals', label: 'Manual Signals', subtitle: 'Drop a Clue', stage: 'Sense', description: 'Saved evidence', icon: ClipboardPlus },
    { path: '/cultural-events', label: 'Cultural Events', subtitle: 'On the Roast Calendar', stage: 'Plan', description: 'Regional calendar', icon: CalendarDays },
  ] : []),
  { path: '/decision-studio', label: 'Decision Studio', subtitle: 'Pick Your Play', stage: 'Decide', description: 'Actions and guardrails', icon: Compass },
  { path: '/history', label: 'History', subtitle: 'The Brew Log', stage: 'Record', description: 'Decisions taken', icon: History },
];
