import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { deferredIntakeEntry, deferredLearningReview, learningEntry, machinePublication, LEARNING_DEFERRAL, type CognitiveRun, type Methodology } from '../lib/tracegrid/runtime/learning';
import { conductorClients } from '../lib/tracegrid/conductor/clients';
import type { Commit, Journal, RuntimeState } from '../lib/tracegrid/runtime/persistence-types';
import { digest } from '../lib/tracegrid/runtime/validation';
import { generateIntakeReview } from '../lib/tracegrid/ai';
import { emptyMission } from '../lib/tracegrid/intelligence-types';
import { traceGridCaller } from '../lib/tracegrid/conductor/auth';
import { withConductorScope } from '../lib/tracegrid/conductor/scope';
import { appendLearningEntry } from '../lib/tracegrid/runtime/learning-io';
import tables from '../lib/tracegrid/runtime/learning-tables.json';
import { administrator } from './runtime-fixtures';
import { controlledLearning } from './learning-fixtures';
import { seedCommit } from './storage-fixtures';

const method = (family = 'intake:review'): Omit<Methodology, 'configurationDigest'> => ({ family, approach: 'Controlled intake preparation', steps: ['Read supplied text'], validation: ['Retain source quotes'], contract: { phase: family, version: 1 }, parameterShape: {}, revisionReason: '', addressesFailures: [] });
const full = (family = 'intake:review'): Methodology => ({ ...method(family), configurationDigest: digest({}) });

function database() {
  const seed = seedCommit();
  seed.state.agents.push({ id: 'a1', name: 'Mission Conductor', role: 'Orchestration', enabled: true, missionIds: [], configuration: {} });
  const rows: Commit[] = [seed];
  const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { rows.push(structuredClone(commit)); }, async completions() { return []; } };
  const learning = controlledLearning();
  return { rows, learning, store: createDurableStore(journal, learning), get state() { return rows.at(-1)!.state; } };
}
const intakeRun = (id: string, subject: string, missionId: string): CognitiveRun => ({ id, subject, agentId: 'a1', missionId, status: 'succeeded', startedAt: new Date().toISOString(), method: full(), review: deferredLearningReview('a1', full()) });
const intakeEntry = (runId: string, missionId: string) => learningEntry({ agentId: 'a1', method: full(), runId, taskId: runId, missionId, status: 'succeeded', result: 'Controlled' });
const missionRun = (id: string, subject: string, ended = false) => ({ run: { id, agents: [{ id: 'a1' }] }, caller: { subject }, ...(ended ? { lifecycle: { ended: new Date().toISOString() } } : {}) }) as unknown as NonNullable<RuntimeState['conductorRuns']>[number];

test('intake generation neither reads nor publishes learning, and repeated methods do not grow the journal', async () => {
  const db = database();
  const reviews: unknown[] = [];
  for (let run = 0; run < 3; run++) {
    await db.store.runCognitive('a1', `intake:${randomUUID()}`, method(), administrator, async review => { reviews.push(review); return { ok: true }; });
  }
  assert.deepEqual(db.learning.reads, []);
  assert.equal(db.learning.entries.length, 0);
  assert(reviews.every(review => (review as { deferred?: string }).deferred === LEARNING_DEFERRAL));
  const pending = db.state.pendingLearning ?? [];
  assert.equal(pending.length, 1, 'identical intake methods coalesce into one pending record');
  assert(pending[0].missionId.startsWith('intake:'));
  assert.equal(db.state.cognitiveRuns?.filter(run => run.status === 'succeeded').length, 3);

  await db.store.runCognitive('a1', `intake:${randomUUID()}`, method('intake:source-review'), administrator, async () => ({ ok: true }));
  assert.equal(db.state.pendingLearning?.length, 2, 'a different intake method keeps its own record');
});

test('a stage of the same user\'s mission saves the intake outcome, then runs the full review that includes it', async () => {
  const db = database();
  await db.store.runCognitive('a1', `intake:${randomUUID()}`, method(), administrator, async () => ({ ok: true }));
  await db.store.learningTables('a1', administrator);
  await withConductorScope(traceGridCaller(administrator), () => db.store.learningTables('a1', administrator));
  assert.equal(db.learning.entries.length, 0, 'flushes outside a mission stage, including tool and source-retrieval flushes, leave intake outcomes waiting');

  let reviewed = 0;const before = db.learning.reads.length;
  await db.store.runCognitive('a1', `mission-${randomUUID()}`, { ...method('conductor:plan'), family: 'conductor:plan' }, administrator, async review => { reviewed = review.successCount; return { ok: true }; });
  assert.equal(db.state.pendingLearning?.length ?? 0, 0);
  assert(db.learning.entries.some(entry => entry.method.family === 'intake:review'), 'intake outcome saved before the mission-stage review');
  const stageReads = db.learning.reads.slice(before);
  assert(stageReads.includes('a1:success') && stageReads.includes('a1:failure'), 'the mission stage still performs the complete review');
  assert.equal(reviewed, 1, 'the mission-stage review includes the saved intake outcome');
});

