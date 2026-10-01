import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID,createHash } from 'node:crypto';
import { missionDraftSchema,type Mission } from '../lib/tracegrid/intelligence-types';
import { initialWorkspace,type Commit,type Journal } from '../lib/tracegrid/runtime/persistence-types';
import { applySourcePrefill,currentSourceReview,displayedDescriptors,groundSourceReview,humanDraftEdit,sourceKey,sourceSnapshot } from '../lib/tracegrid/intake/prefill';
import { applyChatPrefill } from '../lib/tracegrid/intake/chat-prefill';
import { groundQualification,intakeSnapshot,missionRequestText,scopeText } from '../lib/tracegrid/intake/qualification';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createIntakeService } from '../lib/tracegrid/intake/service';
import { createIntakeHandler } from '../lib/tracegrid/intake/handler';
import { createMissionHandlers } from '../lib/tracegrid/conductor/local-handler';
import { createSourceRetrievalService } from '../lib/tracegrid/source-retrieval/service';
import { digest } from '../lib/tracegrid/runtime/validation';
import { preparationSnapshot } from '../lib/tracegrid/intake/store';
import { SOURCE_REVIEW_CONTRACT_VERSION } from '../lib/tracegrid/intake/prefill-contracts';
import { administrator } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';
import { controlledLearning } from './learning-fixtures';
const text='Seattle Transit published a government report about ferry maintenance in Seattle on 2026-09-24 to protect commuter safety. Coverage ends on 2026-09-25. The announced time zone is America/Los_Angeles.';
const sourceMission=()=>missionDraftSchema.parse({...structuredClone(initialWorkspace.draft),supportingMaterial:text});
const cue=(value:string)=>({value,quote:value,origin:'source' as const});
const suggestion=<T>(value:T,quote=text)=>({value,quote});
function modelReview(){return {summary:'The source reports Seattle ferry maintenance and its dates; it has not been independently validated.',descriptors:{who:cue('Seattle Transit'),what:cue('ferry maintenance'),when:cue('2026-09-24'),where:cue('Seattle'),why:cue('protect commuter safety')},suggestions:{name:suggestion('Seattle ferry maintenance'),description:suggestion('Assess the effects of ferry maintenance on commuter routes in Seattle.'),startDate:suggestion('2026-09-24'),endDate:suggestion('2026-09-25'),focus:suggestion(['Government']),keywords:suggestion(['ferry maintenance','commuter safety']),sourceScope:suggestion({mode:'selected',sources:['us-government'],explicit:false}),timeZone:suggestion('America/Los_Angeles')}};}
function qualifiedModel(mission:Mission){return {descriptors:modelReview().descriptors,objective:mission.description||null,objectiveQuote:mission.description||null,answer:'The source context is available.'};}
function database(){
 const seed=seedCommit();seed.state.agents.push({id:'a1',name:'Mission Conductor',role:'Orchestration',enabled:true,missionIds:[],configuration:{}});
 const rows:Commit[]=[seed];const journal:Journal={async head(){return structuredClone(rows.at(-1)!);},async append(commit){assert.equal(commit.version,rows.at(-1)!.version+1);rows.push(structuredClone(commit));},async completions(){return [];}};
 const learning=controlledLearning(),store=createDurableStore(journal,learning);return {rows,store,learning};
}

