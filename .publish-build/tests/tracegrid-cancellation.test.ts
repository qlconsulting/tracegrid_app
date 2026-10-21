import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createInteractiveConductor } from '../lib/tracegrid/conductor/interactive';
import { traceGridCaller } from '../lib/tracegrid/conductor/auth';
import { digest } from '../lib/tracegrid/runtime/validation';
import { hasReviewedMissionResult } from '../lib/tracegrid/conductor/outcome';
import { initialWorkspace } from '../lib/tracegrid/runtime/persistence-types';
import type { ToolAdapter } from '../lib/tracegrid/runtime/contracts';
import { acceptReview, beginReview, browserCommand, owner, ownerCaller, planEnvironment, toReview } from './plan-review-fixtures';

function gate(){let enter!:()=>void,release!:()=>void;const entered=new Promise<void>(resolve=>{enter=resolve;}),released=new Promise<void>(resolve=>{release=resolve;});return {enter,release,entered,released};}

test('owner cancellation at plan review closes once, preserves the proposal and blocks stale acceptance',async()=>{
 const env=planEnvironment(),id=await beginReview(env),before=await toReview(env,id),review=before.planReview!;
 const beforeWorkspace=structuredClone(env.state.workspace),beforeRegistry=await env.store.registry(owner);
 const response=await env.handlers.POST(browserCommand({action:'cancel',runId:id}));assert.equal(response.status,200);
 const final=await response.json();assert.equal(final.run.status,'cancelled');assert.equal(final.lifecycle.ended,true);assert.equal(final.canCancel,false);assert.equal(final.cancellation.requestedBy,ownerCaller.subject);assert.deepEqual(final.planReview,review);assert.equal(hasReviewedMissionResult(final.run),false);assert.equal(env.state.workspace.activeMissionId,null);assert(env.state.workspaceHistory?.some(item=>item.missionId===id));assert.equal(env.calls,0);
 const archived=env.state.workspaceHistory?.find(item=>item.missionId===id);
 assert.deepEqual(archived?.workspace,beforeWorkspace);
 assert.deepEqual(env.state.workspace,{...structuredClone(initialWorkspace),revision:beforeWorkspace.revision+1});
 const historyResponse=await env.handlers.GET(new Request('https://tracegrid.example.org/api/missions'));
 assert.equal(historyResponse.status,200);const history=await historyResponse.json();
 assert(history.missions.some((item:{id:string;status:string})=>item.id===id&&item.status==='cancelled'));
 const saved=digest(env.rows);await env.handlers.POST(browserCommand({action:'cancel',runId:id}));assert.equal(digest(env.rows),saved);
 await assert.rejects(()=>env.store.conductorAcceptPlan(ownerCaller,id,randomUUID(),review.revision,review.digest,owner),{status:409});
 if(process.env.CANCELLATION_UI_FIXTURE)writeFileSync(process.env.CANCELLATION_UI_FIXTURE,JSON.stringify({before,final,registry:beforeRegistry,finalRegistry:await env.store.registry(owner),workspace:beforeWorkspace,clearedWorkspace:env.state.workspace,history}));
});

test('cancellation is owner-only and same-origin; failed authorization leaves the run untouched',async()=>{
 const env=planEnvironment(),id=await beginReview(env),before=digest(env.rows);
 await assert.rejects(()=>env.store.conductorCancel(ownerCaller,id,{...owner,role:'worker'}),{status:403});
 const other={...owner,subject:'another-owner'};await assert.rejects(()=>env.store.conductorCancel(ownerCaller,id,other),{status:403});await assert.rejects(()=>env.store.conductorCancel(traceGridCaller(other),id,other),{status:404});
 const cross=new Request('https://tracegrid.example.org/api/missions',{method:'POST',headers:{'Content-Type':'application/json','sec-fetch-site':'cross-site'},body:JSON.stringify({action:'cancel',runId:id})});assert.equal((await env.handlers.POST(cross)).status,403);assert.equal(digest(env.rows),before);
});

