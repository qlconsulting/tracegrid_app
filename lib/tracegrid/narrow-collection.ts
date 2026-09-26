/** A single record, post, page, or extract. Broader assessments stay eligible for a wide collection pass. */
export function narrowCollectionRequested(text: string) {
  return /\b(?:return|read|extract|find|identify)\s+only\b/i.test(text) || /\bthis one\s+(?:image|post|page|record|extract|company|person)\b/i.test(text);
}
