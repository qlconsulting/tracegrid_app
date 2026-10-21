import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {emptyMission,missionDraftSchema} from '../lib/tracegrid/intelligence-types';
import {groundQualification,intakeInputDescriptors,missionRequestText} from '../lib/tracegrid/intake/qualification';
import {humanDraftEdit} from '../lib/tracegrid/intake/prefill';
import {missionWithGeneratedPrompt,proposedRefinement,acceptedRefinementDraft,refinementDigest} from '../lib/tracegrid/intake/refinement';
import {optimizeMission} from '../lib/tracegrid/intake/mission-optimize';
import {createIntakeService} from '../lib/tracegrid/intake/service';
import {planEnvironment,owner} from './plan-review-fixtures';
const description='Search social media for the latest updates on the war in Ukraine.';
const draft=()=>missionDraftSchema.parse({...emptyMission,description,sourceScope:{mode:'selected',sources:['x','facebook','instagram'],explicit:true},searchTargets:[{kind:'person',value:'Volodymyr Zelenskyy'},{kind:'thing',value:'war updates'},{kind:'place',value:'Ukraine'}],features:{evidence:true},intake:{axiomEnabled:true,humanFields:['description','sourceScope','searchTargets']}});
const raw={descriptors:{who:null,what:null,when:null,where:null,why:null},objective:description,objectiveQuote:description,answer:'',chatUpdates:{suggestions:{}}};
const prompt={master:'Assess the latest public social media reports about the war in Ukraine using the selected channels and typed targets. Preserve the current date scope and identify uncertainty.',task:'Collect only the chosen public sources and preserve quotations.',rubric:'Separate verified findings from unsupported claims.',model:'controlled',generatedAt:new Date().toISOString()};
test('typed targets, channels and timing ground cues without inventing dates or purpose',()=>{
 const mission=draft(),cues=intakeInputDescriptors(mission),result=groundQualification(raw,mission);assert.equal(cues.who?.value,'Volodymyr Zelenskyy');assert.equal(cues.what?.value,'war updates');assert.equal(cues.where?.value,'Ukraine');assert.equal(cues.when?.value,'latest');assert.equal(cues.why,null);assert.equal(result.count,4);assert.equal(result.ready,true);assert.equal(mission.startDate,'');
 const channels=intakeInputDescriptors({...mission,searchTargets:[]});assert.match(channels.where!.value,/Facebook/);assert.equal(channels.who,null);assert.equal(Object.values(channels).filter(Boolean).length,3);
 const cleared=humanDraftEdit(mission,{...mission,intake:{...mission.intake!,details:{who:'',where:''}}});const checked=groundQualification(raw,cleared);assert.equal(checked.descriptors.who,null);assert.equal(checked.descriptors.where,null);assert.equal(checked.ready,false);
 assert.equal(groundQualification({...raw,objective:'blorf zxqv quimzy trevak plomt',objectiveQuote:'blorf zxqv quimzy trevak plomt'},{...mission,description:'blorf zxqv quimzy trevak plomt'}).ready,false);
});
test('generated wording is editable but does not create human evidence',()=>{
 const mission=draft(),generated=missionWithGeneratedPrompt(mission,{...prompt,master:prompt.master+' Meet Angela in Paris.'});assert.equal(generated.description,generated.intake!.prompt!.master);assert.equal(generated.intake!.descriptionOrigin!.original,description);assert(!missionRequestText(generated).includes('Angela'));
 const reviewed=groundQualification({...raw,descriptors:{...raw.descriptors,why:{value:'Meet Angela in Paris',quote:'Meet Angela in Paris',origin:'request'}}},generated);assert.equal(reviewed.descriptors.why,null);
 const edited=humanDraftEdit(generated,{...generated,description:'Assess the public Ukraine reports for the team decision.'});assert.equal(edited.intake!.descriptionOrigin,undefined);assert(missionRequestText(edited).includes(edited.description));assert.throws(()=>missionWithGeneratedPrompt(mission,{...prompt,master:'a'.repeat(6001)}),/6,000-character/);
});
test('prompt receipt binds actual description and original intent without replay',async()=>{
 const env=planEnvironment(),mission=draft();let prompts=0;const service=createIntakeService(env.store,{review:async value=>groundQualification(raw,value),prompt:async()=>{prompts++;return prompt;}});
 const result=await service.prepare(owner,randomUUID(),'prompt',mission);assert.equal(result.status,'completed',result.error);const candidate=proposedRefinement(mission,result),ready={...candidate,intake:{...candidate.intake!,qualificationId:result.id,qualification:result.qualification}};
 assert.equal((await env.store.intakeReady(owner,ready)).id,result.id);await assert.rejects(()=>env.store.intakeReady(owner,{...ready,description}),/Review the current mission/);await assert.rejects(()=>env.store.intakeReady(owner,{...ready,intake:{...ready.intake!,descriptionOrigin:{...ready.intake!.descriptionOrigin!,original:'A different request'}}}),/Review the current mission/);assert.equal((await service.prepare(owner,randomUUID(),'prompt',ready)).id,result.id);assert.equal(prompts,1);assert.equal(env.calls,0);
});
test('only owner acceptance enables exact optimization and new edits invalidate it',async()=>{
 const env=planEnvironment(),mission=draft(),before=JSON.stringify(mission);const service=createIntakeService(env.store,{review:async value=>groundQualification(raw,value),prompt:async()=>prompt});
 const result=await service.prepare(owner,randomUUID(),'optimize',mission);assert.equal(result.status,'completed',result.error);assert.equal(JSON.stringify(mission),before);assert.equal(result.acceptedAt,undefined);const candidate=acceptedRefinementDraft(mission,proposedRefinement(mission,result));assert.equal(refinementDigest(candidate),result.refinedDigest);assert.deepEqual(candidate.sourceScope,mission.sourceScope);assert.deepEqual(candidate.searchTargets,mission.searchTargets);
 await assert.rejects(()=>env.store.intakeRefinementReady(owner,optimizeMission(candidate)),/Review and accept/);await assert.rejects(()=>env.store.intakeAcceptRefinement({...owner,subject:'different-user'},result.id,candidate),{status:409});await assert.rejects(()=>env.store.intakeAcceptRefinement(owner,result.id,{...candidate,description:'Changed after the proposal.'}),{status:409});
 const receipt=await env.store.intakeAcceptRefinement(owner,result.id,candidate),accepted=optimizeMission({...candidate,intake:{...candidate.intake!,refinementAcceptance:receipt}});await env.store.intakeRefinementReady(owner,accepted);assert.deepEqual(await env.store.intakeAcceptRefinement(owner,result.id,candidate),receipt);
 const reviewed=await service.prepare(owner,randomUUID(),'review',{...accepted,intake:{...accepted.intake!,axiomEnabled:false,prompt:undefined}});await env.store.intakeReady(owner,{...accepted,intake:{...accepted.intake!,axiomEnabled:false,prompt:undefined,qualificationId:reviewed.id,qualification:reviewed.qualification}});
 await assert.rejects(()=>env.store.intakeRefinementReady(owner,{...accepted,confidence:99}),/Review and accept/);const changed=humanDraftEdit(accepted,{...accepted,description:'Assess the Ukraine updates for a new decision.'});assert.equal(changed.intake!.optimization,undefined);assert.equal(changed.intake!.refinementAcceptance,undefined);assert.equal(env.calls,0);
});
test('uncertain historical preparation is never replayed after a contract revision; a new attempt is separate',async()=>{
 const env=planEnvironment(),mission=draft();let reviews=0;const service=createIntakeService(env.store,{review:async()=>{reviews++;throw new Error('Controlled lost response');},prompt:async()=>prompt});const first=await service.prepare(owner,randomUUID(),'review',mission);assert.equal(first.status,'indeterminate');env.state.intakeOperations!.find(item=>item.id===first.id)!.intakeReviewContractVersion=6;
 assert.equal((await service.prepare(owner,first.id,'review',mission)).id,first.id);assert.equal(reviews,1);
 const retried=await service.prepare(owner,randomUUID(),'review',mission);assert.notEqual(retried.id,first.id);assert.equal(reviews,2);assert.equal(env.state.intakeOperations!.find(item=>item.id===first.id)!.intakeReviewContractVersion,6);
});
