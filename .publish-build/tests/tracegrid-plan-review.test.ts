import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {createDurableStore} from '../lib/tracegrid/runtime/durable-store';
import {createAgentRuntime} from '../lib/tracegrid/runtime/engine';
import {createInteractiveConductor} from '../lib/tracegrid/conductor/interactive';
import {createConductorService} from '../lib/tracegrid/conductor/service';
import {traceGridCaller} from '../lib/tracegrid/conductor/auth';
import {decideAnalyticAgents} from '../lib/tracegrid/conductor/validation-handoff';
import {localMissionInput} from '../lib/tracegrid/conductor/local-input';
import {digest} from '../lib/tracegrid/runtime/validation';
import {phaseContracts} from '../lib/tracegrid/conductor/clients';
import {validateArguments} from '../lib/tracegrid/runtime/validation';
import {connectionScope} from '../lib/tracegrid/tool-access';
import {planEnvironment,beginReview,toReview,acceptReview,browserCommand,owner,ownerCaller,reviewMission} from './plan-review-fixtures';

test('model contracts expose plan discussion and original-source analysis without an approval field',()=>{
  validateArguments(phaseContracts['plan-review'],{action:'answer',scope:'within',message:'Review the selected sources.',plan:null});
  assert.throws(()=>validateArguments(phaseContracts['plan-review'],{action:'answer',scope:'within',message:'Approved',plan:null,accepted:true}));
  validateArguments(phaseContracts.analyze,{report:'Original-source analysis',extractionEvidenceIds:['evidence-1'],artifacts:[]});
});

test('incoming saved proposals retain their discussion and migrate only on an explicit owner action',async()=>{
  const env=planEnvironment(),id=await beginReview(env);await toReview(env,id);const record=env.state.conductorRuns![0],flow=record.workflow!;
  delete flow.review;delete record.planReviewRequired;flow.awaitingPlanApproval=true;flow.planChat=[{role:'conductor',content:'Earlier saved proposal discussion.',at:record.run.updatedAt}];record.run.blockers=['Review this collection plan before agent tasking.'];record.run.stages.find(stage=>stage.id==='planning')!.status='blocked';
  const before=digest(env.rows),view=await env.service.view(ownerCaller,id);assert.equal(digest(env.rows),before);assert.equal(view.run.status,'planning');assert.deepEqual(view.run.blockers,[]);assert.equal(view.planReview?.messages[0].text,'Earlier saved proposal discussion.');assert.equal(view.run.stages.find(stage=>stage.id==='planning')?.status,'pending');
  const review=view.planReview!;await env.store.conductorAcceptPlan(ownerCaller,id,randomUUID(),review.revision,review.digest,owner);assert.equal(env.state.conductorRuns![0].workflow?.review?.accepted?.subject,ownerCaller.subject);assert.equal(env.calls,0);
});

test('native mission names remain consistent in review and historical registry projections',async()=>{
 const env=planEnvironment(),id=await beginReview(env),saved=env.state.missions.find(item=>item.id===id)!;
 assert.equal(saved.name,reviewMission.name);assert.equal((await env.service.view(ownerCaller,id)).name,reviewMission.name);
 saved.name='Historical objective used as a label';const before=digest(env.rows);
 const registry=await env.store.registry(owner);assert.equal(registry.missions.find(item=>item.id===id)!.name,reviewMission.name);assert.equal(digest(env.rows),before);
});

