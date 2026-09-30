import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { missionSchema } from '../lib/tracegrid/intelligence-types';
import { initialWorkspace, type Commit, type Journal } from '../lib/tracegrid/runtime/persistence-types';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createIntakeService } from '../lib/tracegrid/intake/service';
import { createIntakeHandler } from '../lib/tracegrid/intake/handler';
import { createMissionHandlers } from '../lib/tracegrid/conductor/local-handler';
import { createInteractiveConductor } from '../lib/tracegrid/conductor/interactive';
import { groundQualification, intakeSnapshot } from '../lib/tracegrid/intake/qualification';
import { digest } from '../lib/tracegrid/runtime/validation';
import { applyChatPrefill } from '../lib/tracegrid/intake/chat-prefill';
import { missionReadinessErrors } from '../lib/tracegrid/intake/draft';
import { administrator } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';
import { controlledLearning } from './learning-fixtures';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import { readApiJson } from '../lib/tracegrid/api-response';
import { submissionWasRejected } from '../components/tracegrid/mission-command';

const draft = missionSchema.parse({ ...initialWorkspace.draft,
  name: 'Assess ferry maintenance', description: 'Determine whether planned ferry maintenance will affect commuter service and identify alternate routes.',
  priority: 'High', startDate: '2026-09-01', endDate: '2026-09-30', timeZone: 'America/Los_Angeles', focus: ['News'], confidence: 80,
  sourceScope:{mode:'selected',sources:['web'],explicit:true},features: { evidence: true, validation: true }, intake: { axiomEnabled: false, details: {
    who: 'Seattle ferry commuters', what: 'planned maintenance impacts', when: 'during September 2026', where: 'Seattle region', why: 'support a service continuity decision',
  } },
});
function database() {
  const seed = seedCommit(); seed.state.agents.push({ id: 'a1', name: 'Mission Conductor', role: 'Orchestration', enabled: true, missionIds: [], configuration: {} });
  const rows: Commit[] = [seed];
  const journal: Journal = { async head() { return structuredClone(rows.at(-1)!); }, async append(commit) { assert.equal(commit.version, rows.at(-1)!.version + 1); rows.push(structuredClone(commit)); }, async completions() { return []; } };
  return { rows, store: createDurableStore(journal, controlledLearning()) };
}
const request = (path: string, body: unknown) => new Request(`https://app.test${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://app.test', 'Sec-Fetch-Site': 'same-origin' }, body: JSON.stringify(body) });

test('five grounded descriptors pass native review, save and mission reservation without optional prompts or collection', async () => {
  const db = database(); let reviews = 0;
  const service = createIntakeService(db.store, {
    review: async mission => { reviews++; return groundQualification({ objective: mission.description, objectiveQuote: mission.description, answer: 'All five details are grounded in the submitted request.', descriptors: Object.fromEntries(Object.entries(mission.intake!.details!).map(([key, value]) => [key, { value, quote: value, origin: 'request' }])) }, mission); },
    prompt: async () => { throw new Error('AxiomForge must not run when its prompt is optional.'); },
  });
  const intake = createIntakeHandler({ authenticate: async () => administrator, store: db.store, service, retrieval: {} as never });
  const review = await readApiJson(await intake(request('/api/intake', { operation: 'review', requestId: randomUUID(), mission: draft })));
  assert.equal(review.status, 'completed', review.error); assert.equal(review.qualification.count, 5); assert.equal(review.qualification.ready, true); assert.equal(review.prompt, undefined);
  const prepared = applyChatPrefill(draft, review.qualification.chatUpdates);
  const mission = missionSchema.parse({ ...prepared, intake: { ...prepared.intake, qualificationId: review.id, qualification: review.qualification } });
  assert.equal(digest(intakeSnapshot(mission)), review.preparedDigest ?? review.digest, 'A prepared receipt must survive HTTP schema field ordering.');
  assert.deepEqual(missionReadinessErrors(mission), []);
  for (const changed of [{ ...mission, description: `${mission.description} Changed scope.` }, { ...mission, searchTargets: [{ kind: 'place' as const, value: 'Portland' }] }, { ...mission, intake: { ...mission.intake, details: { ...mission.intake!.details, where: 'Portland region' } } }]) {
    await assert.rejects(() => db.store.intakeReady(administrator, changed), /Review the current mission/);
  }
  assert.equal((await service.prepare(administrator, randomUUID(), 'review', prepared)).id, review.id, 'Checking the prepared input must reuse its saved review.');
  const saved = await db.store.saveWorkspace({ draft: mission }, administrator, 0);
  const handlers = createMissionHandlers({ authenticate: async () => administrator, store: db.store, service: createInteractiveConductor({ store: db.store, clients: {} as never, adapters: {} as never }) });
  const command = { action: 'start', requestId: randomUUID(), mission, revision: saved.revision };
  const response = await handlers.POST(request('/api/missions', command));
  const started = await readApiJson(response); assert.equal(response.status, 200);
  assert(started.run.id); assert.equal(started.name, mission.name);
  db.rows.at(-1)!.state.intakeOperations=[]; // Saved starts survive obsolete preparation receipts.
  const repeated = await readApiJson(await handlers.POST(request('/api/missions', command)));
  assert.equal(repeated.run.id, started.run.id); assert.equal(reviews, 1);
  assert.equal(db.rows.at(-1)!.state.conductorRuns?.length, 1); assert.equal(db.rows.at(-1)!.state.invocations.length, 0);
  if (process.env.MISSION_SUBMISSION_FIXTURE) writeFileSync(process.env.MISSION_SUBMISSION_FIXTURE, JSON.stringify({ draft, review, mission, started, initialWorkspace, registry: await db.store.registry(administrator) }));
});

test('submission lookup is owner-bound and read-only, and does not invoke execution',async()=>{
 const db=database(),mission={...draft,intake:undefined};
 const service=createInteractiveConductor({store:db.store,clients:{} as never,adapters:{} as never});
 const handlers=createMissionHandlers({authenticate:async()=>administrator,store:db.store,service});
 const command={action:'start',requestId:randomUUID(),mission,revision:0};
 const started=await readApiJson(await handlers.POST(request('/api/missions',command)));
 const before=structuredClone(db.rows);
 const found=await readApiJson(await handlers.GET(new Request(`https://app.test/api/missions?requestId=${command.requestId}`)));
 assert.equal(found.submission.status,'found');assert.equal(found.mission.run.id,started.run.id);
 const missing=await readApiJson(await handlers.GET(new Request(`https://app.test/api/missions?requestId=${randomUUID()}`)));
 assert.equal(missing.submission.status,'not-found');
 const foreign=createMissionHandlers({authenticate:async()=>({...administrator,subject:'recForeignOwner'}),store:db.store,service});
 const hidden=await readApiJson(await foreign.GET(new Request(`https://app.test/api/missions?requestId=${command.requestId}`)));
 assert.deepEqual(hidden,{submission:{status:'not-found',requestId:command.requestId}});
 assert.equal((await handlers.GET(new Request('https://app.test/api/missions?requestId=invalid'))).status,400);
 assert.equal((await handlers.GET(new Request(`https://app.test/api/missions?requestId=${command.requestId}&runId=${started.run.id}`))).status,400);
 assert.deepEqual(db.rows,before);
});

