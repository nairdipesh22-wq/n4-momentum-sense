/**
 * Demo reviewer roles. The roles come from the approvals sheet (spend tiers and special approvers).
 * There is no login: the user picks which role they are acting as. This is a demo, not access control.
 */
export interface DemoRole { id: string; label: string; match: RegExp | null; spendRank: number }

export const CREATOR_ROLE = 'Campaign creator';

export const ROLES: DemoRole[] = [
  { id: CREATOR_ROLE, label: CREATOR_ROLE, match: null, spendRank: 0 },
  { id: 'Loyalty Marketing Manager', label: 'Loyalty Marketing Manager', match: /^Loyalty Marketing Manager/i, spendRank: 1 },
  { id: 'Director of Marketing', label: 'Director of Marketing', match: /^Director of Marketing/i, spendRank: 2 },
  { id: 'VP Marketing and Finance', label: 'VP Marketing and Finance', match: /^VP Marketing/i, spendRank: 3 },
  { id: 'Legal', label: 'Legal', match: /^Legal/i, spendRank: 0 },
  { id: 'Brand and Inclusion review', label: 'Brand and Inclusion review', match: /^Brand and Inclusion/i, spendRank: 0 },
  { id: 'Finance', label: 'Finance', match: /^Finance/i, spendRank: 0 },
  { id: 'Operations', label: 'Operations', match: /^Operations/i, spendRank: 0 },
  { id: 'Compliance and Campaign Ops', label: 'Compliance and Campaign Ops', match: /^Compliance/i, spendRank: 0 },
];

export const roleById = (id: string): DemoRole => ROLES.find(r => r.id === id) ?? ROLES[0];

/** Rank of a spend approver string such as "Director of Marketing". 0 when it is not a spend role. */
export function spendRankOf(approver: string): number {
  return ROLES.find(r => r.spendRank > 0 && r.match?.test(approver))?.spendRank ?? 0;
}