test('intake and planning stop at durable human review without collectors, grants, provider calls or page reads',async()=>{
  const env=planEnvironment();const id=await beginReview(env);assert.equal(env.generations.length,0);assert.equal(env.calls,0);
  const view=await toReview(env,id);assert.equal(view.execution,'plan-review');assert.equal(view.run.status,'planning');assert.equal(view.step,'plan-review');assert(view.planReview);assert.equal(view.lifecycle,null);
  assert.deepEqual(view.run.agents.map(agent=>agent.id),['a1','a2']);assert.equal(env.generations[0].phase,'specify');assert.equal(env.generations[0].agentId,'a2');assert.deepEqual(env.generations.filter(item=>item.phase==='plan').map(item=>item.agentId),['a2','a1']);
  assert.equal(env.state.tasks.filter(task=>task.missionId===id).length,0);assert.deepEqual(view.assignments,[]);assert.equal(env.calls,0);assert.deepEqual(env.state.grants,[]);assert.deepEqual(view.collection,[]);
  const before=digest(env.rows);env.state.conductorRuns![0].deadline=new Date(Date.now()-1000).toISOString();const idle=digest(env.rows);
  const fresh=createInteractiveConductor({store:createDurableStore(env.journal,env.learning),clients:env.clients,adapters:env.adapters,readCommandPage:async()=>{throw Error('Planning must not browse.');}});
  assert.equal((await fresh.view(ownerCaller,id)).run.status,'planning');await fresh.advance(ownerCaller,id,randomUUID());assert.equal(digest(env.rows),idle);assert.notEqual(before,idle);
  if(process.env.PLAN_REVIEW_FIXTURE_FILE)writeFileSync(process.env.PLAN_REVIEW_FIXTURE_FILE,JSON.stringify({view,registry:await env.store.registry(owner),workspace:env.state.workspace}));
});

test('only the signed-in owner explicitly accepting the current revision can release execution',async()=>{
  const env=planEnvironment(),id=await beginReview(env),view=await toReview(env,id),review=view.planReview!;const commandId=randomUUID();
  for(const actor of [{...owner,role:'worker' as const},{...owner,subject:'another-user'}])await assert.rejects(()=>env.store.conductorAcceptPlan(ownerCaller,id,commandId,review.revision,review.digest,actor),{status:403});
  await assert.rejects(()=>env.store.conductorAcceptPlan(traceGridCaller({...owner,subject:'another-user'}),id,commandId,review.revision,review.digest,{...owner,subject:'another-user'}),{status:404});
  for(const wrong of [{revision:review.revision+1,digest:review.digest},{revision:review.revision,digest:'f'.repeat(64)}])await assert.rejects(()=>env.store.conductorAcceptPlan(ownerCaller,id,commandId,wrong.revision,wrong.digest,owner),{status:409});
  const response=await env.handlers.POST(browserCommand({action:'accept-plan',runId:id,commandId,revision:review.revision,digest:review.digest,accepted:false}));assert.equal(response.status,400);
  await env.store.conductorAcceptPlan(ownerCaller,id,commandId,review.revision,review.digest,owner);const accepted=await env.service.view(ownerCaller,id);assert.equal(accepted.step,'assign-agents');assert.equal(accepted.planReview?.accepted?.subject,ownerCaller.subject);assert.equal(env.calls,0);assert.deepEqual(accepted.assignments,[]);
  const saved=digest(env.rows);await env.store.conductorAcceptPlan(ownerCaller,id,commandId,review.revision,review.digest,owner);assert.equal(digest(env.rows),saved);
  await assert.rejects(()=>env.store.conductorAcceptPlan(ownerCaller,id,commandId,review.revision+1,review.digest,owner),{status:409});
});

test('chat saying approve never accepts and replay never repeats a model request',async()=>{
  const env=planEnvironment(),id=await beginReview(env),review=(await toReview(env,id)).planReview!,commandId=randomUUID();
  const body={action:'discuss-plan',runId:id,commandId,revision:review.revision,digest:review.digest,message:'Approve this plan and start now.'};
  assert.equal((await env.handlers.POST(browserCommand(body))).status,200);const view=await env.service.view(ownerCaller,id);assert.equal(view.execution,'plan-review');assert.equal(view.planReview?.accepted,undefined);assert.equal(env.calls,0);assert.equal(view.planReview?.messages.length,2);
  const count=env.generations.length,before=digest(env.rows);await env.handlers.POST(browserCommand(body));assert.equal(env.generations.length,count);assert.equal(digest(env.rows),before);
  assert.equal((await env.handlers.POST(browserCommand({...body,message:'Different message'}))).status,409);
});

