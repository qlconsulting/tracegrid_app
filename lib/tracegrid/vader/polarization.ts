import type { SourceId } from '../source-governance';
import { scoreValidatedQuotation } from './quotation';
import type { VaderPolarity } from './score';

/**
 * Polarization boundary for the development VADER scorer.
 * A valence score is not polarization. One quotation is isolated disagreement.
 * Two or more quotations can be lined up for later distinction, and every
 * distinction stays unset. The conductor does not call this yet.
 * Engagement, coordination, and consensus are not inputs and are not results.
 */

export const polarizationDistinctions = [
  'disagreement',
  'competing-narratives',
  'ideological-division',
  'coordinated-influence',
  'emotional-intensity',
  'polarized-engagement',
  'social-or-political-polarization',
] as const;

export type PolarizationDistinction = typeof polarizationDistinctions[number];

export type PolarizationQuotation = { source: SourceId; quotation: string };

export type ScoredPolarizationQuotation = PolarizationQuotation & VaderPolarity;

export type PolarizationReview =
  | { ready: false; reason: 'empty' | 'isolated' }
  | { ready: true; quotations: ScoredPolarizationQuotation[]; distinctions: Record<PolarizationDistinction, null> };

function unsetDistinctions(): Record<PolarizationDistinction, null> {
  return {
    disagreement: null,
    'competing-narratives': null,
    'ideological-division': null,
    'coordinated-influence': null,
    'emotional-intensity': null,
    'polarized-engagement': null,
    'social-or-political-polarization': null,
  };
}

/** Line up validated quotations. Leave the polarization distinctions unset. */
export function preparePolarization(items: readonly PolarizationQuotation[]): PolarizationReview {
  const quotations: ScoredPolarizationQuotation[] = [];
  for (const item of items) {
    const scored = scoreValidatedQuotation(item.quotation);
    if (!scored.scored) continue;
    quotations.push({ source: item.source, quotation: item.quotation, neg: scored.neg, neu: scored.neu, pos: scored.pos, compound: scored.compound });
  }
  if (quotations.length === 0) return { ready: false, reason: 'empty' };
  if (quotations.length === 1) return { ready: false, reason: 'isolated' };
  return { ready: true, quotations, distinctions: unsetDistinctions() };
}