test('cancellation during generation survives store reconstruction and retains the successful result before closing',async()=>{
 const hold=gate();const env=planEnvironment(async(phase,_payload,context)=>{if(phase==='plan'&&context.agent.id==='a2'){hold.enter();await hold.released;}return undefined;});const id=await beginReview(env);
 for(let n=0;n<3;n++)await env.service.advance(ownerCaller,id,randomUUID());
 const pending=env.service.advance(ownerCaller,id,randomUUID());await hold.entered;
 try{
  const response=await env.handlers.POST(browserCommand({action:'cancel',runId:id}));assert.equal(response.status,200);const view=await response.json();assert.equal(view.execution,'cancelling');assert.equal(view.lifecycle?.ended??false,false);assert.equal(env.state.workspace.activeMissionId,id);
  const fresh=createInteractiveConductor({store:createDurableStore(env.journal,env.learning),clients:env.clients,adapters:env.adapters});assert((await fresh.view(ownerCaller,id)).cancellation);
  const count=env.generations.length,stored=digest(env.rows);await env.store.conductorCancel(ownerCaller,id,owner);await fresh.advance(ownerCaller,id,randomUUID());assert.equal(digest(env.rows),stored);assert.equal(env.generations.length,count);
 }finally{hold.release();}
 const final=await pending;assert.equal(final.run.status,'cancelled');assert.equal(final.lifecycle?.ended,true);assert.equal(env.state.workspace.activeMissionId,null);assert(env.state.conductorRuns![0].workflow!.plannerDraft);assert(env.state.conductorRuns![0].diagnostics?.some(x=>x.agentId==='a2'&&x.phase==='conductor:plan'&&x.status==='succeeded'));assert.equal(env.generations.filter(x=>x.agentId==='a1'&&x.phase==='plan').length,0);assert.equal(env.calls,0);
});

test('cancelling a plan discussion saves its reply, then closes without accepting the proposal',async()=>{
 const hold=gate(),env=planEnvironment(async phase=>{if(phase==='plan-review'){hold.enter();await hold.released;}return undefined;});const id=await beginReview(env),review=(await toReview(env,id)).planReview!;
 const pending=env.service.discuss(ownerCaller,id,randomUUID(),review.revision,review.digest,'Explain the selected sources.',owner);await hold.entered;
 try{await env.store.conductorCancel(ownerCaller,id,owner);assert.equal((await env.service.view(ownerCaller,id)).execution,'cancelling');await assert.rejects(()=>env.store.conductorAcceptPlan(ownerCaller,id,randomUUID(),review.revision,review.digest,owner),{status:409});}finally{hold.release();}
 const final=await pending;assert.equal(final.run.status,'cancelled');assert.equal(final.planReview!.messages.length,2);assert.equal(final.planReview!.accepted,undefined);assert.equal(env.calls,0);assert.equal(env.state.workspace.activeMissionId,null);
});

test('cancelling at exact-task approval cancels queued tasks without dispatch or approving them',async()=>{
 const env=planEnvironment();env.state.tools[0].effect='unknown';const id=await beginReview(env);await toReview(env,id);await acceptReview(env,id);
 let view=await env.service.view(ownerCaller,id);for(let i=0;i<20&&view.execution==='ready';i++)view=await env.service.advance(ownerCaller,id,randomUUID());assert.equal(view.execution,'approval');const approval=view.approval!;
 await env.store.conductorCancel(ownerCaller,id,owner);assert.equal(env.state.tasks.find(x=>x.id===approval.taskId)?.status,'cancelled');assert.equal(env.calls,0);assert.equal(env.state.workspace.activeMissionId,null);
 await assert.rejects(()=>env.store.conductorApprove(ownerCaller,id,approval.taskId,approval.digest,owner),{status:409});
});

test('a dispatched collection is not aborted or replayed; its saved evidence survives cancellation',async()=>{
 const env=planEnvironment(),hold=gate();let calls=0;
 const adapter:ToolAdapter={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){await permit.beforeDispatch();calls++;hold.enter();await hold.released;return {data:{url:'https://evidence.example.org/report',text:'The public research program launched in September.'}};}};
 const service=createInteractiveConductor({store:env.store,clients:env.clients,adapters:{api:adapter,mcp:adapter,managed:adapter}});
 const id=await beginReview(env);await toReview(env,id);await acceptReview(env,id);let view=await service.view(ownerCaller,id);
 for(let n=0;n<20&&view.step!=='collect'&&view.execution==='ready';n++)view=await service.advance(ownerCaller,id,randomUUID());assert.equal(view.step,'collect');if(view.approval)await env.store.conductorApprove(ownerCaller,id,view.approval.taskId,view.approval.digest,owner);
 const pending=service.advance(ownerCaller,id,randomUUID());await hold.entered;
 try{await env.store.conductorCancel(ownerCaller,id,owner);assert.equal(env.state.workspace.activeMissionId,id);assert.equal(env.state.invocations.find(x=>x.missionId===id)?.status,'running');assert.equal((await service.view(ownerCaller,id)).execution,'cancelling');}finally{hold.release();}
 const final=await pending;assert.equal(final.run.status,'cancelled');assert.equal(final.collection.length,1);assert.equal(env.state.invocations.find(x=>x.missionId===id)?.status,'succeeded');assert.equal(env.state.workspace.activeMissionId,null);await service.advance(ownerCaller,id,randomUUID());assert.equal(calls,1);assert(!env.generations.some(x=>x.phase==='validate'));
});

