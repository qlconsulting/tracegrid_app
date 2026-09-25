import { agentContract, unauthorizedSources } from '../agent-contracts';
import type { SourceId } from '../source-governance';
import { scoreValidatedQuotation, type ValidatedQuotationScore } from './quotation';

/**
 * Social-media boundary for the development VADER scorer.
 * Public social platforms match the Signal Monitor and Sentiment contracts.
 * Private channels stay outside this medium. The conductor does not call this yet.
 * One score measures one validated post. It does not read likes, shares, or followers.
 */

const standingSocial = new Set<SourceId>(agentContract('a4').sources);

export const socialQuotationSources = [...standingSocial] as SourceId[];

export type SocialQuotationScore =
  | { scored: false; medium: 'social'; source: SourceId; reason: 'empty' | 'outside-social' }
  | (Exclude<ValidatedQuotationScore, { scored: false }> & { medium: 'social'; source: SourceId });

export function scoreSocialQuotation(source: SourceId, quotation: string): SocialQuotationScore {
  if (!standingSocial.has(source) || (unauthorizedSources as readonly SourceId[]).includes(source)) {
    return { scored: false, medium: 'social', source, reason: 'outside-social' };
  }
  const scored = scoreValidatedQuotation(quotation);
  if (!scored.scored) return { scored: false, medium: 'social', source, reason: 'empty' };
  return { ...scored, medium: 'social', source };
}
