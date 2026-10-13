import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MISSION_RUNNER_PATH, verifiedRunnerRequest } from '../lib/tracegrid/conductor/runner-auth';
import { SCHEDULED_HANDOFFS, runScheduledHandoffs, startLocalMissionSweep } from '../lib/tracegrid/conductor/scheduled-handoffs';
import { missionRunnerOrigin } from '../lib/tracegrid/conductor/runner-auth';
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

const localSweep = Symbol.for('tracegrid.local-mission-sweep');
const stopLocalSweep = (timer?: ReturnType<typeof setInterval>) => { clearInterval(timer); delete (globalThis as Record<symbol, unknown>)[localSweep]; };

test('next dev sends itself the signed mission sweep, scoped to its own missions, each interval and one at a time', async () => {
  const sent: Request[] = [];
  let release = () => {};
  const timer = startLocalMissionSweep({ every: 20, env: { TEABLE_APP_TOKEN: secret }, send: async request => { sent.push(request); await new Promise<void>(resolve => { release = resolve; }); return new Response(null, { status: 202 }); } });
  try {
    assert.equal(startLocalMissionSweep({ every: 20 }), timer, 'one sweep per server');
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(sent.length, 1, 'a sweep still answering is not overlapped');
    release();
    await new Promise(resolve => setTimeout(resolve, 60));
    assert.ok(sent.length >= 2);
    const request = sent[0], body = await request.text();
    assert.equal(request.method, 'POST');
    assert.equal(new URL(request.url).origin, missionRunnerOrigin());
    assert.equal(new URL(request.url).pathname, MISSION_RUNNER_PATH);
    // Scoped to the missions this server has run.
    assert.equal(body, '{"action":"sweep","scope":"local"}');
    assert.equal(verifiedRunnerRequest(body, request.headers, secret), true);
  } finally { release(); stopLocalSweep(timer); }
});

test('without the app token next dev sends no sweep', async () => {
  let calls = 0;
  const timer = startLocalMissionSweep({ every: 10, env: {}, send: async () => { calls += 1; return new Response(null, { status: 202 }); } });
  try { await new Promise(resolve => setTimeout(resolve, 60)); assert.equal(calls, 0); } finally { stopLocalSweep(timer); }
});

test('only next dev starts the local sweep; the Worker keeps its own trigger', () => {
  const source = readFileSync('instrumentation.ts', 'utf8');
  assert.match(source, /export async function register\(\)/);
  assert.match(source, /if \(process\.env\.NEXT_RUNTIME === 'nodejs' && process\.env\.NODE_ENV === 'development'\) \{/);
  assert.match(source, /startLocalMissionSweep\(\);/);
});

test('the runner route accepts the local scope only on a sweep', () => {
  const route = readFileSync('app/api/missions/worker.json/route.ts', 'utf8');
  assert.match(route, /z\.object\(\{ action: z\.literal\('sweep'\), scope: z\.literal\('local'\)\.optional\(\) \}\)\.strict\(\)/);
  assert.match(route, /missionRunner\.pending\(job\.scope === 'local' \? localMissionRuns\(\) : undefined\)/);
});