test('source review neither reads nor enforces learning at intake; recorded failures stay untouched for mission planning',async()=>{
 const known=['9b79b65289a355d4e02e441638149ade7aae096a67fde597c0504e637c188fa7','96c452d97b0536591c8ae0fa0415ef882e1f0910b31c3af1a3fa70c06be5b0b4'];
 for(const additional of [false,true]){
  const db=database();let calls=0;
  for(const key of [...known,...(additional?['f'.repeat(64)]:[])])db.learning.entries.push({key,agentId:'a1',sourceAgentId:'a1',outcome:'failure',method:{family:'intake:source-review',approach:'Historical review',steps:['Historical output validation'],validation:['Validate response'],contract:{phase:'source-review',version:3},configurationDigest:'historical-configuration',parameterShape:{source:'text'},revisionReason:'',addressesFailures:[]},runId:'historical-run',taskId:'historical-task',missionId:'historical-intake',recordedAt:'2026-09-24T23:57:48.837Z',result:'Source review returned an invalid response schema.',lesson:'Revise the output contract.',status:'failed'});
  const history=structuredClone(db.learning.entries);
  const service=createIntakeService(db.store,{review:async()=>{throw Error('Unexpected review');},prompt:async()=>{throw Error('Unexpected prompt');},sourceReview:async(value,context)=>{calls++;assert.equal(context.review.deferred,'mission-execution');assert.deepEqual(context.review.matchedFailureKeys,[]);return groundSourceReview(modelReview(),value);}});
  const result=await service.prepare(administrator,randomUUID(),'source-review',sourceMission());assert.equal(result.status,'completed',result.error);assert.equal(calls,1);
  assert.deepEqual(db.learning.entries,history);assert.deepEqual(db.learning.reads,[]);
 }
});

