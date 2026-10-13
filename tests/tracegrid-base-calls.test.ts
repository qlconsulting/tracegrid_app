import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { baseCapturedByPrimary, baseKey, interruptedBaseCalls, migrateSlotKeys, publicPageBaseCalls, runningBaseCall, slotKey, socialCrawlBaseCalls } from '../lib/tracegrid/conductor/base-calls';
import { BASE_READS_CUT_OFF, continuableLapse, INTERRUPTED_EXECUTION } from '../lib/tracegrid/conductor/store';
import { SEARCH_AGAIN_DIRECTIVE } from '../lib/tracegrid/conductor/search-policy';
import { extractTaskText } from '../lib/tracegrid/conductor/source-handoff';
import { rescopeTaskText } from '../lib/tracegrid/conductor/validation-handoff';
import { hasUnsettledWork } from '../lib/tracegrid/runtime/lifecycle';
import type { InitialCall } from '../lib/tracegrid/agents/public-page-initial';
import { beginReview, owner, ownerCaller, planEnvironment } from './plan-review-fixtures';

const search = { agentId: 'a3', toolId: 'tool', duty: 'search' as const, task: 'Find public ferry notices.' };
const replica = (sourceRef: string, task = extractTaskText(sourceRef)) => ({ ...search, duty: 'extract' as const, sourceRef, task });

test('a slot keeps its identity when the search-again note is appended', () => {
  assert.equal(slotKey(search), slotKey({ ...search, task: `${search.task} ${SEARCH_AGAIN_DIRECTIVE}` }));
  assert.equal(baseKey(search), baseKey({ ...search, task: `${search.task} ${SEARCH_AGAIN_DIRECTIVE}` }));
  assert.notEqual(slotKey(replica('https://a.example/1')), slotKey(replica('https://a.example/2')));
});

test('base reads are keyed without the tool, so moving a slot to another tool never sends them again', () => {
  assert.notEqual(slotKey(search), slotKey({ ...search, toolId: 'other-tool' }), 'exhaustion attempts stay per tool');
  assert.equal(baseKey(search), baseKey({ ...search, toolId: 'other-tool' }));
  assert.notEqual(baseKey(search), baseKey({ ...search, agentId: 'a4' }), 'another agent runs its own base reads');
});

test('only replicas the conductor opened for a claimed source skip base reads; planned tasks run them', () => {
  assert.equal(baseCapturedByPrimary(search), false, 'the primary search runs the base reads');
  assert.equal(baseCapturedByPrimary(replica('https://a.example/1')), true, 'a source a search claimed');
  assert.equal(baseCapturedByPrimary(replica('https://a.example/link', extractTaskText('https://a.example/link', true))), true, 'a page link');
  assert.equal(baseCapturedByPrimary(replica('https://a.example/out', rescopeTaskText('https://a.example/out'))), true, 'a scope return');
  assert.equal(baseCapturedByPrimary(replica('https://planned.example/', 'Read the planned agency notice.')), false, 'a planned extract is a primary task');
  assert.equal(baseCapturedByPrimary(replica('https://a.example/1', extractTaskText('https://a.example/2'))), false, 'the text must own this same source');
  assert.equal(baseCapturedByPrimary({ ...search, task: extractTaskText('https://a.example/1') }), false, 'a search is never a replica');
});

test('every base call is recorded with its outcome, and only collected results become evidence', () => {
  const running = runningBaseCall({ missionId: 'm1', agentId: 'a3', slot: 'base:x', taskId: 'base:m1:x' });
  const call = (status: number, collected: boolean, reason?: InitialCall['reason']): InitialCall => ({ provider: 'notte', method: 'POST', url: 'https://api.notte.cc/search', status, collected, kept: collected ? { results: [{ url: 'https://example.org' }] } : null, ...(reason ? { reason } : {}) });
  const recorded = publicPageBaseCalls(running, [call(200, true), call(500, false), call(0, false, 'timeout'), call(0, false, 'no-credential'), call(200, false), call(0, false, 'refused'), call(0, false), call(0, false, 'dropped')]);
  assert.deepEqual(recorded.calls.map(item => item.status), ['succeeded', 'failed', 'indeterminate', 'blocked', 'failed', 'blocked', 'failed', 'indeterminate']);
  assert.deepEqual(recorded.calls.map(item => item.error?.code ?? null), [null, 'provider_error', 'timeout', 'not_configured', 'unavailable', 'permission_denied', 'provider_error', 'provider_error']);
  assert.equal(recorded.evidence.length, 1);
  assert.equal(recorded.evidence[0].invocationId, recorded.calls[0].id);
  assert.equal(recorded.evidence[0].connectionId, 'base-api');
  assert.equal(recorded.calls[0].toolId, 'base:notte');
  assert(recorded.calls.every(item => item.kind === 'base' && item.slot === 'base:x' && item.finishedAt));
  assert(recorded.calls.slice(1).every(item => !item.evidenceIds), 'no evidence is attached to a call that collected nothing');
});

