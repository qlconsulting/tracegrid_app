import { scoreWithGridicon, type GridiconResult } from './gridicon-score';
import { GRIDICON_COVERED_LANGUAGES } from './gridicon-lexicon';

/**
 * Enrich a validation-handoff record with the GRIDICON measurement block.
 * Callers pass the language ISO 639-3 code alongside the validated quotation.
 * If the language is not covered, or the quotation is empty, the handoff is
 * returned unchanged.  GRIDICON output is a *measurement* — never treated as
 * evidence, confidence in the doctrinal sense, or intent.
 *
 * Per governance lock (docs/governance/gridicon-lock.md), this helper is the
 * only supported way to attach GRIDICON output to a handoff record.  Do not
 * bypass it.
 */

export type HandoffQuotationInput = {
  quotation?: string | null;
  quotationLanguage?: string | null;
};

export type GridiconHandoffBlock = {
  language: string;
  polarity: GridiconResult extends { valid: true; polarity: infer P } ? P : never;
  framework_category: string;
  framework_scores: Record<string, number>;
  confidence: number;
  activated_tokens: readonly string[];
  cross_cultural_group: {
    bucket: string;
    peer_languages: readonly string[];
  } | null;
  english_regression_certified: true;
  boundary_notice: string;
};

export const GRIDICON_BOUNDARY_NOTICE =
  'GRIDICON measures an already-validated quotation. It is not evidence, not intent, and not a substitute for a12 or a6 judgment. Compound valence is not truth; framework category is not confidence.';

export function attachGridiconToHandoff<T extends HandoffQuotationInput>(
  handoff: T,
): T & { gridicon?: GridiconHandoffBlock } {
  const quotation = handoff.quotation;
  const language = handoff.quotationLanguage ?? 'eng';
  if (!quotation || quotation.trim() === '') return handoff;
  if (!GRIDICON_COVERED_LANGUAGES.includes(language) && language !== 'eng') return handoff;
  const result = scoreWithGridicon(quotation, language);
  if (!result.valid) return handoff;
  const block: GridiconHandoffBlock = {
    language: result.language,
    polarity: result.polarity as GridiconHandoffBlock['polarity'],
    framework_category: result.framework_category,
    framework_scores: result.framework_scores,
    confidence: result.confidence,
    activated_tokens: result.activated_tokens,
    cross_cultural_group: result.cross_cultural_group,
    english_regression_certified: true,
    boundary_notice: GRIDICON_BOUNDARY_NOTICE,
  };
  return { ...handoff, gridicon: block };
}
