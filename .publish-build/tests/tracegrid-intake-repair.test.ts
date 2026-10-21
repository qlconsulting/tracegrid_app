import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { emptyMission, type Mission } from '../lib/tracegrid/intelligence-types';
import { nativeIntakeFixture } from './native-intake-fixtures';
import { traceGridCaller } from '../lib/tracegrid/conductor/auth';
import { administrator } from './runtime-fixtures';
import { createIntakeService } from '../lib/tracegrid/intake/service';
import { groundQualification } from '../lib/tracegrid/intake/qualification';
import { normalizeIntakeReviewResponse } from '../lib/tracegrid/intake/generation-response';
import { reservedIntakePreparation } from '../lib/tracegrid/intake/learning-scope';
import { learningEntry, reviewMethod } from '../lib/tracegrid/runtime/learning';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import { createIntakePreparer } from '../lib/tracegrid/intake/request-client';
import { ApiResponseError } from '../lib/tracegrid/api-response';
import { RecoverableSourceError } from '../lib/tracegrid/source-retrieval/direct';
import { createNativeSourceRetrievalService } from '../lib/tracegrid/source-retrieval/native-service';
import { publicRetrievalNotice } from '../lib/tracegrid/intake/public-status';
import { OFFLINE_INTAKE_METHOD } from '../lib/tracegrid/intake/offline-intake';
import { intakeContext, assertContextReview } from '../lib/tracegrid/governance/intake-context';
import { intakeAccountingGuide } from '../lib/tracegrid/intake/accounting-guide';
import { creditResponse } from '../lib/tracegrid/chat/credit-response';
import type { StoredIntakeOperation } from '../lib/tracegrid/intake/contracts';

const request='I want the latest updates as of today surrounding the war in Iran';
const draft=():Mission=>({...structuredClone(emptyMission),intake:{axiomEnabled:false,draft:request}});
const qualification=(mission:Mission)=>groundQualification(normalizeIntakeReviewResponse({answer:'I can prepare a current briefing after you confirm the scope. Your source has not been verified.',chatUpdates:{suggestions:{}}},true),mission);
const prompt={master:'Review the requested developments with source dates and attribution.',task:'Review source-supported developments within the requested scope.',rubric:'Keep facts and unverified claims separate and preserve uncertainty.',generatedAt:new Date().toISOString(),model:'controlled'};
const failureResult=(id:string,status:StoredIntakeOperation['status']='blocked'):StoredIntakeOperation=>({id,subject:administrator.subject,digest:'controlled',createdAt:new Date().toISOString(),operation:'review',status,error:'Controlled response failure',...(status==='completed'?{qualification:qualification(draft())}:{})});

test('reserved intake reviews read failure history without a permanent veto; invalid output and original IDs remain blocked',async()=>{
 const db=nativeIntakeFixture();let calls=0,fail=false;const observed:any[]=[];
 const service=createIntakeService(db.store,{review:async(m,context)=>{calls++;observed.push(context.review);if(fail)throw new RuntimeFailure('provider_error','Intake review returned an invalid response schema (answer). No retry was made.',502);return qualification(m);},prompt:async()=>prompt});
 const first=await service.prepare(administrator,randomUUID(),'review',draft());assert.equal(first.status,'completed',first.error);
 const method=db.state.cognitiveRuns![0].method;
 db.learning.entries.push(learningEntry({agentId:'a1',method,runId:randomUUID(),taskId:'historic',missionId:'historic-intake',status:'failed',result:'Previously malformed model output'}));
 fail=true;const next={...draft(),name:'Current request'},id=randomUUID();const failed=await service.prepare(administrator,id,'review',next);
  assert.equal(failed.status,'blocked');assert.equal(calls,2);assert.equal(observed[1].deferred,'mission-execution');assert.deepEqual(observed[1].matchedFailureKeys,[]);
  fail=false;assert.equal((await service.prepare(administrator,id,'review',next)).status,'blocked');assert.equal(calls,2);
  const retry=await service.prepare(administrator,randomUUID(),'review',next);assert.equal(retry.status,'completed',retry.error);assert.equal(calls,3);
  assert.equal(db.state.tasks.length,0);assert.equal(db.state.invocations.length,0);assert.equal(db.state.grants.length,0);
  assert.deepEqual(db.learning.reads,[]);
});