test('Signal Monitor base posts are kept as evidence instead of being dropped', () => {
  const running = runningBaseCall({ missionId: 'm1', agentId: 'a4', slot: 'base:y', taskId: 'base:m1:y' });
  const recorded = socialCrawlBaseCalls(running, [{ platform: 'tiktok', path: '/v1/tiktok/profile/videos', status: 200, success: true, errorType: null, creditsUsed: 1, requestId: 'r1', posts: [{ id: 'p1' } as never] }, { platform: 'tiktok', path: '/v1/tiktok/profile/videos', status: 429, success: false, errorType: 'rate_limited', creditsUsed: 0, requestId: 'r2', posts: [] }]);
  assert.deepEqual(recorded.calls.map(item => item.status), ['succeeded', 'failed']);
  assert.equal(recorded.evidence.length, 1);
  assert.deepEqual((recorded.evidence[0].data as { posts: unknown[] }).posts, [{ id: 'p1' }]);
  // Two pages: the first answered with a post, the second failed without an answer. Both outcomes are recorded.
  const partial = socialCrawlBaseCalls(running, [{ platform: 'tiktok', path: '/v1/tiktok/profile/videos', status: 200, success: true, errorType: null, creditsUsed: 1, requestId: 'r3', posts: [{ id: 'p2' } as never], failure: 'dropped' }]);
  assert.deepEqual(partial.calls.map(item => item.status), ['succeeded', 'indeterminate']);
  assert.equal(partial.evidence.length, 1, 'posts read before the failure are kept');
  // The last page answered without success after a page of posts: the posts stay evidence and the failure is its own record.
  const refused = socialCrawlBaseCalls(running, [{ platform: 'tiktok', path: '/v1/tiktok/profile/videos', status: 200, success: false, errorType: 'rate_limited', creditsUsed: 0, requestId: 'r4', posts: [{ id: 'p3' } as never] }]);
  assert.deepEqual(refused.calls.map(item => item.status), ['succeeded', 'failed']);
  assert.match(refused.calls[1].error?.message ?? '', /rate_limited/);
});

test('a base call the step window had no room for was never attempted, so it gets no record', () => {
  const running = runningBaseCall({ missionId: 'm1', agentId: 'a3', slot: 'base:z', taskId: 'base:m1:z' });
  const recorded = publicPageBaseCalls(running, [{ provider: 'notte', method: 'POST', url: 'https://api.notte.cc/search', status: 0, collected: false, kept: null, exhausted: true, reason: 'timeout' }, { provider: 'search1api', method: 'POST', url: 'https://api.search1api.com/search', status: 0, collected: false, kept: null, exhausted: true, reason: 'not-started' }]);
  assert.deepEqual(recorded.calls.map(item => [item.toolId, item.status]), [['base:notte', 'indeterminate']]);
});

