import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { emptyMission, type Mission } from '../lib/tracegrid/intelligence-types';
import { nativeIntakeFixture } from './native-intake-fixtures';
import { administrator } from './runtime-fixtures';
import { createIntakeService } from '../lib/tracegrid/intake/service';
import { createIntakeHandler } from '../lib/tracegrid/intake/handler';
import { IntakeDispatchError, decodeIntakeJob, encodeIntakeJob, intakeJobSchema, intakeRunnerSignature, verifiedIntakeRequest, type IntakeJob } from '../lib/tracegrid/intake/runner';
import { runnerSignature } from '../lib/tracegrid/conductor/runner-auth';
import { retainHistory } from '../lib/tracegrid/runtime/history-retention';
import { intakeConfiguration } from '../lib/tracegrid/intake/intake-configuration';
import { contextToolkit } from '../lib/tracegrid/chat/context-tools';
import { intakeContext } from '../lib/tracegrid/governance/intake-context';
import { createIntakePreparer } from '../lib/tracegrid/intake/request-client';
import { groundQualification } from '../lib/tracegrid/intake/qualification';
import { normalizeIntakeReviewResponse } from '../lib/tracegrid/intake/generation-response';
import { publicIntakeError } from '../lib/tracegrid/intake/public-status';
import type { StoredIntakeOperation } from '../lib/tracegrid/intake/contracts';
import type { RuntimeState } from '../lib/tracegrid/runtime/persistence-types';