test('advisory intake learning requires owner, matching inputs, phase and running reservation',async()=>{
 const db=nativeIntakeFixture(),mission=draft(),id=randomUUID();await db.store.intakeBegin(administrator,id,'review',mission);
 const input={actor:administrator,agentId:'a1',missionId:`intake:${id}`,family:'intake:review',scope:mission};
 assert(reservedIntakePreparation(db.state,input));
 for(const patch of [{actor:{...administrator,subject:'different-owner'}},{actor:{...administrator,role:'worker' as const}},{agentId:'a7'},{missionId:`intake:${randomUUID()}`},{family:'intake:prompt'},{family:'conductor:execute'},{scope:{...mission,description:'Different unreviewed instructions'}},{scope:undefined}])assert.equal(reservedIntakePreparation(db.state,{...input,...patch}),false);
 db.state.intakeOperations![0].status='completed';assert.equal(reservedIntakePreparation(db.state,input),false);
 const source={...draft(),supportingMaterial:'Seattle Transit reports ferry repairs for local passengers.'};const sourceId=randomUUID();await db.store.intakeBegin(administrator,sourceId,'source-review',source);
 assert(reservedIntakePreparation(db.state,{...input,missionId:`intake:${sourceId}`,family:'intake:source-review',scope:source}));
});

test('unknown intake outcomes are never replayed; an explicit new attempt gets its own identity',async()=>{
 const db=nativeIntakeFixture();let calls=0;
 const service=createIntakeService(db.store,{review:async()=>{calls++;throw new RuntimeFailure('timeout','Controlled uncertain request',504);},prompt:async()=>prompt});
 const id=randomUUID(),first=await service.prepare(administrator,id,'review',draft());assert.equal(first.status,'indeterminate');
 assert.equal((await service.prepare(administrator,id,'review',draft())).id,id);assert.equal(calls,1);
 const retry=randomUUID(),second=await service.prepare(administrator,retry,'review',draft());assert.equal(second.id,retry);assert.equal(calls,2);
 assert.equal(db.state.intakeOperations!.find(item=>item.id===id)!.status,'indeterminate');assert.equal(db.state.intakeOperations!.find(item=>item.id===id)!.error,'Controlled uncertain request');
});
test('a failure before any generation still grounds the request, and a later attempt can use the model',async()=>{
 const db=nativeIntakeFixture();let calls=0;
 const request='I want to know any new updates as of today on the war in Iran from all social and traditional media outlets.';
 const mission=():Mission=>({...structuredClone(emptyMission),intake:{axiomEnabled:false,draft:request}});
 const service=createIntakeService(db.store,{review:async(m)=>{calls++;if(calls===1)throw new RuntimeFailure('not_configured','TraceGrid intelligence rejected its credential. No generation was started.',401);return qualification(m);},prompt:async()=>{throw new RuntimeFailure('not_configured','TraceGrid intelligence rejected its credential. No generation was started.',401);},sourceReview:async()=>{calls++;throw new RuntimeFailure('not_configured','TraceGrid intelligence is starting up. Please try again shortly.',503);}});
 const first=await service.prepare(administrator,randomUUID(),'review',mission());assert.equal(first.status,'completed',first.error);assert.equal(first.readinessMethod,OFFLINE_INTAKE_METHOD);assert.equal(first.qualification?.ready,true);assert.equal(first.qualification?.descriptors.what?.value,'war in Iran');assert.equal(first.qualification?.descriptors.when?.value,'today');assert.equal(first.qualification?.descriptors.why,null);assert.equal(calls,1);
 const second=await service.prepare(administrator,randomUUID(),'review',mission());assert.equal(second.status,'completed',second.error);assert.notEqual(second.id,first.id);assert.equal(second.readinessMethod,undefined);assert.equal(calls,2);
 assert.equal((await service.prepare(administrator,randomUUID(),'review',mission())).id,second.id);assert.equal(calls,2);
 const source={...structuredClone(emptyMission),supportingMaterial:'Reuters reports additional US deployments toward the Middle East as oil prices rise.'};
 const reviewed=await service.prepare(administrator,randomUUID(),'source-review',source);assert.equal(reviewed.status,'completed',reviewed.error);assert.equal(reviewed.readinessMethod,OFFLINE_INTAKE_METHOD);assert.match(reviewed.sourceReview?.summary??'',/did not run/);assert.equal(calls,3);
 const again=await service.prepare(administrator,randomUUID(),'source-review',source);assert.notEqual(again.id,reviewed.id);assert.equal(again.readinessMethod,OFFLINE_INTAKE_METHOD);assert.equal(calls,4);
 const prompted={...mission(),intake:{axiomEnabled:true,draft:request}};
 const promptResult=await service.prepare(administrator,randomUUID(),'prompt',prompted);assert.equal(promptResult.status,'blocked');assert.match(promptResult.error??'',/rejected its credential/);
});

