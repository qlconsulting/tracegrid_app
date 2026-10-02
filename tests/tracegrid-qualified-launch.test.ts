import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {emptyMission,missionDraftSchema,type Mission} from '../lib/tracegrid/intelligence-types';
import {deterministicReadiness,READINESS_METHOD} from '../lib/tracegrid/intake/readiness';
import {createIntakeService} from '../lib/tracegrid/intake/service';
import {humanDraftEdit,groundSourceReview,applySourcePrefill} from '../lib/tracegrid/intake/prefill';
import {progressiveIntake,currentSourcePreview} from '../lib/tracegrid/intake/progressive';
import {sourceReviewInputSchema,prefillFields,INTAKE_REVIEW_CONTRACT_VERSION} from '../lib/tracegrid/intake/prefill-contracts';
import {normalizeIntakeReviewResponse} from '../lib/tracegrid/intake/generation-response';
import {groundQualification} from '../lib/tracegrid/intake/qualification';
import {cleanGeneratedField,cleanGeneratedFields} from '../lib/tracegrid/intake/suggestion-labels';
import {proposedRefinement,acceptedRefinementDraft} from '../lib/tracegrid/intake/refinement';
import {optimizeMission} from '../lib/tracegrid/intake/mission-optimize';
import {RuntimeFailure} from '../lib/tracegrid/runtime/contracts';
import {planEnvironment,owner,ownerCaller,browserCommand,toReview,beginReview,acceptReview} from './plan-review-fixtures';
const mission=():Mission=>missionDraftSchema.parse({...structuredClone(emptyMission),description:'Assess ferry maintenance for Seattle Transit in Seattle.',searchTargets:[{kind:'organization',value:'Seattle Transit'},{kind:'thing',value:'ferry maintenance'},{kind:'place',value:'Seattle'}],sourceScope:{mode:'selected',sources:['web'],explicit:true},features:{evidence:true},intake:{axiomEnabled:false,humanFields:['description','searchTargets','sourceScope','features']}});
const prompt={master:'Assess ferry maintenance for Seattle Transit in Seattle using the chosen public sources. Preserve quotations and distinguish uncertainty.',task:'Collect the selected public sources for the ferry maintenance assessment.',rubric:'Preserve evidence and respect the human scope.',model:'controlled',generatedAt:new Date().toISOString()};
const emptyCues={who:null,what:null,when:null,where:null,why:null};

