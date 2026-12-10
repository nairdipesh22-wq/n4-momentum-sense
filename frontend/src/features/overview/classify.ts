import type { Offer } from '../../types';

/**
 * HEURISTIC. The source data has no signal category. Offers are grouped by keyword rules on the
 * curated offer summary, named after the trigger signal families in the Triggers sheet.
 * Rules are checked in order. Anything without a summary is "Uncategorised".
 */
export interface CategoryRule { id: string; label: string; family: string; test: RegExp }

export const CATEGORY_RULES: CategoryRule[] = [
  { id: 'loyalty', label: 'Loyalty and points', family: 'competitor_loyalty', test: /\b(stars?|beans?|points?|streak)\b/i },
  { id: 'ops', label: 'Delivery and hours', family: 'competitor_ops', test: /delivery|surge fee|open to|open till/i },
  { id: 'pricing', label: 'Discounts and price', family: 'competitor_pricing', test: /\d+%\s*off|rs\s*[\d,]+\s*off|\bflat\b/i },
  { id: 'product', label: 'Menu and product', family: 'competitor_product', test: /\bmenu\b|customisation/i },
];
const FALLBACK: CategoryRule = { id: 'promo', label: 'Bundles and gifting', family: 'competitor_promo', test: /./ };
const NONE = { id: 'none', label: 'Uncategorised', family: 'n/a' };

export function categoryOf(offer: Offer): { id: string; label: string; family: string } {
  if (!offer.summary) return NONE;
  return CATEGORY_RULES.find(r => r.test.test(offer.summary!)) ?? FALLBACK;
}