test('per-slot state saved under plan positions moves to the slot at that position, once', () => {
  const first = { ...search, task: 'Find ferry schedule changes.' }, second = { agentId: 'a4', toolId: 'social', duty: 'search' as const, task: 'Watch ferry operator posts.' };
  const marker = [{ toolId: 'a4-base', agentId: 'a4', reason: 'Base tools ran first.' }], tried = [{ toolId: 'tool', agentId: 'a3', reason: 'No usable answer.' }];
  const flow = { plan: { tasks: [first, second] }, toolAttempts: { '0': tried, 'base:1': marker, 'slot:kept': tried }, searchAgain: { 'a3:0': 2, 'a4:0': 1 }, searchContinuations: { 'a4:1': 3 } };
  migrateSlotKeys(flow);
  assert.deepEqual(flow.toolAttempts, { 'slot:kept': tried, [`slot:${slotKey(first)}`]: tried, [baseKey(second)]: marker });
  assert.deepEqual(flow.searchAgain, { 'a4:0': 1, [`again:${slotKey(first)}`]: 2 }, 'a counter whose agent does not match its position is left alone');
  assert.deepEqual(flow.searchContinuations, { [`continue:${slotKey(second)}`]: 3 });
  const once = structuredClone(flow);
  migrateSlotKeys(flow);
  assert.deepEqual(flow, once, 'running it again changes nothing');
  const newer = { plan: { tasks: [first] }, toolAttempts: { '0': tried, [`slot:${slotKey(first)}`]: marker } };
  migrateSlotKeys(newer);
  assert.deepEqual(newer.toolAttempts, { [`slot:${slotKey(first)}`]: marker }, 'a value already saved under the slot key is kept');
});

test('base reads are saved as they start and finish, kept for validation, listed in the registry, and settled if the step lapses', async () => {
  const env = planEnvironment();
  const id = await beginReview(env);
  const claimed = await env.store.conductorClaimStep(ownerCaller, id, randomUUID());
  assert.equal(claimed.acquired, true);
  const token = claimed.record.token;
  const running = runningBaseCall({ missionId: id, agentId: 'a3', slot: 'base:slot-1', taskId: `base:${id}:slot-1` });
  const marker = [{ toolId: 'a3-base', agentId: 'a3', reason: 'Base tools ran first.' }];
  await env.store.conductorBaseCalls(ownerCaller, id, token, { start: { call: running, markerKey: 'base:slot-1', marker } });
  const record = () => env.state.conductorRuns!.find(item => item.run.id === id)!;
  assert.deepEqual(record().workflow!.toolAttempts!['base:slot-1'], marker, 'the marker is saved before any call is sent');
  assert.equal(env.state.baseCalls!.find(item => item.id === running.id)!.status, 'running');
  const after = Date.parse(record().deadline) + 16000;
  assert.equal(continuableLapse(env.state, record(), after), false, 'running base reads keep a lapsed step from continuing');

  const recorded = publicPageBaseCalls(running, [{ provider: 'rtrvr', method: 'POST', url: 'https://api.rtrvr.ai/scrape', status: 200, collected: true, kept: { pages: [{ url: 'https://example.org/notice', text: 'Ferry notice' }] } }]);
  assert.equal(await env.store.conductorBaseCalls(ownerCaller, id, token, { finish: { runningId: running.id, ...recorded } }), true);
  assert.equal(env.state.baseCalls!.some(item => item.id === running.id), false, 'the running record is replaced');
  assert.equal(env.state.baseCalls!.filter(item => item.missionId === id).length, 1);
  const evidence = await env.store.conductorEvidence(ownerCaller, id);
  assert.deepEqual(evidence.map(item => item.id), recorded.evidence.map(item => item.id), 'base evidence survives the next collection read');
  const registry = await env.store.registry(owner);
  assert(registry.invocations.some(item => item.id === recorded.calls[0].id && item.status === 'succeeded'));
  assert(registry.evidence.some(item => item.id === recorded.evidence[0].id));

  const second = runningBaseCall({ missionId: id, agentId: 'a3', slot: 'base:slot-2', taskId: `base:${id}:slot-2` });
  await env.store.conductorBaseCalls(ownerCaller, id, token, { start: { call: second, markerKey: 'base:slot-2', marker } });
  const saved = record();
  saved.deadline = new Date(Date.now() - 20000).toISOString();
  saved.workflow!.activeCommand = { ...saved.workflow!.activeCommand!, until: saved.deadline };
  const next = await env.store.conductorClaimStep(ownerCaller, id, randomUUID());
  assert.equal(next.acquired, true);
  const settled = env.state.baseCalls!.find(item => item.id === second.id)!;
  assert.equal(settled.status, 'indeterminate', 'some calls may have been sent, so the outcome is uncertain, not failed');
  assert.equal(settled.error?.message, INTERRUPTED_EXECUTION);
  assert.deepEqual(record().workflow!.toolAttempts!['base:slot-2'], marker, 'the settled slot keeps its marker, so its reads are not repeated');
  await assert.rejects(env.store.conductorBaseCalls(ownerCaller, id, token, { finish: { runningId: second.id, calls: [], evidence: [] } }), /reservation changed/, 'the old step cannot save over the new one');
  assert.equal(await env.store.conductorBaseCalls(ownerCaller, id, next.record.token, { finish: { runningId: second.id, ...publicPageBaseCalls(second, []) } }), false, 'a late result is not saved over the settled record');
  assert.equal(env.state.baseCalls!.find(item => item.id === second.id)!.status, 'indeterminate');
});