test('source review prefills grounded context while the proposed objective and dates remain suggestions',()=>{
 const original=sourceMission();const review=groundSourceReview(modelReview(),original);const mission=applySourcePrefill(original,review,randomUUID());
 assert.equal(review.count,5);assert.equal(mission.name,'Seattle ferry maintenance');assert.equal(mission.intake?.details,undefined);assert.equal(displayedDescriptors(mission).who?.origin,'source');assert.equal(missionRequestText(mission),'');assert.match(scopeText(mission),/2026-09-24/);
 assert.equal(groundQualification(qualifiedModel(mission),mission).ready,false);assert.equal(groundQualification(qualifiedModel(mission),mission).objective,null);assert.equal(mission.intake?.qualificationId,undefined);assert.equal(mission.priority,original.priority);assert.equal(mission.confidence,original.confidence);assert.deepEqual(mission.features,original.features);
 const adopted=humanDraftEdit(mission,{...mission,intake:{...mission.intake!,humanFields:['description']}});
 assert.equal(missionRequestText(adopted),mission.description);assert.equal(groundQualification(qualifiedModel(adopted),adopted).ready,true);
 assert.notDeepEqual(intakeSnapshot(mission),intakeSnapshot(adopted));
 assert.equal(sourceKey(original),createHash('sha256').update(JSON.stringify(sourceSnapshot(original))).digest('hex'));
});
test('late source prefill preserves human edits, explicit blanks and unchanged human scope choices',()=>{
 const before=sourceMission();const review=groundSourceReview(modelReview(),before);
 const edited=humanDraftEdit(before,{...before,name:'Human title',keywords:['operator choice'],intake:{axiomEnabled:false,details:{who:''},humanFields:['sourceScope','startDate']}});
 const result=applySourcePrefill(edited,review,randomUUID());assert.equal(result.name,'Human title');assert.deepEqual(result.keywords,['operator choice']);assert.deepEqual(result.sourceScope,before.sourceScope);assert.equal(result.startDate,'');assert.equal(result.endDate,'2026-09-25');assert.equal(displayedDescriptors(result).who,null);
 const grounded=groundQualification(qualifiedModel(result),result);assert.equal(grounded.descriptors.who,null);assert.equal(grounded.ready,false);
 const removed=humanDraftEdit(result,{...result,name:'',focus:[]});const again=applySourcePrefill(removed,review,randomUUID());assert.equal(again.name,'');assert.deepEqual(again.focus,[]);assert.equal(displayedDescriptors(again).who,null);
});
test('replacing or editing an attachment drops stale machine values and old provenance, retaining human work',()=>{
 const file={name:'report.txt',text,kind:'file' as const,extractionMethod:'document-text' as const,inputPurpose:'source-material' as const};const original={...sourceMission(),contentSource:file};
 const review=groundSourceReview(modelReview(),original);const applied=applySourcePrefill(original,review,randomUUID());const changed=humanDraftEdit(applied,{...applied,name:'Keep my name',supportingMaterial:text.replaceAll('Seattle','Portland'),intake:{...applied.intake!,sourceRequest:{url:'https://example.org/old',requestId:randomUUID()}}});
 assert.equal(changed.contentSource,undefined);assert.equal(changed.intake?.sourceRequest,undefined);assert.equal(changed.name,'Keep my name');assert.equal(changed.description,'');assert.deepEqual(changed.focus,[]);assert.equal(currentSourceReview(changed),undefined);assert.equal(applySourcePrefill(changed,review,randomUUID()),changed);
 const refreshed=groundSourceReview({...modelReview(),descriptors:{...modelReview().descriptors,who:cue('Portland'),where:cue('Portland')},suggestions:Object.fromEntries(Object.entries(modelReview().suggestions).map(([key,value])=>[key,{...value,quote:changed.supportingMaterial}]))},changed);const next=applySourcePrefill(changed,refreshed,randomUUID());assert.equal(next.name,'Keep my name');assert.equal(displayedDescriptors(next).where?.value,'Portland');
});
test('switching from reviewed text to a public URL retains the new retrieval request',()=>{
 const source=sourceMission();const reviewed=applySourcePrefill(source,groundSourceReview(modelReview(),source),randomUUID());
 const previous=humanDraftEdit(reviewed,{...reviewed,name:'My mission'});
 const sourceRequest={url:'https://example.org/new-public-source',requestId:randomUUID()};
 const next=humanDraftEdit(previous,{...previous,contentSource:undefined,supportingMaterial:'',intake:{...previous.intake!,sourceRequest}});
 assert.deepEqual(next.intake?.sourceRequest,sourceRequest);assert.equal(next.supportingMaterial,'');assert.equal(next.contentSource,undefined);
 assert.equal(currentSourceReview(next),undefined);assert.equal(next.description,'');assert.equal(next.name,'My mission');
 const edited=humanDraftEdit(next,{...next,supportingMaterial:'A replacement source entered as text.'});
 assert.equal(edited.intake?.sourceRequest,undefined);assert.equal(edited.name,'My mission');
});
test('ungrounded details, invalid dates, invented keywords and metadata-only timestamps do not become suggestions',()=>{
 const mission={...sourceMission(),contentSource:{name:'Private executive',kind:'text' as const,text,extractionMethod:'direct-entry' as const,retrievedAt:'2030-01-01T00:00:00Z'}};
 const raw=modelReview();raw.descriptors.who=cue('Private executive');raw.descriptors.when=cue('2030-01-01');raw.suggestions.startDate=suggestion('2026-02-30');raw.suggestions.keywords=suggestion(['ferry maintenance','secret acquisition']);raw.suggestions.timeZone=suggestion('Europe/London');
 const result=groundSourceReview(raw,mission);assert.equal(result.descriptors.who?.value,'Seattle Transit');assert.equal(result.descriptors.when,null);assert.equal(result.suggestions.startDate,null);assert.equal(result.suggestions.timeZone?.value,'America/Los_Angeles');assert.deepEqual(result.suggestions.keywords?.value,['ferry maintenance']);assert.equal(result.suggestions.keywords?.value.includes('secret acquisition'),false);
 for(const value of ['','unknown','I','we','it']){const explicit={...mission,intake:{axiomEnabled:false,details:{who:value,when:''}}};assert.equal(displayedDescriptors(explicit).who,null);assert.equal(groundQualification(qualifiedModel(explicit),explicit).descriptors.who,null);assert.equal(groundQualification(qualifiedModel(explicit),explicit).descriptors.when,null);}
});
test('conversation changes and source adoption invalidate qualification; partial details remain valid drafts',()=>{
 const mission=missionDraftSchema.parse({...sourceMission(),description:'Assess ferry maintenance for the transport team.',intake:{axiomEnabled:false,details:{where:'Portland'},draft:'Focus on commuter safety.'}});
 assert.match(missionRequestText(mission),/Focus on commuter safety/);assert.equal(displayedDescriptors(mission).where?.value,'Portland');
 const result=groundQualification(qualifiedModel(mission),mission);const prepared={...mission,intake:{...mission.intake!,qualificationId:randomUUID(),qualification:result,prompt:{master:'A controlled master prompt.',task:'A controlled task prompt.',rubric:'A controlled quality rubric.',model:'controlled',generatedAt:new Date().toISOString()}}};
 const edited=humanDraftEdit(prepared,{...prepared,intake:{...prepared.intake,draft:'Focus on accessibility instead.'}});assert.equal(edited.intake?.qualificationId,undefined);assert.equal(edited.intake?.prompt,undefined);assert.notDeepEqual(intakeSnapshot(prepared),intakeSnapshot(edited));
});
test('automatic source review defers learning, persists once, stays read-only on duplicates and never qualifies execution',async()=>{
 const db=database();let calls=0;const mission=sourceMission();const service=createIntakeService(db.store,{review:async value=>groundQualification(qualifiedModel(value),value),prompt:async()=>{throw Error('Unexpected prompt');},sourceReview:async(value,context)=>{calls++;assert.equal(context.review.agentId,'a1');assert(context.configuration.executionGovernance);return groundSourceReview(modelReview(),value);}});
 const id=randomUUID();const first=await service.prepare(administrator,id,'source-review',mission);assert.equal(first.status,'completed');assert.equal(first.qualification,undefined);assert.equal(first.sourceReview?.count,5);assert.deepEqual(db.learning.reads,[]);assert.equal(db.learning.entries.length,0);assert.equal(db.rows.at(-1)!.state.pendingLearning?.length,1);
 const writes=db.rows.length;const again=await service.prepare(administrator,randomUUID(),'source-review',{...mission,name:'A later human title'});assert.equal(again.id,first.id);assert.equal(calls,1);assert.equal(db.rows.length,writes);await db.store.intakeRead(administrator,id);assert.equal(db.rows.length,writes);
 assert.equal(db.rows.at(-1)?.state.invocations.length,0);assert.equal(db.rows.at(-1)?.state.conductorRuns?.length??0,0);
 await assert.rejects(()=>db.store.intakeReady(administrator,{...mission,intake:{axiomEnabled:false,qualificationId:first.id}}),{status:400});
 await assert.rejects(()=>service.prepare(administrator,id,'source-review',{...mission,supportingMaterial:text+' Different source content.'}),{status:409});
 await assert.rejects(()=>db.store.intakeRead({...administrator,subject:'another-owner'},id),{status:404});
});
test('cue previews cannot authorize a mission and stale human input cannot reuse a qualification',async()=>{
 const db=database();const mission={...sourceMission(),name:'Ferry assessment',description:'Assess ferry maintenance for the commuter team in Seattle.',focus:['Government' as const],intake:{axiomEnabled:false}};
 const service=createIntakeService(db.store,{review:async value=>groundQualification(qualifiedModel(value),value),prompt:async()=>{throw Error('Unexpected prompt');}});
 const cues=await service.prepare(administrator,randomUUID(),'cues',mission);assert.equal(cues.qualification?.ready,false);await assert.rejects(()=>db.store.intakeReady(administrator,{...mission,intake:{...mission.intake,qualificationId:cues.id}}),{status:400});
 const result=await service.prepare(administrator,randomUUID(),'review',mission);assert.equal(result.qualification?.ready,true);const prepared=applyChatPrefill(mission,result.qualification?.chatUpdates);const qualified={...prepared,intake:{...prepared.intake,axiomEnabled:prepared.intake?.axiomEnabled??false,qualificationId:result.id}};await db.store.intakeReady(administrator,qualified);
 await assert.rejects(()=>db.store.intakeReady(administrator,{...qualified,intake:{...qualified.intake,draft:'Actually, focus on Portland.'}}),{status:400});
 await assert.rejects(()=>db.store.intakeReady(administrator,{...qualified,intake:{...qualified.intake,humanFields:['description']}}),{status:400});
});
test('an uncertain source review is never dispatched again under its identity; an explicit new attempt is its own review',async()=>{
 const db=database();let calls=0;const service=createIntakeService(db.store,{review:async()=>{throw Error('Unexpected review');},prompt:async()=>{throw Error('Unexpected prompt');},sourceReview:async()=>{calls++;throw Error('Connection interrupted after acceptance');}});
 const first=await service.prepare(administrator,randomUUID(),'source-review',sourceMission());assert.equal(first.status,'indeterminate');assert.equal((await service.prepare(administrator,first.id,'source-review',sourceMission())).id,first.id);assert.equal(calls,1);assert.equal(db.rows.at(-1)!.state.pendingLearning![0].outcome,'failure');
 const second=await service.prepare(administrator,randomUUID(),'source-review',sourceMission());assert.notEqual(second.id,first.id);assert.equal(calls,2);assert.equal(db.rows.at(-1)!.state.intakeOperations!.find(item=>item.id===first.id)!.status,'indeterminate');
});
test('unavailable learning storage does not hold up automatic source review at intake',async()=>{
 const db=database();db.learning.fail();let calls=0;const service=createIntakeService(db.store,{review:async()=>{throw Error('Unexpected review');},prompt:async()=>{throw Error('Unexpected prompt');},sourceReview:async mission=>{calls++;return groundSourceReview(modelReview(),mission);}});
 assert.equal((await service.prepare(administrator,randomUUID(),'source-review',sourceMission())).status,'completed');assert.equal(calls,1);
});
test('native submission uses the qualified human objective rather than a source-proposed description or title',async()=>{
 const db=database();const source=sourceMission();const suggested=applySourcePrefill(source,groundSourceReview(modelReview(),source),randomUUID());
 const objective='Determine alternate commuter routes for the Seattle transit team.';const mission=missionDraftSchema.parse(humanDraftEdit(suggested,{...suggested,intake:{...suggested.intake!,details:{what:objective}}}));
 const service=createIntakeService(db.store,{review:async value=>groundQualification({...qualifiedModel(value),objective:'A paraphrased model objective',objectiveQuote:objective},value),prompt:async()=>{throw Error('Unexpected prompt');}});
 const prepared=await service.prepare(administrator,randomUUID(),'review',mission);assert.equal(prepared.qualification?.ready,true);
 const missionService={view:async()=>({accepted:true})} as unknown as Parameters<typeof createMissionHandlers>[0]['service'];
 const handlers=createMissionHandlers({authenticate:async()=>administrator,store:db.store,service:missionService});
 const response=await handlers.POST(new Request('https://tracegrid.example/api/missions',{method:'POST',headers:{'Origin':'https://tracegrid.example','Sec-Fetch-Site':'same-origin','Content-Type':'application/json'},body:JSON.stringify({action:'start',requestId:randomUUID(),mission:{...applyChatPrefill(mission,prepared.qualification?.chatUpdates),intake:{...applyChatPrefill(mission,prepared.qualification?.chatUpdates).intake,qualificationId:prepared.id}},revision:0})}));
 assert.equal(response.status,200,JSON.stringify(await response.json()));const input=db.rows.at(-1)!.state.conductorRuns![0].input;assert.equal(input.missionRequest.objective,objective);assert.match(input.missionRequest.text,/Determine alternate commuter routes/);assert(!input.missionRequest.text.includes(suggested.description));assert.equal(db.rows.at(-1)!.state.invocations.length,0);
});

