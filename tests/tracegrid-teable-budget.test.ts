import assert from 'node:assert/strict';
import test from 'node:test';
import { POST } from '../app/api/teable-budget/route';
import { pendingDeferredTeable, resetDeferredTeableForTests } from '../lib/tracegrid/intelligence/deferred-teable';
import { teableBudgetSignature } from '../lib/tracegrid/intelligence/teable-budget-auth';
import { readMissionRepository } from '../lib/tracegrid/mission-repository-table';
import { resetTeableBudgetForTests, takeTeableSlot, TEABLE_MIN_INTERVAL_MS } from '../lib/tracegrid/runtime/teable-budget';

test('Teable calls from either client share one slot at 8 per second', async () => {
  assert.equal(TEABLE_MIN_INTERVAL_MS, 125);
  resetTeableBudgetForTests();
  const started = Date.now();
  await takeTeableSlot();
  await takeTeableSlot();
  assert.ok(Date.now() - started >= TEABLE_MIN_INTERVAL_MS - 25);
  resetTeableBudgetForTests();
});

test('a mission repository lookup queues a refresh and does not call Teable', async () => {
  const previous = process.env.NODE_TEST_CONTEXT;
  process.env.NODE_TEST_CONTEXT = '1';
  resetDeferredTeableForTests();
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls += 1; return Response.json({ rows: [] }); }) as typeof fetch;
  try {
    assert.deepEqual(await readMissionRepository(), []);
    assert.equal(calls, 0);
    assert.equal(pendingDeferredTeable().some(job => job.kind === 'repository' && job.id === 'repository:snapshot'), true);
  } finally {
    globalThis.fetch = original;
    resetDeferredTeableForTests();
    if (previous === undefined) delete process.env.NODE_TEST_CONTEXT;
    else process.env.NODE_TEST_CONTEXT = previous;
  }
});

test('the minute drain accepts its signature and refuses a browser-shaped request', async () => {
  const previousContext = process.env.NODE_TEST_CONTEXT;
  const previousToken = process.env.TEABLE_APP_TOKEN;
  process.env.NODE_TEST_CONTEXT = '1';
  process.env.TEABLE_APP_TOKEN = 'budget-test-secret';
  const body = '{"action":"drain"}';
  const timestamp = String(Date.now());
  const headers = { 'content-type': 'application/json', 'x-tracegrid-time': timestamp, 'x-tracegrid-signature': teableBudgetSignature(body, timestamp, process.env.TEABLE_APP_TOKEN) };
  try {
    assert.equal((await POST(new Request('https://tracegrid.test/api/teable-budget', { method: 'POST', headers, body }))).status, 204);
    assert.equal((await POST(new Request('https://tracegrid.test/api/teable-budget', { method: 'POST', headers: { ...headers, 'x-tracegrid-signature': 'ab'.repeat(32) }, body }))).status, 401);
  } finally {
    if (previousContext === undefined) delete process.env.NODE_TEST_CONTEXT;
    else process.env.NODE_TEST_CONTEXT = previousContext;
    if (previousToken === undefined) delete process.env.TEABLE_APP_TOKEN;
    else process.env.TEABLE_APP_TOKEN = previousToken;
  }
});