test('uncertain outcomes remain pending; only an expired proven-settled operation can be reconciled and cancelled',async()=>{
 for(const uncertain of [false,true]){
  const env=planEnvironment(),id=await beginReview(env);await env.store.conductorClaimStep(ownerCaller,id,randomUUID());const record=env.state.conductorRuns![0];record.deadline=new Date(Date.now()-20000).toISOString();if(uncertain)record.run.status='indeterminate';
  await env.store.conductorCancel(ownerCaller,id,owner);const view=await env.service.view(ownerCaller,id);assert.equal(view.execution,'cancelling');assert.equal(view.canReconcile,!uncertain);assert.equal(env.state.workspace.activeMissionId,id);
  if(uncertain)await assert.rejects(()=>env.store.conductorReconcile(ownerCaller,id,'The model outcome is still unconfirmed.',owner),{status:409});
  else{await env.store.conductorReconcile(ownerCaller,id,'All operations settled before the execution lease expired.',owner);assert.equal((await env.service.view(ownerCaller,id)).run.status,'cancelled');assert.equal(env.state.workspace.activeMissionId,null);}
  assert.equal(env.calls,0);assert.equal(env.generations.length,0);
 }
});

test('cancellation wins the final-report checkpoint without losing reviewed artifacts or claiming completion',async()=>{
 const hold=gate(),env=planEnvironment(async phase=>{if(phase==='report'){hold.enter();await hold.released;}return undefined;});const id=await beginReview(env);await toReview(env,id);await acceptReview(env,id);
 const pending=(async()=>{let view=await env.service.view(ownerCaller,id);for(let n=0;n<30&&view.execution==='ready';n++)view=await env.service.advance(ownerCaller,id,randomUUID());return view;})();
 await Promise.race([hold.entered,pending.then(()=>{throw Error('The report stage did not start.');})]);
 try{await env.store.conductorCancel(ownerCaller,id,owner);assert.equal(env.state.workspace.activeMissionId,id);}finally{hold.release();}
 const final=await pending;assert.equal(final.run.status,'cancelled');assert.equal(final.lifecycle?.status,'Cancelled');assert(final.run.result?.summary);assert.equal(final.run.result?.qa.status,'passed');assert.equal(hasReviewedMissionResult(final.run),false);assert.equal(env.calls,1);assert.equal(env.state.workspace.activeMissionId,null);
});

test('an expired settled plan discussion exposes reconciliation for its saved cancellation',async()=>{
 const env=planEnvironment(),id=await beginReview(env),review=(await toReview(env,id)).planReview!;
 await env.store.conductorBeginPlanDiscussion(ownerCaller,id,randomUUID(),review.revision,review.digest,'Explain the proposal.',owner);
  env.state.conductorRuns![0].deadline=new Date(Date.now()-20000).toISOString();await env.store.conductorCancel(ownerCaller,id,owner);
 const view=await env.service.view(ownerCaller,id);assert.equal(view.execution,'cancelling');assert.equal(view.canReconcile,true);
 await env.store.conductorReconcile(ownerCaller,id,'The discussion lease expired before generation was reserved.',owner);
 assert.equal((await env.service.view(ownerCaller,id)).run.status,'cancelled');assert.equal(env.state.workspace.activeMissionId,null);
});

test('cancelling a historical completed outcome does not relabel it as cancelled',async()=>{
 const env=planEnvironment(),id=await beginReview(env);env.state.conductorRuns![0].run.status='completed';const before=digest(env.rows);await env.store.conductorCancel(ownerCaller,id,owner);assert.equal(digest(env.rows),before);assert.equal((await env.service.view(ownerCaller,id)).canCancel,false);
});