test('mission execution and unreserved cognitive calls still enforce failed procedures',async()=>{
 const db=nativeIntakeFixture(),service=createIntakeService(db.store,{review:async m=>qualification(m),prompt:async()=>prompt});
 await service.prepare(administrator,randomUUID(),'review',draft());const method=db.state.cognitiveRuns![0].method;
 db.learning.entries.push(learningEntry({agentId:'a1',method,runId:randomUUID(),taskId:'historic',missionId:'historic',status:'failed',result:'Known failure'}));
  await assert.rejects(()=>reviewMethod(db.learning,'a1',method,'agent','enforce'),/documented failure/);
  let calls=0;const reads=db.learning.reads.length;const prepared=await db.store.runCognitive('a1',`intake:${randomUUID()}`,method,administrator,async()=>{calls++;return 'allowed before execution';},draft());assert.equal(prepared,'allowed before execution');assert.equal(calls,1);assert.equal(db.learning.reads.length,reads);
 const execution={...method,family:'tool:known:operation'};db.learning.entries.push(learningEntry({agentId:'a1',method:execution,runId:randomUUID(),taskId:'historic',missionId:'historic',status:'failed',result:'Known tool failure'}));
 await assert.rejects(()=>reviewMethod(db.learning,'a1',execution,'agent','intake-preparation'),/documented failure/);
});

test('read failures retain an actionable access category without starting any retrieval agent',async()=>{
 const db=nativeIntakeFixture();let reads=0;const caller=traceGridCaller(administrator);
 const service=createNativeSourceRetrievalService({store:db.store,resolve:async()=>({address:'93.184.216.34',family:4}),native:{dataset:async()=>null,start:async()=>{throw Error('No native scrape permitted');},poll:async()=>{throw Error('No snapshot exists');}},direct:async()=>{reads++;throw new RecoverableSourceError('Direct GET returned HTTP 403.');}});
 const id=randomUUID(),value=await service.retrievePublic(caller,id,'controlled','https://www.timesofisrael.com/example-article/');
 assert.equal(value.status,'blocked');assert.match(value.blockers.join(' '),/HTTP 403/);assert.match(publicRetrievalNotice(value),/website restricted automated access/i);assert.equal(value.attempts.length,0);
 await service.retrievePublic(caller,id,'controlled','https://www.timesofisrael.com/example-article/');assert.equal(reads,1);assert.equal(db.state.tasks.length,0);
});

test('omitted context remains unknown while explicit malformed values and readiness claims cannot bypass grounding',()=>{
 const raw={answer:'I can help prepare this request.',chatUpdates:{suggestions:{}}};const normalized=normalizeIntakeReviewResponse(raw,true) as any;
 assert.deepEqual(normalized.descriptors,{who:null,what:null,when:null,where:null,why:null});assert.equal(normalized.objective,null);assert(!Object.hasOwn(raw,'descriptors'));
 for(const descriptors of [null,'invalid',[],{who:'invented'}])assert.throws(()=>groundQualification(normalizeIntakeReviewResponse({...raw,descriptors},true),draft()));
 const greeting={...structuredClone(emptyMission),intake:{axiomEnabled:false,draft:'Hello, can you explain how this works?'}};
 const result=groundQualification(normalizeIntakeReviewResponse({...raw,ready:true,count:5},true),greeting);assert.equal(result.ready,false);assert.equal(result.objective,null);
});