test('base reads that stop with an error are saved as one uncertain record, not dropped', async () => {
  const env = planEnvironment();
  const id = await beginReview(env);
  const token = (await env.store.conductorClaimStep(ownerCaller, id, randomUUID())).record.token;
  const running = runningBaseCall({ missionId: id, agentId: 'a4', slot: 'base:slot-5', taskId: `base:${id}:slot-5` });
  await env.store.conductorBaseCalls(ownerCaller, id, token, { start: { call: running, markerKey: 'base:slot-5', marker: [{ toolId: 'a4-base', agentId: 'a4', reason: 'Base tools ran first.' }] } });
  assert.equal(await env.store.conductorBaseCalls(ownerCaller, id, token, { finish: { runningId: running.id, ...interruptedBaseCalls(running) } }), true);
  const saved = env.state.baseCalls!.filter(item => item.missionId === id);
  assert.deepEqual(saved.map(item => [item.id, item.status]), [[running.id, 'indeterminate']]);
  assert((await env.store.registry(owner)).invocations.some(item => item.id === running.id && item.status === 'indeterminate'), 'it is listed as an unsuccessful retrieval');
});

test('reconciling an expired step saves its running base reads as uncertain, so a cancelled mission can close', async () => {
  const env = planEnvironment();
  const id = await beginReview(env);
  const token = (await env.store.conductorClaimStep(ownerCaller, id, randomUUID())).record.token;
  const running = runningBaseCall({ missionId: id, agentId: 'a3', slot: 'base:slot-6', taskId: `base:${id}:slot-6` });
  await env.store.conductorBaseCalls(ownerCaller, id, token, { start: { call: running, markerKey: 'base:slot-6', marker: [{ toolId: 'a3-base', agentId: 'a3', reason: 'Base tools ran first.' }] } });
  const record = () => env.state.conductorRuns!.find(item => item.run.id === id)!;
  // The step's process ends here without saving, its window expires, and the owner cancels.
  record().deadline = new Date(Date.now() - 60000).toISOString();
  record().workflow!.activeCommand = { ...record().workflow!.activeCommand!, until: record().deadline };
  await env.store.conductorCancel(ownerCaller, id, owner);
  assert.equal(Boolean(record().lifecycle?.ended), false, 'cancellation waits for the step');
  await env.store.conductorReconcile(ownerCaller, id, 'Owner closes the expired step.', owner);
  const settled = env.state.baseCalls!.find(item => item.id === running.id)!;
  assert.equal(settled.status, 'indeterminate');
  assert.equal(settled.error?.message, BASE_READS_CUT_OFF);
  assert.equal(record().run.status, 'cancelled');
  assert.equal(Boolean(record().lifecycle?.ended), true);
});