const draft = (): Mission => ({ ...structuredClone(emptyMission), intake: { axiomEnabled: false, draft: 'What are the latest updates about ferry maintenance in Vancouver?' } });
const qualification = (mission: Mission) => groundQualification(normalizeIntakeReviewResponse({ answer: 'I can prepare a current briefing after you confirm the scope.', chatUpdates: { suggestions: {} } }, true), mission);
const retrieval = { retrievePublic: async () => { throw Error('Source retrieval is not part of this test.'); } };
const post = (body: object) => new Request('https://tracegrid.test/api/intake', { method: 'POST', headers: { Origin: 'https://tracegrid.test', 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
function environment(dispatch?: (job: IntakeJob) => Promise<void>) {
  const db = nativeIntakeFixture(); let calls = 0;
  const service = createIntakeService(db.store, { review: async mission => { calls++; return qualification(mission); }, prompt: async () => { throw Error('Prompt generation is not part of this test.'); } });
  return { db, service, handler: createIntakeHandler({ authenticate: async () => administrator, store: db.store, service, retrieval, dispatch }), get calls() { return calls; } };
}

test('a generation request reserves, hands off to background work and answers at once', async () => {
  const jobs: IntakeJob[] = [], env = environment(async job => { jobs.push(job); });
  const requestId = randomUUID(), response = await env.handler(post({ operation: 'review', requestId, mission: draft() }));
  assert.equal(response.status, 202); const body = await response.json();
  assert.equal(body.id, requestId); assert.equal(body.status, 'running'); assert.equal(env.calls, 0);
  assert.equal(jobs.length, 1); assert.deepEqual({ ...jobs[0], mission: undefined }, { action: 'intake', actor: { subject: administrator.subject, email: administrator.email, role: 'administrator' }, requestId, operation: 'review', mission: undefined });
  const duplicate = await env.handler(post({ operation: 'review', requestId: randomUUID(), mission: draft() }));
  assert.equal((await duplicate.json()).id, requestId); assert.equal(jobs.length, 1);
  const finished = await env.service.resume(administrator, requestId, 'review', jobs[0].mission);
  assert.equal(finished.status, 'completed'); assert.equal(env.calls, 1);
  assert.equal((await env.service.resume(administrator, requestId, 'review', jobs[0].mission)).status, 'completed'); assert.equal(env.calls, 1);
});
test('a background job for different inputs never runs the reservation', async () => {
  const jobs: IntakeJob[] = [], env = environment(async job => { jobs.push(job); });
  const requestId = randomUUID(); await env.handler(post({ operation: 'review', requestId, mission: draft() }));
  const other = { ...draft(), intake: { axiomEnabled: false, draft: 'Different request about ferry fares in Seattle.' } };
  assert.equal((await env.service.resume(administrator, requestId, 'review', other)).status, 'running'); assert.equal(env.calls, 0);
});
test('a hand-off that never reached the background runs inline; one that may have started is followed, not repeated', async () => {
  const refused = environment(async () => { throw new IntakeDispatchError('Background preparation was not accepted.', false); });
  const inline = await refused.handler(post({ operation: 'review', requestId: randomUUID(), mission: draft() }));
  assert.equal(inline.status, 200); assert.equal((await inline.json()).status, 'completed'); assert.equal(refused.calls, 1);
  const uncertain = environment(async () => { throw new IntakeDispatchError('Background preparation was not acknowledged.', true); });
  const followed = await uncertain.handler(post({ operation: 'review', requestId: randomUUID(), mission: draft() }));
  assert.equal(followed.status, 202); assert.equal((await followed.json()).status, 'running'); assert.equal(uncertain.calls, 0);
});
test('a long source travels to background work compressed and unchanged', () => {
  let seed = 7; const word = () => { seed = (seed * 48271) % 2147483647; return ['ferry', 'harbor', 'maintenance', 'schedule', 'Vancouver', 'transit', 'vessel', 'route', 'crew', 'inspection', 'delay', 'terminal'][seed % 12] + (seed % 97); };
  const text = Array.from({ length: 22000 }, word).join(' ').slice(0, 150000);
  const job: IntakeJob = { action: 'intake', actor: { subject: administrator.subject, email: administrator.email, role: 'administrator' }, requestId: randomUUID(), operation: 'source-review', mission: { ...draft(), supportingMaterial: text } };
  const body = encodeIntakeJob(job);
  assert(Buffer.byteLength(body) < 200000, `${Buffer.byteLength(body)} bytes`); assert(Buffer.byteLength(body) < JSON.stringify(job).length / 2);
  assert.deepEqual(decodeIntakeJob(body), intakeJobSchema.parse(job));
  const wire = JSON.parse(body); assert.throws(() => decodeIntakeJob(JSON.stringify({ ...wire, mission: Buffer.from('not compressed').toString('base64') })));
  assert.throws(() => decodeIntakeJob(JSON.stringify({ ...wire, extra: true })));
});
test('background jobs accept only fresh intake-runner signatures', () => {
  const body = JSON.stringify({ action: 'intake', requestId: randomUUID() }), secret = 'controlled-runner-secret', now = Date.now(), timestamp = String(now);
  const headers = (signature: string) => new Headers({ 'x-tracegrid-time': timestamp, 'x-tracegrid-signature': signature });
  assert.equal(verifiedIntakeRequest(body, headers(intakeRunnerSignature(body, timestamp, secret)), secret, now), true);
  assert.equal(verifiedIntakeRequest(`${body} `, headers(intakeRunnerSignature(body, timestamp, secret)), secret, now), false);
  assert.equal(verifiedIntakeRequest(body, headers(runnerSignature(body, timestamp, secret)), secret, now), false);
  assert.equal(verifiedIntakeRequest(body, headers(intakeRunnerSignature(body, timestamp, secret)), secret, now + 61000), false);
  assert.equal(verifiedIntakeRequest(body, headers(intakeRunnerSignature(body, timestamp, secret)), undefined, now), false);
});
test('the browser follows background preparation, re-checks without resubmitting and retries an unconfirmed outcome under a new identity', async () => {
  const submitted: string[] = []; let reads = 0;
  const record = (id: string, status: StoredIntakeOperation['status']): StoredIntakeOperation => ({ id, subject: administrator.subject, digest: 'controlled', createdAt: new Date().toISOString(), operation: 'cues', status, ...(status === 'completed' ? { qualification: qualification(draft()) } : {}) });
  const preparer = createIntakePreparer({ submit: async body => { const id = (body as { requestId: string }).requestId; submitted.push(id); return record(id, 'running'); }, read: async id => { reads++; return record(id, reads === 1 ? 'running' : submitted.length === 1 ? 'indeterminate' : 'completed'); }, wait: async () => {} });
  assert.equal((await preparer.prepare('cues-key', 'cues', draft())).status, 'indeterminate'); assert.equal(submitted.length, 1);
  assert.equal((await preparer.prepare('cues-key', 'cues', draft())).status, 'indeterminate'); assert.equal(submitted.length, 1);
  assert.equal((await preparer.prepare('cues-key', 'cues', draft(), true)).status, 'completed'); assert.equal(submitted.length, 2); assert.notEqual(submitted[0], submitted[1]);
});
test('unavailable intelligence and released reservations explain the retry instead of a generic failure', () => {
  assert.match(publicIntakeError('TraceGrid intelligence is starting up. Please try again shortly.'), /unavailable right now[\s\S]*no generation was started/);
  assert.match(publicIntakeError('TraceGrid intelligence rejected its credential. No generation was started.'), /restore the intelligence credential/);
  assert.match(publicIntakeError('Intake review model authorization failed (HTTP 401). No retry was made.'), /restore the intelligence credential/);
  assert.match(publicIntakeError('Unable to load Teable AI models (403)'), /restore the intelligence credential/);
  const publicMessage=publicIntakeError('TraceGrid intelligence is starting up. Please try again shortly.');
  assert.equal(publicIntakeError(publicMessage), publicMessage);
  assert.match(publicIntakeError('This intake generation passed its deadline without a confirmed result. It was released automatically so new preparation can start; it was not replayed.'), /Retry to start a new review/);
});
test('finished intake history is trimmed while running, referenced and learning-bound records stay', () => {
  const operations = Array.from({ length: 200 }, (_, index): StoredIntakeOperation => ({ id: randomUUID(), subject: administrator.subject, digest: 'controlled', createdAt: new Date(index * 1000).toISOString(), operation: 'cues', status: index === 1 ? 'running' : 'completed' }));
  const run = (missionId: string) => ({ id: randomUUID(), subject: administrator.subject, agentId: 'a1', missionId, status: 'succeeded', startedAt: new Date().toISOString() });
  const intakeRuns = Array.from({ length: 120 }, () => run(`intake:${randomUUID()}`)), missionRuns = Array.from({ length: 5 }, () => run('conductor_mission'));
  const handoff = (missionId: string) => ({ id: randomUUID(), missionId });
  const state = { workspace: { draft: { intake: { qualificationId: operations[0].id } } }, intakeOperations: operations, cognitiveRuns: [...intakeRuns, ...missionRuns], agentHandoffs: [...Array.from({ length: 120 }, () => handoff('intake:x')), ...Array.from({ length: 5 }, () => handoff('conductor_mission'))], pendingLearning: [{ runId: intakeRuns[0].id }] } as unknown as RuntimeState;
  retainHistory(state);
  assert.equal(state.intakeOperations!.length, 102); assert(state.intakeOperations!.some(item => item.id === operations[0].id)); assert(state.intakeOperations!.some(item => item.status === 'running'));
  assert.equal(state.cognitiveRuns!.length, 56); assert(state.cognitiveRuns!.some(item => item.id === intakeRuns[0].id)); assert.equal(state.cognitiveRuns!.filter(item => item.missionId === 'conductor_mission').length, 5);
  assert.equal(state.agentHandoffs!.length, 55); assert.equal(state.agentHandoffs!.filter(item => item.missionId === 'conductor_mission').length, 5);
  const trimmed = JSON.stringify(state); retainHistory(state); assert.equal(JSON.stringify(state), trimmed);
});
test('intake sends the Conductor foundation in full and references mission execution material', () => {
  const configuration = { runArtifacts: { system: 'Verified system', doctrine: 'Verified doctrine', spec: 'Verified spec' }, lockedFoundation: { id: 'foundation', version: 3, sha256: 'digest', documentDigests: { methodology: 'rag-digest' }, methodologyRag: 'Long methodology text' }, resolvedSkills: [{ id: 'refract', name: 'Refract', version: '1', instructions: 'Long skill instructions' }], executionGovernance: { tools: ['catalog'] }, skills: { builtinSkillIds: ['refract'] } };
  const compact = intakeConfiguration(configuration) as Record<string, any>;
  assert.deepEqual(compact.runArtifacts, configuration.runArtifacts); assert.deepEqual(compact.skills, configuration.skills); assert.equal(compact.executionGovernance, undefined);
  assert.equal(compact.lockedFoundation.methodologyRag, undefined); assert.deepEqual(compact.lockedFoundation.documentDigests, { methodology: 'rag-digest' });
  assert.equal(compact.resolvedSkills[0].instructions, undefined); assert.match(compact.resolvedSkills[0].description, /approaches/); assert.match(compact.intakeConfigurationScope, /digests and the skill index/);
});
test('intake chat offers only an explicitly requested public read; plan chat keeps its context tools', () => {
  const mission = draft(), context = intakeContext(mission);
  assert.deepEqual(contextToolkit({ mission, context, reads: [], scope: 'intake' }).tools, []);
  assert.deepEqual(contextToolkit({ mission, context, message: 'Read https://example.org/report and summarize it.', reads: [], scope: 'intake' }).tools.map(tool => tool.name), ['read_public_reference']);
  assert(contextToolkit({ mission, context, reads: [], plan: { revision: 1 } }).tools.some(tool => tool.name === 'read_plan'));
});
