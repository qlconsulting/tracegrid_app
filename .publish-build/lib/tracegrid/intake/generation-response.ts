/** Correct observed transport shapes before the unchanged grounding validator.
 * Values, quotes, clears and authority are never inferred or merged. Conflicting
 * copies remain invalid. The validator always generates the final answer itself.
 */
export function normalizeIntakeReviewResponse(raw: unknown, allowOmittedContext=false): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const input = raw as Record<string, unknown>;
  const result = { ...input };
  if(allowOmittedContext&&(result.answer===undefined||typeof result.answer==='string'&&result.answer.trim())){
    if(!Object.hasOwn(result,'descriptors'))result.descriptors={who:null,what:null,when:null,where:null,why:null};
    for(const field of ['objective','objectiveQuote'])if(!Object.hasOwn(result,field))result[field]=null;
  }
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

export const INTAKE_GENERATION_ADAPTER = 'nested-suggestions/4';
export const INTAKE_REPAIRED_FAILURES = {
  cues: ['d103d955cfb57f234a3fb5b26d75b39b0e8241085c10b8e43946780ec58e0eb1', '2fa080f56b975d8f34e7269c29e7cdc64843593580dc68bf446ec59f6cd2339a', 'c35d685fa30ff584e1374dae0e98ba7af52ce6129e2f7012c3b9fcdc9bc1e18e'],
  review: ['8b322c6ee57e219ae8fba2518d6367bd269d8aa92b141705a38b08ee6373e4bf', 'cbf3637c2a76949f98fdcb1d55718a348e31c2eddcc35dc2a0689876e7635ab5'],
};