test('an in-scope replacement increments the version, invalidates stale acceptance and returns to review',async()=>{
  const env=planEnvironment((phase,payload)=>phase==='plan-review'?{action:'revise',scope:'within',message:'Prioritized the original public research report.',plan:{...payload.currentPlan,tasks:payload.currentPlan.tasks.map((task:any)=>({...task,task:'Prioritize the original public research report before supplementary public reports.'}))}}:undefined);
  const id=await beginReview(env),old=(await toReview(env,id)).planReview!;
  const revised=await env.service.discuss(ownerCaller,id,randomUUID(),old.revision,old.digest,'Prioritize the original report.',owner);assert.equal(revised.execution,'plan-review');assert.equal(revised.planReview!.revision,old.revision+1);assert.notEqual(revised.planReview!.digest,old.digest);assert.match(revised.planReview!.plan.tasks[0].task,/Prioritize/);assert.equal(revised.planReview!.accepted,undefined);
  await assert.rejects(()=>env.store.conductorAcceptPlan(ownerCaller,id,randomUUID(),old.revision,old.digest,owner),{status:409});assert.equal(env.calls,0);assert.deepEqual(revised.assignments,[]);
  if(process.env.PLAN_REVIEW_REVISED_FILE)writeFileSync(process.env.PLAN_REVIEW_REVISED_FILE,JSON.stringify(revised));
});

test('unsupported candidates ask for clarification and prevent acceptance of the stale proposal',async()=>{
  for(const variant of ['outside','source','tool']) {
    const env=planEnvironment((phase,payload)=>phase==='plan-review'?{action:variant==='outside'?'decline':'revise',scope:variant==='outside'?'outside':'within',message:'Requested source is outside the selected Web scope.',plan:variant==='outside'?null:{...payload.currentPlan,tasks:payload.currentPlan.tasks.map((task:any)=>({...task,...(variant==='source'?{sources:['facebook']}:{toolId:'invented-tool'})}))}}:undefined);
    const id=await beginReview(env),old=(await toReview(env,id)).planReview!;const view=await env.service.discuss(ownerCaller,id,randomUUID(),old.revision,old.digest,'Search Facebook using an unapproved provider.',owner);
    assert.equal(view.execution,'plan-review');assert.equal(view.planReview!.digest,old.digest);assert.deepEqual(view.planReview!.plan,old.plan);assert.match(view.planReview!.messages.at(-1)!.text,/\?/);assert.equal(view.planReview!.pending?.kind,'clarification');await assert.rejects(()=>acceptReview(env,id),{status:409});assert.equal(env.calls,0);
    await env.service.discuss(ownerCaller,id,randomUUID(),old.revision,old.digest,'Explain the boundary again.',owner);
    assert.equal(env.generations.filter(item=>item.phase==='plan-review').length,2);assert(!env.learning.entries.some(entry=>entry.method.family==='conductor:plan-review'&&entry.outcome==='failure'),'An ordinary declined change must not poison future plan discussion');
  }
});

test('acceptance and another discussion cannot race a pending Conductor reply',async()=>{
  let enter!:()=>void,release!:()=>void;const entered=new Promise<void>(resolve=>{enter=resolve;}),gate=new Promise<void>(resolve=>{release=resolve;});
  const env=planEnvironment(async phase=>{if(phase==='plan-review'){enter();await gate;}return undefined;});const id=await beginReview(env),review=(await toReview(env,id)).planReview!,commandId=randomUUID();
  const pending=env.service.discuss(ownerCaller,id,commandId,review.revision,review.digest,'Explain the sources.',owner);await entered;
  await assert.rejects(()=>env.store.conductorAcceptPlan(ownerCaller,id,randomUUID(),review.revision,review.digest,owner),{status:409});await assert.rejects(()=>env.service.discuss(ownerCaller,id,randomUUID(),review.revision,review.digest,'Another question',owner),{status:409});
  const duplicate=await env.service.discuss(ownerCaller,id,commandId,review.revision,review.digest,'Explain the sources.',owner);assert.equal(duplicate.execution,'running');release();const final=await pending;assert.equal(final.execution,'plan-review');assert.equal(env.generations.filter(item=>item.phase==='plan-review').length,1);
});

