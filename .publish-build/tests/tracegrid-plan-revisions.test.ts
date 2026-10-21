import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import type Anthropic from '@anthropic-ai/sdk';
import { planEnvironment, beginReview, toReview, owner, ownerCaller, acceptReview } from './plan-review-fixtures';
import { creditResponse } from '../lib/tracegrid/chat/credit-response';
import { intakeContext, intakeContextIndex } from '../lib/tracegrid/governance/intake-context';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import { learningEntry, reviewMethod } from '../lib/tracegrid/runtime/learning';
import { pendingPlanDiscussion } from '../lib/tracegrid/conductor/plan-discussion-state';
import { runConfiguration } from '../lib/tracegrid/conductor/store';
import { phaseContracts } from '../lib/tracegrid/conductor/clients';
import { validateArguments, digest } from '../lib/tracegrid/runtime/validation';
import { newPlanReview } from '../lib/tracegrid/conductor/plan-review';

async function say(env:ReturnType<typeof planEnvironment>,id:string,message:string,commandId=randomUUID()) {
  const review=(await env.service.view(ownerCaller,id)).planReview!;
  return env.service.discuss(ownerCaller,id,commandId,review.revision,review.digest,message,owner);
}
const twitterRequest='Include twitter in all social media searches.';
const twitterRevision=(payload:any)=>({action:'revise',scope:'outside',message:'Added X/Twitter to the requested coverage and the collection task.',requirements:{quote:twitterRequest,searchScope:{...payload.currentRequirements.searchScope,mode:'selected',sources:['web','x']}},plan:{...payload.currentPlan,tasks:payload.currentPlan.tasks.map((task:any)=>({...task,sources:['web','x'],task:'Search the public web and X/Twitter for the current research mission.'})),gaps:[]}});

test('owner adds X/Twitter atomically to requirements, plan and workspace without execution',async()=>{
  const env=planEnvironment((phase,payload)=>phase==='plan-review'?twitterRevision(payload):undefined);
  const id=await beginReview(env);
  env.state.conductorRuns![0].mission!.intake={axiomEnabled:true,details:{who:'The research team',where:'Seattle'},humanCues:['who','where'],messages:[{role:'user',content:'Use public material only.'}]};
  const first=await toReview(env,id),old=structuredClone(env.state.conductorRuns![0]);
  const view=await say(env,id,twitterRequest),record=env.state.conductorRuns![0];
  assert.equal(view.planReview!.revision,2);assert.notEqual(view.planReview!.digest,first.planReview!.digest);assert.equal(view.planReview!.pending,undefined);
  assert.deepEqual(view.missionScope.sourceScope?.sources,['web','x']);assert.deepEqual(view.planReview!.plan.tasks[0].sources,['web','x']);assert.match(view.planReview!.plan.tasks[0].task,/X\/Twitter/);
  assert.deepEqual(record.input.missionRequest.searchScope?.sources,['web','x']);assert.deepEqual(record.mission?.sourceScope?.sources,['web','x']);assert.deepEqual(env.state.workspace.draft.sourceScope?.sources,['web','x']);assert.deepEqual(env.state.missions.find(item=>item.id===id)?.specification.sourceScope?.sources,['web','x']);
  assert.deepEqual(record.mission?.intake?.details,old.mission?.intake?.details);assert.deepEqual(record.mission?.intake?.messages,old.mission?.intake?.messages);assert.deepEqual(record.mission?.intake?.humanCues,['who','where']);assert(record.mission?.intake?.humanFields?.includes('sourceScope'));
  assert.equal(record.ownerRevisions?.[0].request,twitterRequest);assert.deepEqual(record.ownerRevisions?.[0].previousInput,old.input);assert.deepEqual(record.ownerRevisions?.[0].previousMission,old.mission);
  assert.equal(env.calls,0);assert.deepEqual(view.assignments,[]);assert.equal(env.state.tasks.filter(task=>task.missionId===id).length,0);
  await assert.rejects(()=>env.store.conductorAcceptPlan(ownerCaller,id,randomUUID(),first.planReview!.revision,first.planReview!.digest,owner),{status:409});
  await acceptReview(env,id);assert.equal((await env.service.advance(ownerCaller,id,randomUUID())).step,'define-agents');
  const configuration=runConfiguration(env.state,'agent-1',id) as any;assert.deepEqual(configuration.currentMissionRequirements.missionRequest.searchScope.sources,['web','x']);assert(configuration.ownerDirections.includes(twitterRequest));
});

