import type { Mission } from '../intelligence-types';

/** Shown beside a conductor-filled mission name and description. It is not part of the stored value. */
export const SUGGESTED_MISSION_LABEL = '(Suggested Mission)';

/** Parenthetical intake labels. They are display marks and never part of an execution request. */
const suggestionLabel = /\(\s*suggested\s+mis{1,2}ion(?:\s+title)?\s*\)|\(\s*mission\s+title\s*\)/gi;

export function stripSuggestionLabels(value: string) {
  return value.replace(suggestionLabel, ' ').replace(/\s{2,}/g, ' ').trim();
}

/** Copy used for a run. Source text stays intact so a reference can still be validated. */
export function withoutSuggestionLabels(mission: Mission): Mission {
  const next = structuredClone(mission);
  next.name = stripSuggestionLabels(next.name);
  next.description = stripSuggestionLabels(next.description);
  if (next.keywords?.length) next.keywords = next.keywords.map(stripSuggestionLabels).filter(Boolean);
  if (next.searchTargets?.length) {
    next.searchTargets = next.searchTargets.flatMap(target => {
      const value = stripSuggestionLabels(target.value);
      return value ? [{ ...target, value }] : [];
    });
  }
  if (next.expectedDeliverable) next.expectedDeliverable = { ...next.expectedDeliverable, specifics: stripSuggestionLabels(next.expectedDeliverable.specifics) };
  return next;
}
