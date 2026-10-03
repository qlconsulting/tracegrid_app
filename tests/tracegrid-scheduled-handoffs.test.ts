import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MISSION_RUNNER_PATH, verifiedRunnerRequest } from '../lib/tracegrid/conductor/runner-auth';
import { SCHEDULED_HANDOFFS, runScheduledHandoffs } from '../lib/tracegrid/conductor/scheduled-handoffs';
import { TEABLE_BUDGET_PATH, verifiedTeableBudgetRequest } from '../lib/tracegrid/intelligence/teable-budget-auth';

const secret = 'scheduled-handoff-test-secret';
const now = 1_790_000_000_000;
const env = { TEABLE_APP_TOKEN: secret, URL: 'https://tracegrid.ai' };

test('each minute hand-off is signed the way its route verifies it', async () => {
  const sent: Request[] = [];
  const results = await runScheduledHandoffs(async request => {
    sent.push(request);
    return new Response(null, { status: new URL(request.url).pathname === MISSION_RUNNER_PATH ? 202 : 204 });
  }, env, now);
  assert.deepEqual(results, [{ name: 'mission-sweep', outcome: 'accepted' }, { name: 'teable-budget-drain', outcome: 'accepted' }]);
  const byPath = new Map(await Promise.all(sent.map(async request => [new URL(request.url).pathname, { body: await request.text(), headers: request.headers }] as const)));
  const sweep = byPath.get(MISSION_RUNNER_PATH)!, drain = byPath.get(TEABLE_BUDGET_PATH)!;
  assert.equal(sweep.body, '{"action":"sweep"}');
  assert.equal(drain.body, '{"action":"drain"}');
  assert.equal(verifiedRunnerRequest(sweep.body, sweep.headers, secret, now), true);
  assert.equal(verifiedTeableBudgetRequest(drain.body, drain.headers, secret, now), true);
  assert.equal(verifiedRunnerRequest(sweep.body, sweep.headers, 'another-secret', now), false);
});

test('nothing is sent without the app token or a TraceGrid https origin', async () => {
  let calls = 0;
  const send = async () => { calls += 1; return new Response(null, { status: 202 }); };
  for (const partial of [{ URL: 'https://tracegrid.ai' }, { TEABLE_APP_TOKEN: secret }, { TEABLE_APP_TOKEN: secret, URL: 'https://example.com' }, { TEABLE_APP_TOKEN: secret, URL: 'http://tracegrid.ai' }]) {
    assert.deepEqual((await runScheduledHandoffs(send, partial, now)).map(result => result.outcome), ['unconfigured', 'unconfigured']);
  }
  assert.equal(calls, 0);
});

test('a refused or failed hand-off is reported and not retried', async () => {
  assert.deepEqual((await runScheduledHandoffs(async () => new Response(null, { status: 500 }), env, now)).map(result => result.outcome), ['http-500', 'http-500']);
  assert.deepEqual((await runScheduledHandoffs(async () => { throw new Error('network'); }, env, now)).map(result => result.outcome), ['failed', 'failed']);
});

test('the Cloudflare Worker runs both hand-offs every minute from its own entry', () => {
  const config = readFileSync('wrangler.worker.toml', 'utf8');
  assert.match(config, /^main = "workers\/cloudflare-worker\.ts"$/m);
  assert.match(config, /^\[triggers\]\ncrons = \["\* \* \* \* \*"\]$/m);
  const entry = readFileSync('workers/cloudflare-worker.ts', 'utf8');
  assert.match(entry, /async scheduled\(/);
  assert.match(entry, /runScheduledHandoffs\(request => handler\.fetch\(request, env, ctx\), env\)/);
  assert.deepEqual(SCHEDULED_HANDOFFS.map(handoff => handoff.path), [MISSION_RUNNER_PATH, TEABLE_BUDGET_PATH]);
});