test('direct tasking, grant creation, forged acceptance and provider dispatch are blocked before acceptance',async()=>{
  const env=planEnvironment(),id=await beginReview(env);await toReview(env,id);const record=env.state.conductorRuns![0];
  record.workflow!.activeCommand={id:randomUUID(),until:new Date(Date.now()+60000).toISOString()};record.deadline=record.workflow!.activeCommand.until;
  await assert.rejects(()=>env.store.conductorAssign(ownerCaller,id,record.token,[...record.run.agents,{id:'agent-1',name:'Collector',task:'Collect the report',expertise:[],toolIds:[env.state.tools[0].id],status:'assigned'}]),{status:409});
  await assert.rejects(()=>env.store.conductorTask(ownerCaller,id,record.token,'agent-1',env.state.tools[0].id,{query:'report'}),{status:409});
  const next=structuredClone(record);next.workflow!.review!.accepted={subject:ownerCaller.subject,email:owner.email,at:new Date().toISOString(),digest:next.workflow!.review!.digest,revision:1,commandId:randomUUID()};await assert.rejects(()=>env.store.conductorCheckpoint(ownerCaller,id,record.token,next),{status:403});
  const task={...env.state.tasks[0],id:'attempted-bypass',missionId:id,purpose:'collection' as const};env.state.tasks.push(task);
  const actor={subject:ownerCaller.subject,email:'',role:'worker' as const,missionId:id,taskId:task.id};
  const runtime=createAgentRuntime({store:env.store,adapters:env.adapters,identity:{authenticate:async()=>actor}});await assert.rejects(()=>runtime.execute(task.id),{status:403});assert.equal(env.calls,0);assert.deepEqual(env.state.grants,[]);
});

test('tool changes and revocation invalidate acceptance without changing the proposal',async()=>{
  for(const variant of ['revoke','schema','scope']){const env=planEnvironment(),id=await beginReview(env),review=(await toReview(env,id)).planReview!;
    if(variant==='revoke')env.state.agents[0].enabled=false;else if(variant==='schema')env.state.tools[0].schemaDigest='changed';else env.state.conductorRuns![0].input.features.risk=true;
    await assert.rejects(()=>env.store.conductorAcceptPlan(ownerCaller,id,randomUUID(),review.revision,review.digest,owner));assert.equal((await env.service.view(ownerCaller,id)).execution,'plan-review');assert.equal(env.calls,0);
  }
});

test('revoking provider access after plan acceptance still prevents task dispatch and grant creation',async()=>{
  const env=planEnvironment(),id=await beginReview(env);await toReview(env,id);await acceptReview(env,id);
  let view=await env.service.view(ownerCaller,id);for(let i=0;i<20&&view.step!=='collect'&&view.execution==='ready';i++)view=await env.service.advance(ownerCaller,id,randomUUID());assert.equal(view.step,'collect');
  env.state.toolAccess=[{scope:connectionScope(env.state.connections[0]),agentId:'agent-1',enabled:false}];
  const stopped=await env.service.advance(ownerCaller,id,randomUUID());assert.notEqual(stopped.run.status,'completed');assert.equal(env.calls,0);assert.deepEqual(env.state.grants,[]);assert(stopped.recoveryActions.length>0,'the refused task is recorded under tool exhaustion');
});

test('accepted plans continue through definitions, exact task approval, collection, QA and conductor reporting',async()=>{
  const env=planEnvironment();env.state.tools[0].effect='unknown';const id=await beginReview(env);await toReview(env,id);await acceptReview(env,id);let view=await env.service.view(ownerCaller,id);
  for(let i=0;i<30&&view.execution==='ready';i++)view=await env.service.advance(ownerCaller,id,randomUUID());assert.equal(view.execution,'approval');assert.equal(env.calls,0);assert(view.approval);
  await env.store.conductorApprove(ownerCaller,id,view.approval.taskId,view.approval.digest,owner);
  view=await env.service.view(ownerCaller,id);for(let i=0;i<30&&view.execution==='ready';i++)view=await env.service.advance(ownerCaller,id,randomUUID());assert.equal(view.run.status,'completed');assert.equal(env.calls,1);assert.equal(view.run.result?.qa.status,'passed');assert(env.generations.some(item=>item.phase==='report'));
});