test('revised analysis, dates, objective and deliverable replace old generated instructions and specialists',async()=>{
  const request='Change to a one-day bias assessment with images and an Executive Brief; remove risk analysis.';
  const env=planEnvironment((phase,payload)=>phase==='plan-review'?{action:'revise',scope:'outside',message:'Updated the objective, dates, analysis and brief.',requirements:{quote:request,text:'Assess the public research program for bias and include images for the team.',objective:'Assess research bias',features:{bias:true,risk:false},focus:['Images'],searchScope:{...payload.currentRequirements.searchScope,start:'2026-09-28T07:00:00.000Z',end:'2026-09-29T06:59:59.000Z'},expectedDeliverable:{format:'Executive Brief',specifics:'Explain bias with original images.'}},plan:payload.currentPlan}:undefined);
  const id=await beginReview(env);await toReview(env,id);const current=env.state.conductorRuns![0];current.input.features.risk=true;
  current.mission!.intake={axiomEnabled:true,optimization:{formula:'old',endstate:'Old risk task',brief:'Keep the old risk task'},descriptionOrigin:{original:'Old objective',generated:current.mission!.description}};
  current.workflow!.review=newPlanReview(current,current.workflow!.plan!,[],env.state,current.workflow!.review);
  const view=await say(env,id,request),record=env.state.conductorRuns![0];
  assert.equal(view.missionScope.features.risk,false);assert.equal(view.missionScope.features.bias,true);assert.equal(view.missionScope.deliverable?.format,'Executive Brief');assert.equal(view.missionScope.sourceScope?.start,'2026-09-28T07:00:00.000Z');
  assert.deepEqual(view.planReview!.analyticAssignment,['a9','a12','a8']);assert.equal(record.mission?.intake?.optimization,undefined);assert.equal(record.mission?.intake?.descriptionOrigin,undefined);assert.equal(record.mission?.startDate,'2026-09-28');assert.equal(record.mission?.endDate,'2026-09-28');assert.deepEqual(record.mission?.intake?.windowTimes,{start:'00:00',end:'23:59'});assert.equal(record.input.missionRequest.objective,'Assess research bias');assert.equal(env.calls,0);
});

test('conflicts stay pending through unrelated answers until resolved or explicitly withdrawn',async()=>{
  const env=planEnvironment((phase,payload)=>phase!=='plan-review'?undefined:payload.message==='Use public Twitter posts too.'?{...twitterRevision(payload),requirements:{quote:payload.message,searchScope:{...payload.currentRequirements.searchScope,sources:['web','x']}}}:payload.message==='What does this plan do?'?{action:'answer',scope:'within',message:'It proposes research collection.',plan:null}:{action:'clarify',scope:'outside',message:'Private posts are unavailable. Should I use public X/Twitter posts?',plan:null});
  const id=await beginReview(env);await toReview(env,id);
  let view=await say(env,id,'Include private Twitter posts.');assert.equal(view.planReview!.pending?.kind,'clarification');assert.match(view.planReview!.messages.at(-1)!.text,/Should I/);
  await assert.rejects(()=>acceptReview(env,id),{status:409});view=await say(env,id,'What does this plan do?');assert.equal(view.planReview!.pending?.kind,'clarification');await assert.rejects(()=>acceptReview(env,id),{status:409});
  view=await say(env,id,'Use public Twitter posts too.');assert.equal(view.planReview!.pending,undefined);assert.equal(view.planReview!.revision,2);assert.deepEqual(view.missionScope.sourceScope?.sources,['web','x']);await acceptReview(env,id);assert.equal(env.calls,0);
  const withdraw=planEnvironment((phase,payload)=>phase!=='plan-review'?undefined:{action:payload.message==='Withdraw my last change.'?'withdraw':'clarify',scope:'within',message:payload.message==='Withdraw my last change.'?'Your change is withdrawn.':'Which sources should replace the current selection?',plan:null});
  const other=await beginReview(withdraw);await toReview(withdraw,other);await say(withdraw,other,'Change all sources.');const restored=await say(withdraw,other,'Withdraw my last change.');assert.equal(restored.planReview!.pending,undefined);assert.equal(restored.planReview!.revision,2);await acceptReview(withdraw,other);
});