test('exactly three grounded cues produce an owner-bound server receipt and a plan without intake AI or collection',async()=>{
 const env=planEnvironment(),input=mission();let generations=0;const service=createIntakeService(env.store,{review:async()=>{generations++;throw Error('No AI review');},prompt:async()=>{throw Error('No prompt');}});
 const result=await service.prepare(owner,randomUUID(),'qualify',input);assert.equal(result.status,'completed',result.error);assert.equal(result.qualification?.ready,true);assert.equal(result.qualification?.count,3);assert.equal(result.readinessMethod,READINESS_METHOD);assert.equal(env.learning.reads.length,0);assert.equal(env.state.cognitiveRuns?.length??0,0);
 const qualified={...input,intake:{...input.intake!,qualificationId:result.id,qualification:result.qualification}};assert.equal((await env.store.intakeReady(owner,qualified)).id,result.id);assert.equal((await service.prepare(owner,randomUUID(),'qualify',qualified)).id,result.id);
 await assert.rejects(()=>env.store.intakeReady({...owner,subject:'different-owner'},qualified));await assert.rejects(()=>env.store.intakeReady(owner,{...qualified,name:'Changed input'}));await assert.rejects(()=>env.store.intakeReady(owner,{...qualified,intake:{...qualified.intake!,qualificationId:randomUUID()}}));
 const response=await env.handlers.POST(browserCommand({action:'start',requestId:randomUUID(),mission:qualified}));assert.equal(response.status,200,await response.clone().text());const started=await response.json();const reviewed=await toReview(env,started.run.id);assert.equal(reviewed.execution,'plan-review');assert.equal(reviewed.planReview?.accepted,undefined);assert.equal(env.calls,0);assert.equal(generations,0);assert.deepEqual(env.learning.reads,[],'planning references no learning');
 env.state.intakeOperations!.find(item=>item.id===result.id)!.readinessMethod='grounded-intake/stale';await assert.rejects(()=>env.store.intakeReady(owner,qualified));
});
test('deterministic qualification rejects topics, questions, withdrawn intent, nonsense, generated intent and deliberate cue clears',()=>{
 for(const description of ['A research report on ferry maintenance in Seattle.','How do I research ferry maintenance in Seattle?','Do not investigate ferry maintenance in Seattle.','blorf zxqv quimzy trevak plomt'])assert.equal(deterministicReadiness({...mission(),description}).ready,false,description);
 const generated={...mission(),intake:{axiomEnabled:false,autoFields:['description'] as ['description']}};assert.equal(deterministicReadiness(generated).ready,false);
 const stopped={...mission(),intake:{...mission().intake!,messages:[{role:'user' as const,content:mission().description},{role:'user' as const,content:'Cancel this mission.'}]}};assert.equal(deterministicReadiness(stopped).ready,false);
 const cleared=humanDraftEdit(mission(),{...mission(),intake:{...mission().intake!,details:{who:''}}});assert.equal(deterministicReadiness(cleared).count,2);assert.equal(deterministicReadiness(cleared).ready,false);
 const forged={...generated,intake:{...generated.intake,qualification:{...deterministicReadiness(mission()),ready:true,count:5}}};assert.equal(deterministicReadiness(forged).ready,false);
});
test('a recorded model failure waits for mission planning instead of blocking intake, and deterministic launch remains independent',async()=>{
 const env=planEnvironment();let calls=0;const service=createIntakeService(env.store,{review:async()=>{calls++;throw new RuntimeFailure('provider_error','Intake review returned an invalid response schema (descriptors:invalid_type). No retry was made.',502);},prompt:async()=>prompt});
 const pendingFailures=()=>(env.state.pendingLearning??[]).filter(entry=>entry.outcome==='failure');
 const failed=await service.prepare(owner,randomUUID(),'review',mission());assert.equal(failed.status,'blocked');const failures=structuredClone(pendingFailures());assert.equal(failures.length,1);assert.equal(env.learning.entries.length,0);
 const ready=await service.prepare(owner,randomUUID(),'qualify',mission());assert.equal(ready.qualification?.ready,true);assert.deepEqual(pendingFailures(),failures);
 const retried=await service.prepare(owner,randomUUID(),'review',{...mission(),name:'Changed request'});assert.equal(retried.status,'blocked');assert.match(retried.error!,/invalid response schema/);assert.equal(calls,2);assert.equal(env.calls,0);assert.equal(pendingFailures().length,1);
});
test('a grounded optimize skips the intake review and an ungrounded one still reviews',async()=>{
 const env=planEnvironment();let reviews=0;const service=createIntakeService(env.store,{review:async value=>{reviews++;return deterministicReadiness(value);},prompt:async()=>prompt});
 const ready=await service.prepare(owner,randomUUID(),'optimize',mission());assert.equal(ready.status,'completed',ready.error);assert.equal(reviews,0);assert.equal(ready.readinessMethod,READINESS_METHOD);assert.ok(ready.prompt);
 const unready=await service.prepare(owner,randomUUID(),'optimize',{...mission(),description:'A research report on ferry maintenance in Seattle.'});assert.equal(reviews,1);assert.equal(unready.qualification?.ready,false);assert.equal(unready.prompt,undefined);
});
test('accepted optimization reuses its exact saved readiness and rejects prompt changes, foreign ownership and stale contracts',async()=>{
 const env=planEnvironment();let reviews=0;const service=createIntakeService(env.store,{review:async value=>{reviews++;return deterministicReadiness(value);},prompt:async()=>prompt});const input=mission();const proposal=await service.prepare(owner,randomUUID(),'optimize',input);assert.equal(proposal.status,'completed',proposal.error);
 const candidate=acceptedRefinementDraft(input,proposedRefinement(input,proposal)),receipt=await env.store.intakeAcceptRefinement(owner,proposal.id,candidate);const accepted=optimizeMission({...candidate,intake:{...candidate.intake!,refinementAcceptance:receipt}});assert.equal((await env.store.intakeReady(owner,accepted)).id,proposal.id);
 await assert.rejects(()=>env.store.intakeReady({...owner,subject:'foreign'},accepted));await assert.rejects(()=>env.store.intakeReady(owner,{...accepted,intake:{...accepted.intake!,prompt:{...prompt,master:prompt.master+' Changed.'}}}));
 const response=await env.handlers.POST(browserCommand({action:'start',requestId:randomUUID(),mission:accepted}));assert.equal(response.status,200,await response.clone().text());const started=await response.json();assert.equal((await toReview(env,started.run.id)).execution,'plan-review');assert.equal(reviews,0);assert.equal(env.calls,0);
 env.state.intakeOperations!.find(item=>item.id===proposal.id)!.intakeReviewContractVersion=INTAKE_REVIEW_CONTRACT_VERSION-1;await assert.rejects(()=>env.store.intakeReady(owner,accepted));
});
test('progressive source suggestions fill early without invented reviews and preserve late human edits and clears',()=>{
 const input=missionDraftSchema.parse({...emptyMission,supportingMaterial:'Harbor Transit reports ferry maintenance in Vancouver from 2026-09-01 to 2026-09-30 to improve passenger safety.'}),first=progressiveIntake(input);assert(first.name);assert.equal(first.startDate,'2026-09-01');assert(currentSourcePreview(first));assert.equal(first.intake?.sourceReviewId,undefined);assert.equal(first.intake?.sourceReview,undefined);assert.equal(first.intake?.qualificationId,undefined);assert.equal(deterministicReadiness(first).ready,false);
 const edited=humanDraftEdit(first,{...first,name:'My human title',keywords:[]});const review=groundSourceReview({summary:'Full source review.',descriptors:emptyCues,suggestions:Object.fromEntries(prefillFields.map(field=>[field,null]))},edited);const last=applySourcePrefill(edited,review,randomUUID());assert.equal(last.name,'My human title');assert.deepEqual(last.keywords,[]);assert.equal(last.intake?.sourcePreview,undefined);
 assert.equal(currentSourcePreview({...first,supportingMaterial:'Changed material from an unrelated report.'}),undefined);const unrelated=progressiveIntake({...mission(),supportingMaterial:'Northwind Energy reports solar panel inspections in Madrid from 2026-09-01 to 2026-09-30.'});assert.equal(unrelated.startDate,'');
});
test('malformed optional suggestions are withheld independently while missing core fields and nested unknown keys fail',()=>{
 const raw={summary:'A grounded source review.',descriptors:emptyCues,suggestions:Object.fromEntries(prefillFields.map(field=>[field,null]))};const bad={...raw,suggestions:{...raw.suggestions,sourceScope:{value:{mode:'invalid',sources:['web']},quote:'Public sources'}}};assert.equal(sourceReviewInputSchema.parse(bad).suggestions.sourceScope,null);
 const missing={...raw,suggestions:{...raw.suggestions}};delete missing.suggestions.name;assert.equal(sourceReviewInputSchema.safeParse(missing).success,false);assert.equal(sourceReviewInputSchema.safeParse({...raw,suggestions:{...raw.suggestions,name:{value:'Title',quote:'Title',authority:true}}}).success,false);
});
test('short conversational questions can omit unknown cues but do not fabricate readiness or accept invalid supplied fields',async()=>{
 const env=planEnvironment(),input=missionDraftSchema.parse({...emptyMission,intake:{axiomEnabled:false,draft:'Hi'}});let calls=0;const service=createIntakeService(env.store,{review:async value=>{calls++;return groundQualification(normalizeIntakeReviewResponse({answer:'What would you like to investigate or produce? I can help shape the scope and fill the form.',chatUpdates:{suggestions:{}}},true),value);},prompt:async()=>prompt});const result=await service.prepare(owner,randomUUID(),'review',input);assert.equal(result.status,'completed',result.error);assert.equal(result.qualification?.ready,false);assert.equal(result.qualification?.count,0);assert.equal(calls,1);assert.match(result.qualification!.answer,/help shape/);assert.equal(env.calls,0);
 assert.throws(()=>groundQualification(normalizeIntakeReviewResponse({answer:'Help with your mission.',descriptors:[],chatUpdates:{suggestions:{}}},true),input));assert.throws(()=>groundQualification(normalizeIntakeReviewResponse({answer:'Help with your mission.',unknown:true,chatUpdates:{suggestions:{}}},true),input));
});
test('generated headings and boilerplate stay outside field values while manual wording remains intact',()=>{
 const value='Possible mission: Assess ferry maintenance for Seattle Transit. This proposed scope requires human adoption and independent validation.';assert.equal(cleanGeneratedField(value),'Assess ferry maintenance for Seattle Transit.');assert.equal(cleanGeneratedField('Suggested mission title: Seattle ferry assessment (Suggested Mission)'),'Seattle ferry assessment');
 const human={...mission(),description:value};assert.equal(cleanGeneratedFields(human).description,value);const generated={...human,intake:{axiomEnabled:false,autoFields:['description'] as ['description']}};assert.equal(cleanGeneratedFields(generated).description,'Assess ferry maintenance for Seattle Transit.');
});