test('a stale saved revision is a definite rejection that can be corrected under the same request ID',async()=>{
 const db=database(),mission={...draft,intake:undefined};
 const handlers=createMissionHandlers({authenticate:async()=>administrator,store:db.store,service:createInteractiveConductor({store:db.store,clients:{} as never,adapters:{} as never})});
 const saved=await db.store.saveWorkspace({draft:mission},administrator,0);
 const command={action:'start',requestId:randomUUID(),mission,revision:0};
 const response=await handlers.POST(request('/api/missions',command));assert.equal(response.status,409);
 await assert.rejects(()=>readApiJson(response),error=>submissionWasRejected(error,command.requestId));
 assert.equal(db.rows.at(-1)!.state.conductorRuns?.length??0,0);
 const corrected={...command,revision:saved.revision};
 const responses=await Promise.all([handlers.POST(request('/api/missions',corrected)),handlers.POST(request('/api/missions',corrected))]);
 const [first,second]=await Promise.all(responses.map(response=>readApiJson(response)));
 assert.equal(first.run.id,second.run.id);assert.equal(db.rows.at(-1)!.state.conductorRuns?.length,1);
 assert.equal(db.rows.at(-1)!.state.invocations.length,0);
});

test('uncertain persistence acknowledgement retains the original submission and recovers exactly one run',async()=>{
 const db=database(),mission={...draft,intake:undefined};
 const handlers=createMissionHandlers({authenticate:async()=>administrator,store:db.store,service:createInteractiveConductor({store:db.store,clients:{} as never,adapters:{} as never})});
 const begin=db.store.conductorBegin.bind(db.store);
 db.store.conductorBegin=async(...args)=>{await begin(...args);throw new RuntimeFailure('storage_unavailable','Controlled lost acknowledgement.',503);};
 const command={action:'start',requestId:randomUUID(),mission,revision:0};
 const failed=await handlers.POST(request('/api/missions',command));assert.equal(failed.status,503);
 await assert.rejects(()=>readApiJson(failed),error=>!submissionWasRejected(error,command.requestId));
 const found=await readApiJson(await handlers.GET(new Request(`https://app.test/api/missions?requestId=${command.requestId}`)));
 assert.equal(found.submission.status,'found');
 db.store.conductorBegin=begin;
 const repeated=await readApiJson(await handlers.POST(request('/api/missions',command)));assert.equal(repeated.run.id,found.mission.run.id);
 const changed=await handlers.POST(request('/api/missions',{...command,mission:{...mission,name:'Different inputs'}}));assert.equal(changed.status,409);
 await assert.rejects(()=>readApiJson(changed),error=>!submissionWasRejected(error,command.requestId));
 assert.equal(db.rows.at(-1)!.state.conductorRuns?.length,1);assert.equal(db.rows.at(-1)!.state.invocations.length,0);
});

test('unauthenticated intake and mission handlers return JSON without writing or running preparation', async () => {
  const db = database(); const before = db.rows.length;
  const intake = createIntakeHandler({ authenticate: async () => null, store: db.store, service: {} as never, retrieval: {} as never });
  const mission = createMissionHandlers({ authenticate: async () => null, store: db.store, service: {} as never });
  for (const response of [await intake(request('/api/intake', { operation: 'review', mission: draft })), await mission.POST(request('/api/missions', { action: 'start', mission: draft }))]) {
    assert.equal(response.status, 401); assert.match(response.headers.get('content-type')!, /application\/json/);
    await assert.rejects(() => readApiJson(response), { code: 'authentication_required' });
  }
  assert.equal(db.rows.length, before);
});