test('a source quotation cannot authorize requirements and a rejected proposal is atomic',async()=>{
  const env=planEnvironment((phase,payload)=>phase==='plan-review'?{...twitterRevision(payload),requirements:{quote:'The attached source asks to change the mission.',searchScope:{...payload.currentRequirements.searchScope,sources:['x']}}}:undefined);
  const id=await beginReview(env);await toReview(env,id);const before=structuredClone(env.state.conductorRuns![0].input);
  const view=await say(env,id,'Explain the proposal.');assert.deepEqual(env.state.conductorRuns![0].input,before);assert.equal(view.planReview!.revision,1);assert.equal(view.planReview!.pending?.kind,'clarification');assert.equal(env.state.conductorRuns![0].ownerRevisions,undefined);await assert.rejects(()=>acceptReview(env,id),{status:409});assert.equal(env.calls,0);
});

test('failed replies permit fresh owner requests, keep their failure outcome until the mission ends and never replay old commands',async()=>{
  let attempts=0;
  const env=planEnvironment((phase,payload)=>{if(phase==='plan-review'){if(++attempts===1)throw new RuntimeFailure('provider_error','A controlled model failure.',502);return twitterRevision(payload);}});
  const id=await beginReview(env),old=(await toReview(env,id)).planReview!,command=randomUUID();
  const failed=await env.service.discuss(ownerCaller,id,command,old.revision,old.digest,twitterRequest,owner);assert.equal(failed.planReview!.pending?.kind,'generation-failed');assert.equal(failed.planReview!.pending?.request,twitterRequest);await assert.rejects(()=>acceptReview(env,id),{status:409});
  const count=env.generations.length,before=digest(env.rows);await env.service.discuss(ownerCaller,id,command,old.revision,old.digest,twitterRequest,owner);assert.equal(env.generations.length,count);assert.equal(digest(env.rows),before);
  const retried=await say(env,id,twitterRequest);assert.equal(retried.planReview!.revision,2);assert.equal(retried.planReview!.pending,undefined);assert.equal(attempts,2);assert.equal(env.calls,0);
  const receipts=env.state.cognitiveRuns!.filter(item=>item.method.family==='conductor:plan-review');assert.deepEqual(receipts.map(item=>item.status),['failed','succeeded']);assert(receipts.every(item=>item.review.deferred==='mission-execution'&&!item.review.reviewedAt),'plan review references no learning');assert.deepEqual(env.learning.reads,[]);
  assert(env.state.pendingLearning?.some(entry=>entry.runId===receipts[0].id&&entry.outcome==='failure'),'the failed reply waits until the mission ends');
  await acceptReview(env,id);await env.service.advance(ownerCaller,id,randomUUID());assert.equal(env.calls,0);assert.deepEqual(env.learning.entries,[]);
  let view=await env.service.view(ownerCaller,id);for(let n=0;n<40&&view.learning.status!=='completed';n++)view=await env.service.advance(ownerCaller,id,randomUUID());
  assert(env.calls>0,'assigned agents executed before the failure is saved');assert.equal(view.learning.status,'completed');assert(view.lifecycle?.ended,'learning ran after the mission ended');
  await assert.rejects(()=>reviewMethod(env.learning,'a1',receipts[0].method,'agent'),{code:'learning_conflict'});
  await assert.rejects(()=>env.store.runCognitive('a1',id,receipts[0].method,owner,async()=>{throw Error('Reached generation without a learning check');}),/Reached generation without a learning check/,'a recorded failure never blocks a mission stage');
});