test('source cues are revalidated from owner-held receipts and adoption is required before launch',async()=>{
 const env=planEnvironment(),source='The annual port report describes ferry inspections for Harbor Transit in Vancouver during September to inform passenger safety planning.';
 const input=missionDraftSchema.parse({...emptyMission,supportingMaterial:source}),cue=(value:string)=>({value,quote:source,origin:'source' as const});
 const service=createIntakeService(env.store,{review:async()=>{throw Error('No new model review');},prompt:async()=>prompt,sourceReview:async value=>groundSourceReview({summary:'A source review with quoted context.',descriptors:{who:cue('Harbor Transit'),what:cue('ferry inspections'),where:cue('Vancouver'),when:cue('September'),why:cue('passenger safety planning')},suggestions:{...Object.fromEntries(prefillFields.map(field=>[field,null])),description:{value:'Examine the available evidence about ferry inspections.',quote:source}}},value)});
 const reviewed=await service.prepare(owner,randomUUID(),'source-review',input);assert.equal(reviewed.status,'completed',reviewed.error);const suggested=applySourcePrefill(input,reviewed.sourceReview!,reviewed.id);
 assert.equal((await service.prepare(owner,randomUUID(),'qualify',suggested)).qualification?.ready,false);
 const adopted=humanDraftEdit(suggested,{...suggested,intake:{...suggested.intake!,humanFields:['description']}});const result=await service.prepare(owner,randomUUID(),'qualify',adopted);assert.equal(result.status,'completed',result.error);assert.equal(result.qualification?.count,5,JSON.stringify({saved:reviewed.sourceReview?.descriptors,qualification:result.qualification}));assert.equal(result.qualification?.ready,true);assert.equal((await env.store.intakeReady(owner,{...adopted,intake:{...adopted.intake!,qualificationId:result.id,qualification:result.qualification}})).id,result.id);
 const forged={...adopted,intake:{...adopted.intake!,sourceReviewId:randomUUID()}};assert((await env.store.intakeQualification(owner,forged)).count<5);assert((await env.store.intakeQualification({...owner,subject:'foreign'},adopted)).count<5);assert.equal(env.calls,0);
 const question={...mission(),description:'What is the current status of ferry maintenance in Seattle?'};assert.equal(deterministicReadiness(question).ready,true);
});