test('accounting guide supplies valid retention entries and in-scope examples without relaxing validation',()=>{
 const mission={...draft(),description:'Assess ferry repairs in Seattle.',supportingMaterial:'Seattle Transit reports ferry repairs for passengers.\n\nRidgefield Aerospace reports a satellite launch in Alaska.'};
 const context=intakeContext(mission),guide=intakeAccountingGuide(context),parsed=JSON.parse(guide.split('\n')[0].replace('INTAKE ACCOUNTING OUTPUT GUIDE: ',''));
 assert.doesNotThrow(()=>assertContextReview(context,parsed.template));
 assert(parsed.references[0].scopeCheckedQuoteExamples.every((quote:string)=>!quote.includes('satellite')));
 const invalid=structuredClone(parsed.template);invalid.references[0].use='eligible-context';assert.throws(()=>assertContextReview(context,invalid),/invalid-reference-use/);
});

test('a completed text-only chat reply gets one output-only formatting continuation with intact accounting',async()=>{
 const context=intakeContext(draft()),calls:any[]=[];
 const client={messages:{create:async(body:any)=>{calls.push(body);return calls.length===1?{stop_reason:'end_turn',content:[{type:'text',text:'I can prepare a briefing after scope confirmation.'}]}:{stop_reason:'tool_use',content:[{type:'tool_use',name:'review_mission_intake',id:'out',input:{intakeReview:{consideredFields:context.fields.filter(f=>f.state!=='inactive').map(f=>f.id),references:[]},result:{answer:'I can prepare a briefing after scope confirmation.',chatUpdates:{suggestions:{}}}}}]};}}} as any;
 const value=await creditResponse({client,model:'controlled',system:'Controlled',prompt:request,output:{name:'review_mission_intake',description:'Answer',input_schema:{type:'object'}},context,maxTokens:2000,completeStructuredReply:true,toolkit:{tools:[{name:'read_context',description:'Read supplied context',input_schema:{type:'object'}}],execute:async()=>{throw Error('No context read was requested');}}});
 assert.equal(calls.length,2);assert.equal(calls[0].tool_choice.type,'any');assert.deepEqual(calls[1].tools.map((t:any)=>t.name),['review_mission_intake']);assert.equal((value as any).answer,'I can prepare a briefing after scope confirmation.');assert.doesNotMatch(calls[1].messages.at(-1).content,/replacement plan/);
});

test('uncertain browser responses reconcile by GET before a second submission',async()=>{
 let posts=0,gets=0;const id=randomUUID(),mission=draft();
 const client=createIntakePreparer({uuid:()=>id,polls:0,submit:async()=>{posts++;throw new Error('Connection lost');},read:async requested=>{gets++;assert.equal(requested,id);return failureResult(id,'completed');}});
 await assert.rejects(()=>client.prepare('review-key','review',mission,true),/Connection lost/);assert.equal(client.outcome('review-key'),'unconfirmed');
 assert.equal((await client.prepare('review-key','review',mission,true)).status,'completed');assert.equal(posts,1);assert.equal(gets,1);
});

test('an offline reading is sent again when the person retries, while a model review stays saved',async()=>{
 const ids=[randomUUID(),randomUUID()];let posts=0;
 const offline={...failureResult(ids[0],'completed'),readinessMethod:OFFLINE_INTAKE_METHOD};
 const client=createIntakePreparer({uuid:()=>ids[posts],polls:0,submit:async()=>{const record=posts===0?offline:failureResult(ids[1],'completed');posts++;return record;},read:async()=>{throw Error('No pending lookup');}});
 assert.equal((await client.prepare('key','review',draft(),true)).readinessMethod,OFFLINE_INTAKE_METHOD);
 assert.equal((await client.prepare('key','review',draft(),true)).id,ids[1]);assert.equal(posts,2);
 assert.equal((await client.prepare('key','review',draft(),true)).id,ids[1]);assert.equal(posts,2);
});

test('a blocked review can be retried explicitly without duplicating the original ID or chat text',async()=>{
 let posts=0;const ids=[randomUUID(),randomUUID()],client=createIntakePreparer({uuid:()=>ids[posts],polls:0,submit:async body=>{posts++;return failureResult((body as any).requestId,posts===1?'blocked':'completed');},read:async()=>{throw Error('No pending lookup');}});
 const first=await client.prepare('key','review',draft());assert.equal(first.status,'blocked');assert.equal((await client.prepare('key','review',draft())).id,first.id);assert.equal(posts,1);
 const next=await client.prepare('key','review',draft(),true);assert.notEqual(next.id,first.id);assert.equal(posts,2);
});

