import type { Mission } from '../intelligence-types';
import { descriptorKeys } from './contracts';
import { currentSourceReview, exactQuote, sourceMaterial } from './prefill';

/** Read-only presentation of a review. Never changes prefill, expertise or readiness. */
export function sourceReviewEvidence(mission: Mission) {
  const review = currentSourceReview(mission);
  if (!review) return null;
  const source = sourceMaterial(mission);
  const cues = descriptorKeys.map(key => {
    const candidate = review.descriptors[key];
    const matched = candidate?.origin === 'source' && candidate.value.trim().length > 0 && exactQuote(source, candidate.quote);
    return { key, cue: matched ? candidate : null, unmatched: Boolean(candidate && !matched) };
  });
  return {
    review,
    cues,
    // Saved counts and expertise findings describe neither these rows nor their current quotation matches.
    count: cues.filter(item => item.cue).length,
    unmatchedCount: cues.filter(item => item.unmatched).length,
  };
}