test('revised source-review identity preserves legacy IDs and separates only the server contract',async()=>{
 const db=database(),mission=sourceMission(),oldId=randomUUID();
 const legacy={id:oldId,subject:administrator.subject,digest:digest(sourceSnapshot(mission)),operation:'source-review' as const,createdAt:new Date().toISOString(),status:'indeterminate' as const,error:'Historical unknown result'};
 db.rows.at(-1)!.state.intakeOperations=[legacy];const before=structuredClone(legacy);
 let calls=0;const service=createIntakeService(db.store,{review:async()=>{throw Error('Unexpected review');},prompt:async()=>{throw Error('Unexpected prompt');},sourceReview:async m=>{calls++;return groundSourceReview(modelReview(),m);}});
 assert.deepEqual(await service.prepare(administrator,oldId,'source-review',mission),before);assert.equal(calls,0);
 const [a,b]=await Promise.all([service.prepare(administrator,randomUUID(),'source-review',mission),service.prepare(administrator,randomUUID(),'source-review',mission)]);
 assert.equal(a.id,b.id);assert.equal(calls,1);const saved=await db.store.intakeRead(administrator,a.id);assert.equal(saved.status,'completed');assert.equal(saved.sourceReviewContractVersion,SOURCE_REVIEW_CONTRACT_VERSION);assert.notEqual(saved.digest,before.digest);
 assert.deepEqual(await db.store.intakeRead(administrator,oldId),before);assert.deepEqual(await service.prepare(administrator,oldId,'source-review',mission),before);
 assert.equal((await service.prepare(administrator,randomUUID(),'source-review',{...mission,name:'Human metadata edit'})).id,a.id);assert.equal(calls,1);
 await assert.rejects(()=>service.prepare(administrator,oldId,'source-review',{...mission,supportingMaterial:text+' Changed.'}),{status:409});
 assert.deepEqual(preparationSnapshot('review',mission),intakeSnapshot(mission));assert.deepEqual(preparationSnapshot('prompt',mission),intakeSnapshot(mission));
});
test('unknown source-review results never replay under their identity and version injection cannot alter reservation identity',async()=>{
 const db=database(),mission=sourceMission();let calls=0;const service=createIntakeService(db.store,{review:async()=>{throw Error('Unexpected');},prompt:async()=>{throw Error('Unexpected');},sourceReview:async()=>{calls++;throw Error('Unknown outcome');}});
 const first=await service.prepare(administrator,randomUUID(),'source-review',mission);assert.equal(first.status,'indeterminate');assert.equal(first.sourceReviewContractVersion,SOURCE_REVIEW_CONTRACT_VERSION);
 const injected={...mission,sourceReviewContractVersion:999} as Mission;
 assert.equal((await service.prepare(administrator,first.id,'source-review',injected)).id,first.id);assert.equal(calls,1);
 const retry=await service.prepare(administrator,randomUUID(),'source-review',injected);assert.notEqual(retry.id,first.id);assert.equal(retry.sourceReviewContractVersion,SOURCE_REVIEW_CONTRACT_VERSION);assert.equal(retry.digest,first.digest);assert.equal(calls,2);
});