test('malformed success and mismatched saved responses retain the original request without reposting',async()=>{
 for(const mutation of [(r:StoredIntakeOperation)=>({...r,qualification:undefined}),(r:StoredIntakeOperation)=>({...r,id:'not-a-request'}),(r:StoredIntakeOperation)=>({...r,operation:'prompt'})]){
  const id=randomUUID();let posts=0;const client=createIntakePreparer({uuid:()=>id,polls:0,submit:async()=>{posts++;return mutation(failureResult(id,'completed'));},read:async requested=>{assert.equal(requested,id);return failureResult(id,'completed');}});
  await assert.rejects(()=>client.prepare('key','review',draft()),/did not confirm/);assert.equal(client.outcome('key'),'unconfirmed');
  assert.equal((await client.prepare('key','review',draft(),true)).id,id);assert.equal(posts,1);
 }
 const id=randomUUID(),client=createIntakePreparer({uuid:()=>id,polls:0,submit:async()=>{throw Error('Lost response');},read:async()=>failureResult(randomUUID(),'completed')});
 await assert.rejects(()=>client.prepare('key','review',draft()),/Lost response/);await assert.rejects(()=>client.prepare('key','review',draft(),true),/did not confirm/);
});

test('completed prompt and optimization reviews can request more context without a generated artifact',async()=>{
 for(const operation of ['prompt','optimize'] as const){
  const db=nativeIntakeFixture();let generations=0,submissions=0;
  const mission={...structuredClone(emptyMission),description:'Assess ferry maintenance.',intake:{axiomEnabled:operation==='prompt'}};
  const service=createIntakeService(db.store,{review:async m=>groundQualification({descriptors:{who:null,what:null,when:null,where:null,why:null},objective:null,objectiveQuote:null,answer:'Add an audience, location or timeframe.',chatUpdates:{suggestions:{}}},m),prompt:async()=>{generations++;return prompt;}});
  const client=createIntakePreparer({polls:0,submit:async(body:any)=>{submissions++;return service.prepare(administrator,body.requestId,body.operation,body.mission);},read:id=>db.store.intakeRead(administrator,id)});
  const result=await client.prepare(operation,operation,mission);
  assert.equal(result.status,'completed');assert.equal(result.qualification?.ready,false);assert.equal(result.prompt,undefined);assert(result.qualification!.clarifications.length>0);
  assert.equal((await client.prepare(operation,operation,mission,true)).id,result.id);assert.equal(submissions,1);assert.equal(generations,0);
 }
});

test('ready prompt responses still require both qualification and a valid artifact',async()=>{
 for(const operation of ['prompt','optimize'] as const)for(const invalid of ['missing-qualification','missing-prompt','malformed-prompt']){
  const id=randomUUID(),ready={...qualification(draft()),ready:true};
  const record={...failureResult(id,'completed'),operation,qualification:invalid==='missing-qualification'?undefined:ready,prompt:invalid==='missing-prompt'?undefined:invalid==='malformed-prompt'?{...prompt,master:''}:prompt};
  let posts=0;const client=createIntakePreparer({uuid:()=>id,polls:0,submit:async()=>{posts++;return record;},read:async()=>record});
  await assert.rejects(()=>client.prepare(operation,operation,draft()),/did not confirm/);
  await assert.rejects(()=>client.prepare(operation,operation,draft(),true),/did not confirm/);assert.equal(posts,1);
 }
});

test('a missing saved request needs a confirmed lookup then an explicit retry',async()=>{
 let posts=0;const id=randomUUID(),client=createIntakePreparer({uuid:()=>id,polls:0,submit:async()=>{posts++;if(posts===1)throw Error('Uncertain delivery');return failureResult(id,'completed');},read:async()=>{throw new ApiResponseError('Not found',404);}});
 await assert.rejects(()=>client.prepare('key','review',draft()),/Uncertain/);
 await assert.rejects(()=>client.prepare('key','review',draft(),true),/No saved review/);assert.equal(posts,1);
 assert.equal((await client.prepare('key','review',draft(),true)).id,id);assert.equal(posts,2);
});