test('learning for all agents runs once the mission ends; polling is read-only',async()=>{
 const env=planEnvironment(),id=await beginReview(env);await toReview(env,id);assert(!env.learning.reads.some(read=>read.startsWith('agent-1:')));await assert.rejects(()=>env.store.conductorReviewLearning(ownerCaller,id),/after the mission ends/);await acceptReview(env,id);await assert.rejects(()=>env.store.conductorReviewLearning(ownerCaller,id),/after the mission ends/);
 let view=await env.service.view(ownerCaller,id);for(let n=0;n<40&&view.learning.status!=='completed';n++){assert.equal(view.learning.status,'deferred','no learning while the mission is under way');assert.deepEqual(env.learning.reads,[],'no mission stage reads learning');view=await env.service.advance(ownerCaller,id,randomUUID());}
 assert(view.lifecycle?.ended,'learning ran after the mission ended');
 const completed=env.state.conductorRuns!.find(record=>record.run.id===id)!.learningReview!;assert.equal(completed.status,'completed');assert.equal(completed.scope,'all-agents');assert.equal(completed.afterMission,true);assert(completed.outcomes);assert(env.calls>0);assert.equal((await env.service.view(ownerCaller,id)).learning.hasOwnProperty('outcomes'),false);const before=env.learning.reads.length;await env.store.conductorReviewLearning(ownerCaller,id,true);assert.equal(env.learning.reads.length,before);
});
test('a cancelled mission still ends with learning for all agents without executing a tool',async()=>{
 const env=planEnvironment(),id=await beginReview(env);await toReview(env,id);await acceptReview(env,id);await env.store.conductorCancel(ownerCaller,id,owner);assert(env.state.conductorRuns![0].lifecycle?.ended);
 let release!:()=>void,entered!:()=>void;const hold=new Promise<void>(resolve=>{release=resolve;}),waiting=new Promise<void>(resolve=>{entered=resolve;}),read=env.learning.read.bind(env.learning);env.learning.read=async(agent,outcome)=>{if(agent==='agent-1'&&outcome==='success'){entered();await hold;}return read(agent,outcome);};
 const work=env.store.conductorReviewLearning(ownerCaller,id);await waiting;const count=env.learning.reads.length;assert.equal((await env.store.conductorReviewLearning(ownerCaller,id,true)).status,'running','a second request does not start another read');assert.equal(env.learning.reads.length,count);release();
 const review=await work;assert.equal(review.status,'completed');assert(env.state.conductorRuns![0].learningReview?.outcomes);assert.equal(env.state.conductorRuns![0].run.status,'cancelled');assert.equal(env.calls,0);
});
test('unreadable learning storage never pauses a mission; the ended mission records the failure until an explicit retry',async()=>{
 const env=planEnvironment(),id=await beginReview(env);await toReview(env,id);await acceptReview(env,id);const read=env.learning.read.bind(env.learning);let fail=true;env.learning.read=async(agent,outcome)=>{if(fail&&agent==='agent-1')throw Error('Controlled broad storage failure');return read(agent,outcome);};
 let view=await env.service.view(ownerCaller,id);for(let n=0;n<40&&!view.lifecycle?.ended;n++)view=await env.service.advance(ownerCaller,id,randomUUID());
 assert(view.lifecycle?.ended,'the mission ran to its end');assert(env.calls>0);assert.equal(view.learning.status,'failed');const status=view.run.status,generations=env.generations.length;
 await env.service.advance(ownerCaller,id,randomUUID());assert.equal(env.generations.length,generations);await assert.rejects(()=>env.store.conductorReviewLearning({...ownerCaller,subject:'foreign'},id,true));
 fail=false;await env.store.conductorReviewLearning(ownerCaller,id,true);const after=await env.service.view(ownerCaller,id);assert.equal(after.learning.status,'completed');assert.equal(after.run.status,status,'learning never changes the saved mission result');assert.equal(env.state.conductorRuns![0].learningReview?.previous?.length,1);
});
