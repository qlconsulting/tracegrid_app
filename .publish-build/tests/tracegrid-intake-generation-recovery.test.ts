import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { nativeIntakeFixture } from './native-intake-fixtures';
import { administrator } from './runtime-fixtures';
import { emptyMission } from '../lib/tracegrid/intelligence-types';
import { boundedIntakeGeneration, intakeRecoveryCandidate, INTAKE_RELEASED_NOTICE } from '../lib/tracegrid/intake/generation-lifecycle';
import { createIntakeRecoveryHandler } from '../lib/tracegrid/intake/recovery-handler';
import { digest } from '../lib/tracegrid/runtime/validation';
import { reviewMethod, type Methodology } from '../lib/tracegrid/runtime/learning';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
const reason = 'Confirmed expired intake reservation; retain the unknown original outcome without replay.';
const method: Methodology = { family: 'intake:review', approach: 'Controlled read-only intake review', steps: ['Read supplied text'], validation: ['Retain source quotes'], contract: { phase: 'review', version: 8 }, parameterShape: {}, revisionReason: '', addressesFailures: [], configurationDigest: digest({}) };
async function orphan() {
  const db = nativeIntakeFixture(), id = randomUUID(), runId = randomUUID();
  await db.store.intakeBegin(administrator, id, 'review', { ...structuredClone(emptyMission), description: 'Assess ferry maintenance in Vancouver.' });
  db.state.intakeOperations![0].status = 'indeterminate';
  db.state.cognitiveRuns = [{ id: runId, subject: administrator.subject, agentId: 'a1', missionId: `intake:${id}`, status: 'running', startedAt: new Date(Date.now() - 86400000).toISOString(), method, review: await reviewMethod(db.learning, 'a1', method) }];
  return { db, id, runId };
}
test('explicit administrator recovery releases only the reservation without replay', async () => {
  const { db, id, runId } = await orphan(); let calls = 0;
  assert.equal((await db.store.intakeRecoveryStatus(administrator))[0].requestId, id);
  const before = structuredClone(db.state.intakeOperations);
  await db.store.recoverIntakeGeneration(administrator, runId, reason);
  assert.equal(db.state.cognitiveRuns![0].status, 'indeterminate'); assert.equal(db.state.cognitiveRuns![0].recovery?.administrator, administrator.subject); assert.deepEqual(db.state.intakeOperations, before); assert.equal(db.learning.entries.length, 0);
  const version = db.rows.length; await db.store.recoverIntakeGeneration(administrator, runId, reason); assert.equal(db.rows.length, version);
  assert.equal(await db.store.runCognitive('a1', `intake:${randomUUID()}`, method, administrator, async (_review, _configuration, signal) => { assert(signal); calls++; return 'New independent review'; }), 'New independent review');
  assert.equal(calls, 1); assert.equal(db.state.intakeOperations![0].status, 'indeterminate'); assert.equal(db.state.tasks.length, 0); assert.equal(db.state.invocations.length, 0);
});
test('an expired orphan is released automatically, never replayed, and new preparation proceeds', async () => {
  const { db, runId } = await orphan(); let calls = 0;
  assert.equal(await db.store.runCognitive('a1', `intake:${randomUUID()}`, method, administrator, async (_review, _configuration, signal) => { assert(signal); calls++; return 'New independent review'; }), 'New independent review');
  const released = db.state.cognitiveRuns!.find(run => run.id === runId)!;
  assert.equal(calls, 1); assert.equal(released.status, 'indeterminate'); assert.equal(released.error, INTAKE_RELEASED_NOTICE); assert.equal(released.recovery, undefined);
  assert.equal(db.state.intakeOperations![0].status, 'indeterminate'); assert.equal(db.learning.entries.length, 0); assert.equal(db.state.tasks.length, 0); assert.equal(db.state.invocations.length, 0);
  assert(db.state.agentHandoffs!.some(item => item.id === runId && item.learningStatus === 'not-recorded'));
});
test('a live generation still holds its lane, while source analysis and previews never block each other', async () => {
  const { db, runId } = await orphan(); const run = db.state.cognitiveRuns!.find(item => item.id === runId)!; run.startedAt = new Date().toISOString(); run.leaseExpiresAt = new Date(Date.now() + 180000).toISOString();
  await assert.rejects(() => db.store.runCognitive('a1', `intake:${randomUUID()}`, method, administrator, async () => 'unused'), /unfinished generation/);
  run.method = { ...method, family: 'intake:source-review' };
  assert.equal(await db.store.runCognitive('a1', `intake:${randomUUID()}`, { ...method, family: 'intake:cues' }, administrator, async () => 'Preview while source analysis runs'), 'Preview while source analysis runs');
  assert.equal(run.status, 'running');
});
test('a stale running preparation is superseded by a new attempt for the same inputs', async () => {
  const db = nativeIntakeFixture(), mission = { ...structuredClone(emptyMission), description: 'Assess ferry maintenance in Vancouver.' }, id = randomUUID();
  await db.store.intakeBegin(administrator, id, 'review', mission);
  assert.equal((await db.store.intakeBegin(administrator, randomUUID(), 'review', mission)).record.id, id);
  db.state.intakeOperations![0].createdAt = new Date(Date.now() - 86400000).toISOString();
  const next = randomUUID(), retried = await db.store.intakeBegin(administrator, next, 'review', mission);
  assert.equal(retried.acquired, true); assert.equal(retried.record.id, next);
  assert.equal(db.state.intakeOperations!.find(item => item.id === id)!.status, 'indeterminate'); assert.equal(db.state.intakeOperations!.find(item => item.id === id)!.error, INTAKE_RELEASED_NOTICE);
});
test('customers, wrong administrators, fresh generations and mission execution reservations cannot be recovered', async () => {
  const { db, runId } = await orphan();
  for (const actor of [{ ...administrator, role: 'user' as const }, { ...administrator, email: 'someone@example.org' }]) {
    await assert.rejects(() => db.store.intakeRecoveryStatus(actor), /administrator/i); await assert.rejects(() => db.store.recoverIntakeGeneration(actor, runId, reason), /administrator/i);
  }
  const run = db.state.cognitiveRuns![0];
  run.startedAt = new Date().toISOString(); assert.equal(intakeRecoveryCandidate(run, db.state.intakeOperations!), null); await assert.rejects(() => db.store.recoverIntakeGeneration(administrator, runId, reason));
  run.startedAt = new Date(0).toISOString(); run.missionId = 'mission-active'; await assert.rejects(() => db.store.recoverIntakeGeneration(administrator, runId, reason));
  assert.equal(run.status, 'running'); assert.equal(db.state.intakeOperations![0].status, 'indeterminate');
});
test('admin recovery endpoint authenticates, rejects cross-origin writes and records a bounded explicit reason', async () => {
  const { db, runId } = await orphan();
  const route = (actor: typeof administrator | null) => createIntakeRecoveryHandler({ authenticate: async () => actor, store: db.store });
  const request = () => new Request('https://tracegrid.test/api/intake-recovery', { method: 'POST', headers: { Origin: 'https://tracegrid.test', 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }, body: JSON.stringify({ runId, reason }) });
  assert.equal((await route(null)(new Request('https://tracegrid.test/api/intake-recovery'))).status, 401);
  assert.equal((await route({ ...administrator, role: 'user' })(request())).status, 403);
  const cross = request(); cross.headers.set('Origin', 'https://attacker.test'); cross.headers.set('Sec-Fetch-Site', 'cross-site'); assert.equal((await route(administrator)(cross)).status, 403);
  const response = await route(administrator)(request()); assert.equal(response.status, 200); assert.match(response.headers.get('Cache-Control')!, /no-store/); assert.equal(db.state.cognitiveRuns![0].status, 'indeterminate');
});
test('late generation completion cannot overwrite an administrator-recovered reservation or its original preparation', async () => {
  const db=nativeIntakeFixture(),id=randomUUID();await db.store.intakeBegin(administrator,id,'review',{...structuredClone(emptyMission),description:'Assess ferry maintenance in Vancouver.'});
  let finish!:(value:string)=>void,started!:()=>void;const waiting=new Promise<void>(resolve=>{started=resolve;});
  const active=db.store.runCognitive('a1',`intake:${id}`,method,administrator,async()=>{started();return new Promise<string>(resolve=>{finish=resolve;});});
  await waiting;const run=db.state.cognitiveRuns![0];run.startedAt=new Date(0).toISOString();run.leaseExpiresAt=new Date(180000).toISOString();
  await db.store.recoverIntakeGeneration(administrator,run.id,reason);finish('Unaccepted late output');
  await assert.rejects(active,/late result was discarded/);assert.equal(db.state.cognitiveRuns![0].status,'indeterminate');assert.equal(db.state.intakeOperations![0].status,'indeterminate');assert.equal(db.learning.entries.length,0);
});
test('generation deadline aborts the callback and does not accept late completion', async () => {
  let signal: AbortSignal | undefined, finish!: (value: string) => void;
  const operation = boundedIntakeGeneration(active => { signal = active; return new Promise<string>(resolve => { finish = resolve; }); }, 5);
  await assert.rejects(operation, /deadline elapsed/); assert.equal(signal?.aborted, true); finish('Late unaccepted result');
});
test('an explicitly interrupted new intake generation settles as indeterminate and queues its learning for the next mission stage', async () => {
  const db = nativeIntakeFixture();
  await assert.rejects(() => db.store.runCognitive('a1', `intake:${randomUUID()}`, method, administrator, async () => { throw new RuntimeFailure('timeout', 'Controlled interrupted generation', 504); }), /Controlled interrupted/);
  assert.equal(db.state.cognitiveRuns![0].status, 'indeterminate'); assert(db.state.cognitiveRuns![0].leaseExpiresAt); assert.equal(db.state.pendingLearning![0].status, 'indeterminate'); assert.equal(db.state.pendingLearning![0].outcome, 'failure'); assert.equal(db.learning.entries.length, 0);
});
