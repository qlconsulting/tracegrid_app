/*
 * Bounded, in-order streaming pool for phase queues (validation, QA and other per-item model passes).
 *
 * The analyst phases used to process a queue in fixed batches: slice the next `limit`, await all of them,
 * checkpoint, then let the next step take the following `limit`. The slowest item in each batch held up the
 * whole batch, and items past `limit` could not start until every earlier one finished AND the next step began.
 *
 * `streamInOrder` keeps the pool full instead. It always starts the first `limit` items (so it is never slower
 * than the old fixed batch), and each time one finishes it starts the next queued item — but only while
 * `canAdmitMore()` allows, so a step with window budget keeps refilling past `limit` and a step whose window is
 * nearly spent stops admitting and lets the caller checkpoint. Results are committed in ascending index order,
 * so a caller that checkpoints a single contiguous "next index" stays correct across resumes: on return,
 * exactly the items `[start, returned)` have been committed, in order, with no gaps.
 */
export type StreamInOrderInput<T, R> = {
  /** The full queue. Only indices from `start` upward are processed. */
  items: readonly T[];
  /** First index to process (inclusive). Items before it are assumed already committed in an earlier step. */
  start: number;
  /** Maximum calls in flight at once. */
  limit: number;
  /** Runs one item. A rejection is deferred to the item's in-order position and then rethrown. */
  run: (item: T, index: number) => Promise<R>;
  /** Applies one item's result. Always called in ascending index order, once per committed item. */
  commit: (result: R, item: T, index: number) => void;
  /** Gate for refilling beyond the first `limit` items (e.g. step window budget). Defaults to always. */
  canAdmitMore?: () => boolean;
};

type Settled<R> = { index: number; ok: true; value: R } | { index: number; ok: false; error: unknown };

/** Processes `items` from `start` with at most `limit` in flight, committing in order. Returns the next uncommitted index. */
export async function streamInOrder<T, R>(input: StreamInOrderInput<T, R>): Promise<number> {
  const { items, run, commit } = input;
  const start = Math.max(0, input.start);
  const limit = Math.max(1, input.limit);
  const canAdmitMore = input.canAdmitMore ?? (() => true);
  const len = items.length;
  let nextAdmit = start;
  let nextCommit = start;
  if (nextAdmit >= len) return nextAdmit;

  const inFlight = new Map<number, Promise<Settled<R>>>();
  const ready = new Map<number, Settled<R>>();
  const admit = (index: number) => {
    const settle = run(items[index], index).then(
      (value): Settled<R> => ({ index, ok: true, value }),
      (error): Settled<R> => ({ index, ok: false, error }),
    );
    inFlight.set(index, settle);
    nextAdmit = index + 1;
  };
  // The first `limit` items always start (never slower than a plain batch of `limit`); past that, only while the gate allows.
  const canAdmit = () => inFlight.size < limit && nextAdmit < len && (nextAdmit < start + limit || canAdmitMore());

  while (canAdmit()) admit(nextAdmit);
  let failure: { error: unknown } | undefined;
  while (inFlight.size) {
    const settled = await Promise.race(inFlight.values());
    inFlight.delete(settled.index);
    ready.set(settled.index, settled);
    while (ready.has(nextCommit)) {
      const entry = ready.get(nextCommit)!;
      ready.delete(nextCommit);
      if (!entry.ok) { failure = { error: entry.error }; break; }
      commit(entry.value, items[nextCommit], nextCommit);
      nextCommit++;
    }
    if (failure) { await Promise.allSettled(inFlight.values()); break; }
    while (canAdmit()) admit(nextAdmit);
  }
  if (failure) throw failure.error;
  return nextCommit;
}
