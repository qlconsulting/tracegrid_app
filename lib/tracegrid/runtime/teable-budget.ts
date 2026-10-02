/**
 * One Teable budget for the whole process. `lib/request.ts` and the native
 * storage reader both take a slot here, so together they stay at or under
 * 8 calls per second. Teable's hosted cap is 10; the two spare calls absorb
 * clock skew between instances. A 429 pushes the same bucket later.
 */
export const TEABLE_MAX_CALLS_PER_SECOND = 8;
export const TEABLE_MIN_INTERVAL_MS = Math.ceil(1000 / TEABLE_MAX_CALLS_PER_SECOND);

let nextAt = 0;
let cooldownUntil = 0;

export function resetTeableBudgetForTests() {
  nextAt = 0;
  cooldownUntil = 0;
}

/** Reserves the next start time before waiting, so concurrent callers cannot share one slot. */
export async function takeTeableSlot() {
  const slot = Math.max(Date.now(), nextAt, cooldownUntil);
  nextAt = slot + TEABLE_MIN_INTERVAL_MS;
  const delay = slot - Date.now();
  if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
}

/** A rejected Teable response holds every later call, including the other client. */
export function noteTeableRejection(waitMs: number) {
  if (waitMs > 0) cooldownUntil = Math.max(cooldownUntil, Date.now() + waitMs);
}
