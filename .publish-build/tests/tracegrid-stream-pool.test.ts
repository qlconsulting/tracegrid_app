import assert from 'node:assert/strict';
import { test } from 'node:test';
import { streamInOrder } from '../lib/tracegrid/conductor/stream-pool';

/** A promise plus its resolve/reject, so a test can settle items in any order it likes. */
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('commits every item once, in ascending index order, even when runs finish out of order', async () => {
  const items = Array.from({ length: 10 }, (_, i) => i);
  const gates = items.map(() => deferred<number>());
  const committed: number[] = [];
  const done = streamInOrder({
    items, start: 0, limit: 4,
    run: (_item, index) => gates[index].promise,
    commit: (_result, _item, index) => committed.push(index),
  });
  // Resolve in a deliberately scrambled order; commits must still be 0..9 in order.
  for (const index of [3, 1, 0, 2, 5, 4, 7, 6, 9, 8]) gates[index].resolve(index);
  const next = await done;
  assert.equal(next, 10);
  assert.deepEqual(committed, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('never exceeds the concurrency limit, and keeps the pool full while work remains', async () => {
  const items = Array.from({ length: 20 }, (_, i) => i);
  let active = 0, peak = 0;
  const next = await streamInOrder({
    items, start: 0, limit: 5,
    run: async () => { active++; peak = Math.max(peak, active); await Promise.resolve(); await Promise.resolve(); active--; },
    commit: () => {},
  });
  assert.equal(next, 20);
  assert.equal(peak, 5, 'at most `limit` run at once');
});

test('always starts the first `limit` even when the budget gate is closed, then stops', async () => {
  const items = Array.from({ length: 50 }, (_, i) => i);
  let started = 0;
  const next = await streamInOrder({
    items, start: 0, limit: 32,
    canAdmitMore: () => false, // no refill past the initial fill
    run: async (_item) => { started++; },
    commit: () => {},
  });
  assert.equal(next, 32, 'exactly the first `limit` are processed when refill is disallowed');
  assert.equal(started, 32);
});

test('refills past `limit` only while the budget gate stays open', async () => {
  const items = Array.from({ length: 100 }, (_, i) => i);
  let processed = 0;
  const next = await streamInOrder({
    items, start: 0, limit: 10,
    canAdmitMore: () => processed < 40, // allow refill until 40 have been processed
    run: async () => { processed++; },
    commit: () => {},
  });
  // The first 10 always start; refill continues while the gate is open, so it stops shortly after 40, never all 100.
  assert.ok(next >= 40 && next < 100, `stopped mid-queue at ${next}`);
});

test('resumes from a start offset without touching earlier items', async () => {
  const items = Array.from({ length: 10 }, (_, i) => i);
  const committed: number[] = [];
  const next = await streamInOrder({
    items, start: 6, limit: 4,
    run: async (item) => item,
    commit: (_r, _i, index) => committed.push(index),
  });
  assert.equal(next, 10);
  assert.deepEqual(committed, [6, 7, 8, 9]);
});

test('a rejecting run rethrows and commits the contiguous successes before it', async () => {
  const items = Array.from({ length: 6 }, (_, i) => i);
  const committed: number[] = [];
  await assert.rejects(
    streamInOrder({
      items, start: 0, limit: 6,
      run: async (_item, index) => { if (index === 3) throw new Error('boom'); return index; },
      commit: (_r, _i, index) => committed.push(index),
    }),
    /boom/,
  );
  assert.deepEqual(committed, [0, 1, 2], 'commits stop at the failing index, in order');
});

test('start at or past the end commits nothing', async () => {
  let ran = false;
  const next = await streamInOrder({
    items: [1, 2, 3], start: 3, limit: 4,
    run: async () => { ran = true; }, commit: () => {},
  });
  assert.equal(next, 3);
  assert.equal(ran, false);
});
