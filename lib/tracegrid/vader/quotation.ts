import { polarityScores, type VaderPolarity } from './score';

/**
 * Development boundary for VADER on TraceGrid.
 * Score one already-validated quotation. Do not call this from the conductor,
 * from a12, or from provider dispatch until a later implementation says so.
 * The numbers are lexicon valence for this English social-media text.
 * They are not evidence, a confidence score, polarization, coordination, consensus, or proof.
 * This function does not search and does not translate.
 */
export const VADER_CITATION = 'Hutto, C.J. & Gilbert, E.E. (2014). VADER: A Parsimonious Rule-based Model for Sentiment Analysis of Social Media Text. Eighth International Conference on Weblogs and Social Media (ICWSM-14). Ann Arbor, MI, June 2014.';

export type ValidatedQuotationScore =
  | { scored: false; reason: 'empty' }
  | ({ scored: true } & VaderPolarity);

export function scoreValidatedQuotation(quotation: string): ValidatedQuotationScore {
  if (quotation.trim() === '') return { scored: false, reason: 'empty' };
  return { scored: true, ...polarityScores(quotation) };
}
