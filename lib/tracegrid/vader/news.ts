import { agentContract } from '../agent-contracts';
import type { SourceId } from '../source-governance';
import { scoreValidatedQuotation, type ValidatedQuotationScore } from './quotation';

/**
 * News-media boundary for the development VADER scorer.
 * Categories match public page collection except the open web:
 * U.S. national, foreign national, U.S. local, foreign local, and media journals.
 * The conductor does not call this yet. One score measures one validated quotation.
 * It does not fetch the article or average quotations into a broader mood.
 */

const standingNews = new Set<SourceId>(agentContract('a3').sources.filter(source => source !== 'web'));

export const newsQuotationSources = [...standingNews] as SourceId[];

export type NewsQuotationScore =
  | { scored: false; medium: 'news'; source: SourceId; reason: 'empty' | 'outside-news' }
  | (Exclude<ValidatedQuotationScore, { scored: false }> & { medium: 'news'; source: SourceId });

export function scoreNewsQuotation(source: SourceId, quotation: string): NewsQuotationScore {
  if (!standingNews.has(source)) return { scored: false, medium: 'news', source, reason: 'outside-news' };
  const scored = scoreValidatedQuotation(quotation);
  if (!scored.scored) return { scored: false, medium: 'news', source, reason: 'empty' };
  return { ...scored, medium: 'news', source };
}
