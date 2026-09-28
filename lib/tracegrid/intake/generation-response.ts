/** Correct observed transport shapes before the unchanged grounding validator.
 * Values, quotes, clears and authority are never inferred or merged. Conflicting
 * copies remain invalid. The validator always generates the final answer itself.
 */
export function normalizeIntakeReviewResponse(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const input = raw as Record<string, unknown>;
  const result = { ...input };
  // This field is presentation-only and is unconditionally replaced after grounding.
  if (!Object.hasOwn(result, 'answer')) result.answer = '';
  // These presentation fields are always computed again by grounding.
  for (const key of ['ready', 'count', 'missing', 'clarifications']) delete result[key];
  const misplaced = ['suggestions', 'clearFields'].filter(key => Object.hasOwn(input, key));
  if (!misplaced.length) return result;
  const updates = input.chatUpdates;
  if (updates !== undefined && (!updates || typeof updates !== 'object' || Array.isArray(updates))) return result;
  const nested = { ...(updates as Record<string, unknown> | undefined) };
  if (misplaced.some(key => Object.hasOwn(nested, key))) return result;
  for (const key of misplaced) { nested[key] = result[key]; delete result[key]; }
  result.chatUpdates = nested;
  return result;
}

export const INTAKE_GENERATION_ADAPTER = 'nested-suggestions/2';
export const INTAKE_REPAIRED_FAILURES = {
  cues: ['2fa080f56b975d8f34e7269c29e7cdc64843593580dc68bf446ec59f6cd2339a', 'c35d685fa30ff584e1374dae0e98ba7af52ce6129e2f7012c3b9fcdc9bc1e18e'],
  review: ['cbf3637c2a76949f98fdcb1d55718a348e31c2eddcc35dc2a0689876e7635ab5'],
};
