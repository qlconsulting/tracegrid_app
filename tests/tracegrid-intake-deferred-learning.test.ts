import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createDurableStore, deferredIntakeEntry } from '../lib/tracegrid/runtime/durable-store';
import { deferredLearningReview, learningEntry, INTAKE_LEARNING_DEFERRAL, type Methodology } from '../lib/tracegrid/runtime/learning';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { digest } from '../lib/tracegrid/runtime/validation';
import { generateIntakeReview } from '../lib/tracegrid/ai';
import { emptyMission } from '../lib/tracegrid/intelligence-types';
import { administrator } from './runtime-fixtures';
import { controlledLearning } from './learning-fixtures';
import { seedCommit } from './storage-fixtures';

const method = (family = 'intake:review'): Omit<Methodology, 'configurationDigest'> => ({ family, approach: 'Controlled intake preparation', steps: ['Read supplied text'], validation: ['Retain source quotes'], contract: { phase: family, version: 1 }, parameterShape: {}, revisionReason: '', addressesFailures: [] });

function database() {
  const seed = seedCommit();
  seed.state.agents.push({ id: 'a1', name: 'Mission Conductor', role: 'Orchestration', enabled: true, missionIds: [], configuration: {} });
  const rows: Commit[] = [seed];
  const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { rows.push(structuredClone(commit)); }, async completions() { return []; } };
  const learning = controlledLearning();
  return { rows, learning, store: createDurableStore(journal, learning), get state() { return rows.at(-1)!.state; } };
}

test('intake generation neither reads nor publishes learning, and repeated methods do not grow the journal', async () => {
  const db = database();
  const reviews: unknown[] = [];
  for (let run = 0; run < 3; run++) {
    await db.store.runCognitive('a1', `intake:${randomUUID()}`, method(), administrator, async review => { reviews.push(review); return { ok: true }; });
  }
  assert.deepEqual(db.learning.reads, []);
  assert.equal(db.learning.entries.length, 0);
  assert(reviews.every(review => (review as { deferred?: string }).deferred === INTAKE_LEARNING_DEFERRAL));
  const pending = db.state.pendingLearning ?? [];
  assert.equal(pending.length, 1, 'identical intake methods coalesce into one pending record');
  assert(pending[0].missionId.startsWith('intake:'));
  assert.equal(db.state.cognitiveRuns?.filter(run => run.status === 'succeeded').length, 3);

  await db.store.runCognitive('a1', `intake:${randomUUID()}`, method('intake:source-review'), administrator, async () => ({ ok: true }));
  assert.equal(db.state.pendingLearning?.length, 2, 'a different intake method keeps its own record');
});

test('the next mission stage publishes the deferred intake learning, then reviews it', async () => {
  const db = database();
  await db.store.runCognitive('a1', `intake:${randomUUID()}`, method(), administrator, async () => ({ ok: true }));
  assert.equal(db.learning.entries.length, 0);

  let reviewed = 0;
  await db.store.runCognitive('a1', `mission-${randomUUID()}`, { ...method('conductor:plan'), family: 'conductor:plan' }, administrator, async review => { reviewed = review.successCount; return { ok: true }; });
  assert.equal(db.state.pendingLearning?.length ?? 0, 0);
  assert(db.learning.entries.some(entry => entry.method.family === 'intake:review'), 'intake outcome published before the mission-stage review');
  assert(db.learning.reads.includes('a1:success') && db.learning.reads.includes('a1:failure'), 'the mission stage still performs the complete review');
  assert.equal(reviewed, 1, 'the mission-stage review includes the published intake outcome');
});

test('a mission-stage caller publishes only its own user’s intake records', () => {
  const state = seedCommit().state;
  state.cognitiveRuns = [
    { id: 'mine', subject: 'owner', agentId: 'a1', missionId: 'intake:1', status: 'succeeded', startedAt: new Date().toISOString(), method: { ...method(), configurationDigest: digest({}) }, review: deferredLearningReview('a1', { ...method(), configurationDigest: digest({}) }) },
    { id: 'theirs', subject: 'someone-else', agentId: 'a1', missionId: 'intake:2', status: 'succeeded', startedAt: new Date().toISOString(), method: { ...method(), configurationDigest: digest({}) }, review: deferredLearningReview('a1', { ...method(), configurationDigest: digest({}) }) },
  ];
  const entry = (runId: string, missionId: string) => learningEntry({ agentId: 'a1', method: { ...method(), configurationDigest: digest({}) }, runId, taskId: runId, missionId, status: 'succeeded', result: 'Controlled' });
  assert.equal(deferredIntakeEntry(state, entry('mine', 'intake:1'), 'owner'), true);
  assert.equal(deferredIntakeEntry(state, entry('theirs', 'intake:2'), 'owner'), false);
  assert.equal(deferredIntakeEntry(state, entry('mine', 'mission-1'), 'owner'), false);
});

test('mission stages still refuse a deferred review; only intake may run on one', async () => {
  const deferred = deferredLearningReview('a1', { ...method(), configurationDigest: digest({}) });
  await assert.rejects(generateIntakeReview(structuredClone(emptyMission), { review: deferred, configuration: {}, agents: [], evidence: [] }), /Mandatory learning review is missing/);
  const ai = readFileSync('lib/tracegrid/ai.ts', 'utf8');
  assert.match(ai, /const learningDeferred = Boolean\(context\?\.intakeCapabilities\) && context\?\.review\?\.deferred === INTAKE_LEARNING_DEFERRAL;/);
  assert.match(readFileSync('lib/tracegrid/conductor/clients.ts', 'utf8'), /if\(!context\.review\.reviewedAt\)throw new RuntimeFailure\('learning_unavailable'/);
});