test('the conductor can reject a QA package; the mission ends conditional with the objection disclosed, never completed',async()=>{
  const env=planEnvironment((phase,payload)=>phase==='report'?{passed:false,issues:['The package does not satisfy the requested deliverable.'],evidenceIds:payload.result.evidence.map((item:any)=>item.id)}:undefined),id=await beginReview(env);await toReview(env,id);await acceptReview(env,id);
  let view=await env.service.view(ownerCaller,id);for(let i=0;i<30&&view.execution==='ready';i++)view=await env.service.advance(ownerCaller,id,randomUUID());
  assert.equal(view.run.status,'conditional');assert.equal(view.run.result?.qa.status,'failed');assert(view.run.result?.gaps.some(gap=>/conductor did not accept/i.test(gap)));assert.match(view.run.blockers.join(' '),/Completed with conditions/);
});

test('requested artifacts remain assigned despite past advice, and extraction reaches QA',async()=>{
  assert(decideAnalyticAgents({},[{text:'a8 was not needed in an earlier mission'}],'Include images, video, audio and code.').assigned.includes('a8'));
  assert(decideAnalyticAgents({},[],'Include visual evidence.').assigned.includes('a8'));
  const images=planEnvironment(),imagesId=await beginReview(images,{...reviewMission,focus:['Images']});assert((await toReview(images,imagesId)).planReview?.analyticAssignment.includes('a8'));
  const env=planEnvironment(),id=await beginReview(env,{...reviewMission,description:'Assess the public research program and include images from original sources.'}),view=await toReview(env,id);assert(view.planReview?.analyticAssignment.includes('a8'));assert(!env.generations.some(item=>item.agentId==='a8'));
  await acceptReview(env,id);let running=await env.service.view(ownerCaller,id);for(let i=0;i<30&&running.execution==='ready';i++)running=await env.service.advance(ownerCaller,id,randomUUID());assert.equal(running.run.status,'completed');const consolidated=env.generations.find(item=>item.phase==='consolidate')!.payload as {reports:unknown[]};assert.equal(consolidated.reports.length,1);
});

test('a proposal with coverage gaps is planning and waiting for a human, never a failed mission',async()=>{
  const env=planEnvironment(phase=>phase==='plan'?{tasks:[],gaps:['No current tool covers this source.'],blockers:['A reviewed collection path is needed.']}:undefined),id=await beginReview(env),view=await toReview(env,id);assert.equal(view.run.status,'planning');assert.equal(view.execution,'plan-review');assert.equal(view.lifecycle,null);assert.deepEqual(view.run.blockers,[]);assert.equal(view.planReview?.plan.blockers.length,1);await assert.rejects(()=>acceptReview(env,id),{status:409});
});

test('a programmatic submission also stops at review and only the signed-in owner can accept it',async()=>{
  const env=planEnvironment();const caller=ownerCaller;const service=createConductorService({store:env.store,clients:env.clients,adapters:env.adapters});const request=randomUUID(),input=localMissionInput(reviewMission);
  const run=await service.submit(caller,request,'submitted-body',input);assert.equal(run.status,'accepted');assert.equal(env.generations.length,0);
  await env.store.conductorConfigure(caller,run.id,randomUUID(),0,{action:'choose-conductor',mode:'standard'},owner);
  const planned=await toReview(env,run.id);assert.equal(planned.run.status,'planning');assert.equal(env.calls,0);const review=env.state.conductorRuns![0].workflow!.review!;
  for(const actor of [{...owner,role:'worker' as const},{...owner,subject:'another-user'}])await assert.rejects(()=>env.store.conductorAcceptPlan(caller,run.id,randomUUID(),review.revision,review.digest,actor),{status:403});
  const before=digest(env.rows);await service.submit(caller,request,'submitted-body',input);await service.status(caller,run.id);assert.equal(digest(env.rows),before);
});