test('finished base reads whose own save failed are saved by the step checkpoint with their evidence, once, and not once the step is closed', async () => {
  const env = planEnvironment();
  const id = await beginReview(env);
  const claim = async () => (await env.store.conductorClaimStep(ownerCaller, id, randomUUID())).record.token;
  const record = () => env.state.conductorRuns!.find(item => item.run.id === id)!;
  const kept: InitialCall = { provider: 'notte', method: 'POST', url: 'https://api.notte.cc/search', status: 200, collected: true, kept: { results: [{ url: 'https://example.org/notice' }] } };
  const begin = async (token: string, slot: string) => {
    const running = runningBaseCall({ missionId: id, agentId: 'a3', slot, taskId: `base:${id}:${slot}` });
    await env.store.conductorBaseCalls(ownerCaller, id, token, { start: { call: running, markerKey: slot, marker: [{ toolId: 'a3-base', agentId: 'a3', reason: 'Base tools ran first.' }] } });
    return { runningId: running.id, ...publicPageBaseCalls(running, [kept]) };
  };
  // The finished reads' own save failed; the step kept their evidence and checkpoints with them.
  let token = await claim();
  const unsaved = await begin(token, 'base:slot-1');
  // The step's collection: the saved evidence and what its base reads returned.
  const checkpoint = (finishes: typeof unsaved[]) => {
    const collection = [...new Map([...(record().collection ?? []), ...finishes.flatMap(item => item.evidence)].map(item => [item.id, item])).values()];
    return env.store.conductorCheckpoint(ownerCaller, id, token, structuredClone({ run: record().run, workflow: record().workflow, collection }), finishes);
  };
  await checkpoint([unsaved]);
  const saved = env.state.baseCalls!.filter(item => item.missionId === id);
  assert.deepEqual(saved.map(item => [item.id, item.status]), [[unsaved.calls[0].id, 'succeeded']], 'the running record is replaced by the finished one, not cut off');
  assert.deepEqual(saved[0].evidenceIds, [unsaved.evidence[0].id]);
  assert.deepEqual(record().collection!.map(item => item.id), [unsaved.evidence[0].id], 'the evidence is saved once, with the base read that collected it');
  // A save that storage did not answer may have landed after all: the next step's checkpoint carrying it again adds nothing.
  token = await claim();
  const landed = await begin(token, 'base:slot-2');
  await env.store.conductorBaseCalls(ownerCaller, id, token, { finish: landed });
  await checkpoint([unsaved, landed]);
  assert.deepEqual(env.state.baseCalls!.filter(item => item.missionId === id).map(item => item.status), ['succeeded', 'succeeded']);
  assert.equal(record().collection!.length, 2);
  // A step a reconciliation closed cannot checkpoint: its reads keep the cut-off outcome, and their late results are not saved.
  token = await claim();
  const late = await begin(token, 'base:slot-3');
  record().deadline = new Date(Date.now() - 60000).toISOString();
  record().workflow!.activeCommand = { ...record().workflow!.activeCommand!, until: record().deadline };
  await env.store.conductorReconcile(ownerCaller, id, 'Owner closes the expired step.', owner);
  const closed = env.state.baseCalls!.find(item => item.id === late.runningId)!;
  assert.equal(closed.status, 'indeterminate');
  await assert.rejects(checkpoint([late]), { code: 'permission_denied' }, 'the closed step cannot checkpoint');
  assert.equal(env.state.baseCalls!.some(item => item.id === late.calls[0].id), false);
});

test('base reads still running when their step checkpoints are settled as uncertain and do not hold the mission open', async () => {
  const env = planEnvironment();
  const id = await beginReview(env);
  const claimed = await env.store.conductorClaimStep(ownerCaller, id, randomUUID());
  const token = claimed.record.token;
  const running = runningBaseCall({ missionId: id, agentId: 'a4', slot: 'base:slot-3', taskId: `base:${id}:slot-3` });
  const marker = [{ toolId: 'a4-base', agentId: 'a4', reason: 'Base tools ran first.' }];
  await env.store.conductorBaseCalls(ownerCaller, id, token, { start: { call: running, markerKey: 'base:slot-3', marker } });
  const record = env.state.conductorRuns!.find(item => item.run.id === id)!;
  await env.store.conductorCheckpoint(ownerCaller, id, token, structuredClone({ run: record.run, workflow: record.workflow, collection: record.collection }));
  const settled = env.state.baseCalls!.find(item => item.id === running.id)!;
  assert.equal(settled.status, 'indeterminate');
  assert.equal(settled.error?.message, BASE_READS_CUT_OFF);
  assert.ok(settled.finishedAt);
  const saved = env.state.conductorRuns!.find(item => item.run.id === id)!;
  assert.equal(hasUnsettledWork(env.state, saved), false, 'an uncertain base read does not hold the mission open');
  assert.deepEqual(saved.workflow!.toolAttempts!['base:slot-3'], marker, 'the slot keeps its marker, so the reads are not sent again');
  assert.equal((await env.store.conductorClaimStep(ownerCaller, id, randomUUID())).acquired, true, 'the next step starts');
});