test('an intake outcome belongs to its own user and is published only once that user\'s mission is under way', () => {
  const state = seedCommit().state;
  state.cognitiveRuns = [intakeRun('mine', 'owner', 'intake:1'), intakeRun('theirs', 'someone-else', 'intake:2')];
  assert.equal(deferredIntakeEntry(state.cognitiveRuns, intakeEntry('mine', 'intake:1'), 'owner'), true);
  assert.equal(deferredIntakeEntry(state.cognitiveRuns, intakeEntry('theirs', 'intake:2'), 'owner'), false);
  assert.equal(deferredIntakeEntry(state.cognitiveRuns, intakeEntry('mine', 'intake:other'), 'owner'), false);
  assert.equal(deferredIntakeEntry(state.cognitiveRuns, intakeEntry('mine', 'mission-1'), 'owner'), false);

  assert.equal(machinePublication(state, intakeEntry('mine', 'intake:1'), 'owner'), false, 'no mission has started');
  state.conductorRuns = [missionRun('mission-1', 'owner', true)];
  assert.equal(machinePublication(state, intakeEntry('mine', 'intake:1'), 'owner'), false, 'an ended mission cannot publish intake outcomes');
  state.conductorRuns.push(missionRun('mission-2', 'owner'));
  assert.equal(machinePublication(state, intakeEntry('mine', 'intake:1'), 'owner'), true);
  assert.equal(machinePublication(state, intakeEntry('theirs', 'intake:2'), 'owner'), false, 'another user\'s intake outcome');
  assert.equal(deferredIntakeEntry(state.cognitiveRuns, intakeEntry('mine', 'intake:1'), 'tracegrid-user:owner'), true, 'a mission handler acts as its account\'s caller subject');
  state.conductorRuns = [missionRun('mission-3', 'tracegrid-user:owner')];
  assert.equal(machinePublication(state, intakeEntry('mine', 'intake:1'), 'tracegrid-user:owner'), true);
  assert.equal(machinePublication(state, intakeEntry('theirs', 'intake:2'), 'tracegrid-user:owner'), false);
  state.conductorRuns.push(missionRun('mission-2', 'owner'));
  assert.equal(machinePublication(state, learningEntry({ agentId: 'a1', method: full('conductor:plan'), runId: 'r', taskId: 'r', missionId: 'mission-2', status: 'succeeded', result: 'Controlled' }), 'owner'), true, 'the mission\'s own outcome');
  assert.equal(machinePublication(state, learningEntry({ agentId: 'a1', method: full('conductor:plan'), runId: 'r', taskId: 'r', missionId: 'mission-2', status: 'succeeded', result: 'Controlled' }), 'someone-else'), false);
});

test('the learning storage boundary lets a mission handler save its user\'s intake outcome only while that user\'s mission is under way', async () => {
  const caller = traceGridCaller(administrator);
  const state = seedCommit().state;
  const entry = intakeEntry('mine', 'intake:boundary');
  state.cognitiveRuns = [intakeRun('mine', administrator.subject, 'intake:boundary')];
  state.pendingLearning = [entry];
  const posts: string[] = [];
  const previous = { url: process.env.TEABLE_API_URL, token: process.env.TEABLE_APP_TOKEN }, originalFetch = globalThis.fetch;
  process.env.TEABLE_API_URL = 'https://storage.example.test'; process.env.TEABLE_APP_TOKEN = 'controlled-test-token';
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    if (href.endsWith('/sql-query')) {
      const sql = JSON.parse(String(init?.body)).sql as string;
      return Response.json({ rows: sql.includes('tblxoLPeQMQt0CYUwoF') ? [{ State: JSON.stringify({ version: 7, commitId: randomUUID(), state }), Revision: 7 }] : [] });
    }
    posts.push(href);
    return Response.json({ records: [{ id: 'recControlled', fields: {} }] });
  }) as typeof fetch;
  try {
    const save = () => withConductorScope(caller, () => appendLearningEntry(entry));
    await assert.rejects(save, /limited to this caller/, 'intake alone cannot publish');
    state.conductorRuns = [missionRun('mission-boundary', caller.subject)];
    await save();
    assert.deepEqual(posts.map(href => href.split('/table/')[1]), [`${tables.a1.success.id}/record`]);
    state.cognitiveRuns = [intakeRun('mine', 'someone-else', 'intake:boundary')];
    await assert.rejects(save, /limited to this caller/, 'another user\'s intake outcome');
    assert.equal(posts.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of [['TEABLE_API_URL', previous.url], ['TEABLE_APP_TOKEN', previous.token]] as const) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});

test('only intake, planning and plan review may run on a deferred receipt, and none of them carries learning into a prompt', async () => {
  const deferred = deferredLearningReview('a1', full());
  await assert.rejects(generateIntakeReview(structuredClone(emptyMission), { review: deferred, configuration: {}, agents: [], evidence: [] }), /Mandatory learning review is missing/);
  const stage = (phase: 'plan' | 'validate') => conductorClients.generate(phase, {}, { review: deferred, configuration: {} } as unknown as Parameters<typeof conductorClients.generate>[2]);
  await assert.rejects(stage('validate'), /mandatory learning review/, 'execution phases require a completed review');
  await assert.rejects(stage('plan'), (error: Error) => !/learning/i.test(error.message), 'planning accepts the deferred receipt');
  const ai = readFileSync('lib/tracegrid/ai.ts', 'utf8'), clients = readFileSync('lib/tracegrid/conductor/clients.ts', 'utf8');
  assert.match(ai, /\$\{learningDeferred \? '' : `MANDATORY LEARNING REVIEW:/, 'intake prompts carry no learning text');
  assert.match(clients, /\.\.\.\(learningDeferred\?\{\}:\{mandatoryLearning:context\.review\}\)/);
  assert.match(clients, /\.\.\.\(context\.review\.deferred===LEARNING_DEFERRAL\?\{\}:\{reasoning:\{learning:context\.review\}\}\)/);
  assert.doesNotMatch(readFileSync('lib/tracegrid/intake/axiom.ts', 'utf8'), /learning:context\.review/);
  assert.doesNotMatch(readFileSync('lib/tracegrid/intake/service.ts', 'utf8'), /learningMethod|Success and Failure learning/);
});