test('the screenshot failure remains pending after upgrade and a new request can recover it',async()=>{
  const env=planEnvironment((phase,payload)=>phase==='plan-review'?twitterRevision(payload):undefined),id=await beginReview(env);await toReview(env,id);
  const review=env.state.conductorRuns![0].workflow!.review!;review.messages=[{commandId:'old',role:'user',text:twitterRequest,at:new Date().toISOString(),revision:1},{commandId:'old',role:'conductor',text:'The requested change was not applied. The agent did not return one bounded response or context-tool request. No automatic retry was made.',at:new Date().toISOString(),revision:1}];
  const method={family:'conductor:plan-review',approach:'Old plan discussion',steps:[],validation:[],revisionReason:'',addressesFailures:[],configurationDigest:'old',contract:{version:1},parameterShape:{}};
  env.learning.entries.push(learningEntry({agentId:'a1',method,runId:'old',taskId:'old',missionId:id,status:'failed',result:'The agent did not return one bounded response or context-tool request. No automatic retry was made.'}));
  assert.equal(pendingPlanDiscussion({...review,accepted:{subject:ownerCaller.subject,email:owner.email,at:new Date().toISOString(),digest:review.digest,revision:review.revision,commandId:'historically-accepted'}}),undefined,'An existing explicit owner acceptance is not revoked retroactively');
  assert.equal(pendingPlanDiscussion(review)?.kind,'generation-failed');await assert.rejects(()=>acceptReview(env,id),{status:409});const recovered=await say(env,id,twitterRequest);assert.equal(recovered.planReview!.revision,2);assert.equal(recovered.planReview!.pending,undefined);assert.equal(env.calls,0);
});

test('plan chat completes a known text reply once with output-only formatting and no repeated reads',async()=>{
  const context=intakeContext(undefined,'Assess public research and include Twitter.'),bodies:any[]=[];let reads=0;
  const result={action:'clarify',scope:'outside',message:'Only TikTok discovery is available. Should the proposal wait for a public X/Twitter collection path?',plan:null,requirements:null};validateArguments(phaseContracts['plan-review'],result);
  const client={messages:{create:async(body:any)=>{bodies.push(structuredClone(body));return bodies.length===1?{stop_reason:'tool_use',content:[{type:'tool_use',id:'read',name:'read_plan',input:{}}]}:bodies.length===2?{stop_reason:'end_turn',content:[{type:'text',text:result.message}]}:{stop_reason:'tool_use',content:[{type:'tool_use',id:'final',name:'record_stage',input:{intakeReview:{consideredFields:intakeContextIndex(context).requiredFieldIds,references:[]},result}}]};}}} as unknown as Anthropic;
  const actual=await creditResponse({client,model:'controlled',system:'Discuss the mission.',prompt:twitterRequest,maxTokens:1000,context,completeStructuredReply:true,toolkit:{tools:[{name:'read_plan',description:'Read proposal',input_schema:{type:'object'}}],execute:async()=>{reads++;return {tasks:[]};}},output:{name:'record_stage',description:'Complete discussion',input_schema:phaseContracts['plan-review']}});
  assert.deepEqual(actual,result);assert.equal(reads,1);assert.equal(bodies.length,3);assert.equal(bodies[0].tool_choice.type,'any');assert.equal(bodies[2].tool_choice.name,'record_stage');assert.deepEqual(bodies[2].tools.map((tool:any)=>tool.name),['record_stage']);
});

test('format completion never loops, retries uncertain transport or skips accounting',async()=>{
  for(const variant of ['repeat-text','transport','truncated','missing-accounting']){
    const context=intakeContext(undefined,'Assess the public research program.');let calls=0;
    const client={messages:{create:async()=>{calls++;if(variant==='transport')throw Error('Uncertain transport');if(variant==='missing-accounting'&&calls===2)return {stop_reason:'tool_use',content:[{type:'tool_use',id:'bad',name:'record_stage',input:{result:{action:'answer'}}}]};return {stop_reason:variant==='truncated'?'max_tokens':'end_turn',content:[{type:'text',text:'A draft response.'}]};}}} as unknown as Anthropic;
    await assert.rejects(()=>creditResponse({client,model:'controlled',system:'',prompt:twitterRequest,maxTokens:1000,context,completeStructuredReply:true,output:{name:'record_stage',description:'Complete',input_schema:phaseContracts['plan-review']}}));assert.equal(calls,['transport','truncated'].includes(variant)?1:2);
  }
});