test('saved intake status enforces caller ownership and performs no review or source retrieval',async()=>{
 const db=database();const id=randomUUID();await db.store.intakeBegin(administrator,id,'source-review',sourceMission());const writes=db.rows.length;
 const forbiddenAdapter={check:async()=>{throw Error('Status must not check a provider');},execute:async()=>{throw Error('Status must not execute a provider');}};
 const retrieval=createSourceRetrievalService({store:db.store,adapters:{mcp:forbiddenAdapter,api:forbiddenAdapter,managed:forbiddenAdapter}});const service=createIntakeService(db.store);const route=(actor:typeof administrator|null)=>createIntakeHandler({authenticate:async()=>actor,store:db.store,service,retrieval});
 const request=new Request(`https://tracegrid.example/api/intake?requestId=${id}`);assert.equal((await route(administrator)(request)).status,200);assert.equal((await route(null)(request)).status,401);assert.equal((await route({...administrator,subject:'foreign-owner'})(request)).status,404);assert.equal(db.rows.length,writes);
 const post=new Request('https://tracegrid.example/api/intake',{method:'POST',headers:{'Origin':'https://foreign.example','Content-Type':'application/json'},body:JSON.stringify({operation:'source-review',requestId:randomUUID(),mission:sourceMission()})});assert.equal((await route(administrator)(post)).status,403);assert.equal(db.rows.length,writes);
});
