import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { writeFileSync } from 'node:fs';
import { beginReview, owner, ownerCaller, planEnvironment, toReview } from './plan-review-fixtures';
import { reviewedDefinitionRevision, REVIEWED_PLANNER_TIMEOUT } from '../lib/tracegrid/conductor/definition-method';
import { recoverablePlannerPreparation } from '../lib/tracegrid/conductor/definition-recovery';
import { canReplan } from '../lib/tracegrid/conductor/store';
import { missionStatusMessage } from '../lib/tracegrid/conductor/public-status';
import { LEARNING_REVISION_REQUIRED, methodKey, reviewMethod, type LearningEntry } from '../lib/tracegrid/runtime/learning';
import { controlledLearning } from './learning-fixtures';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';

const failure:LearningEntry={
 key:REVIEWED_PLANNER_TIMEOUT,agentId:'a2',sourceAgentId:'a2',outcome:'failure',runId:'historical-definition',taskId:'historical-definition',missionId:'historical-uncertain-mission',recordedAt:'2026-09-26T03:58:34.000Z',status:'failed',result:'The external operation timed out. Its outcome may be unknown; it will not be automatically retried.',lesson:'Address the recorded failure before another attempt.',
 method:{family:'conductor:specify',approach:'Perform specify within the submitted source and feature scope',steps:['Review the assigned Success and Failure tables','Apply the agent definition and perform specify','Validate output and preserve provenance'],validation:['Respect mission-scoped assignments and exact task approval','Keep requested source, date, language and analytical scope','Reject invented collection, citations and completion'],contract:{protocol:'tracegrid-conductor-v1',phase:'specify',version:6},parameterShape:{input:'qualified-mission',records:'scoped-evidence'},revisionReason:'',addressesFailures:[],configurationDigest:'f56c438765f3d21bf041aabd840098a4fdf1694481a7ae1a092cfde535f1c24e'},
};

// No run reviews learning any more. Earlier releases saved missions whose planner definition the learning review refused before
// anything was reserved; this rebuilds that saved state so the resume path for such missions stays covered.
async function blockedPreparation() {
 const env=planEnvironment();env.learning.entries.push(structuredClone(failure));
 const runCognitive=env.store.runCognitive;let refused=false;
 env.store.runCognitive=(async(agentId:string,missionId:string,procedure:{family:string},...rest:unknown[])=>{if(!refused&&agentId==='a2'&&procedure.family==='conductor:specify'){refused=true;throw new RuntimeFailure('learning_conflict',LEARNING_REVISION_REQUIRED,409);}return (runCognitive as (...args:unknown[])=>unknown)(agentId,missionId,procedure,...rest);}) as typeof runCognitive;
 const id=await beginReview(env);env.state.conductorRuns!.find(r=>r.run.id===id)!.workflow!.learningPolicy=undefined;const view=await toReview(env,id);
 assert.equal(view.run.status,'blocked');assert.deepEqual(view.run.blockers,[LEARNING_REVISION_REQUIRED]);
 assert.equal(env.generations.length,0);assert.equal(env.calls,0);
 return {env,id,view};
}

test('the historical definition revision passes learning with a changed procedure and preserves unknown failures',async()=>{
 const revision=reviewedDefinitionRevision([failure])!;assert(revision);assert.deepEqual(revision.addressesFailures,[failure.key]);
 const learning=controlledLearning();learning.entries.push(failure);const method={...failure.method,...revision};
 assert.notEqual(methodKey(method),failure.key);assert.equal((await reviewMethod(learning,'a2',method)).matchedFailureKeys[0],failure.key);
 for(const unknown of [{...failure,key:'f'.repeat(64)},{...failure,agentId:'a7'},{...failure,result:'New provider failure'}])assert.equal(reviewedDefinitionRevision([unknown]),undefined);
 const unknown={...failure,key:'f'.repeat(64)};assert.equal(reviewedDefinitionRevision([failure,unknown]),undefined);learning.entries.push(unknown);
 await assert.rejects(reviewMethod(learning,'a2',method),/addressing every failure key/);
 assert.equal(learning.entries.length,2);
});

test('a recorded planner failure no longer stops preparation, because the Planning Agent is defined before learning starts',async()=>{
 const env=planEnvironment();env.learning.entries.push(structuredClone(failure));
 const id=await beginReview(env);const view=await toReview(env,id);
 assert.equal(view.execution,'plan-review');assert.deepEqual(env.learning.reads,[]);assert.equal(env.calls,0);
 const definition=env.state.cognitiveRuns!.find(r=>r.missionId===id&&r.agentId==='a2'&&r.method.family==='conductor:specify')!;
 assert.equal(definition.status,'succeeded');assert.equal(definition.review.deferred,'mission-execution');assert.deepEqual(definition.method.addressesFailures,[]);
 assert.deepEqual(env.learning.entries,[failure],'the historical failure is untouched and nothing is saved before agent assignment');
});

test('resume preserves completed preparation, makes one planner definition and stops at human acceptance',async()=>{
 const {env,id,view}=await blockedPreparation();assert.equal(view.canResumePreparation,true);
 const record=env.state.conductorRuns!.find(r=>r.run.id===id)!;const foundation=structuredClone(record.run.agents[0].artifacts),context=structuredClone(record.workflow!.planningContext),draft=structuredClone(record.mission);
 writeFileSync('/tmp/tracegrid-definition-browser.json',JSON.stringify(view),{mode:0o600});
 assert.equal(env.state.cognitiveRuns!.filter(r=>r.missionId===id).length,1);
 await env.service.view(ownerCaller,id);assert.equal(env.generations.length,0);
 env.clients.preflight=async()=>[];
 const command=randomUUID();await env.store.conductorReplan(ownerCaller,id,command,owner);
 await env.store.conductorReplan(ownerCaller,id,command,owner);
 assert.deepEqual(env.state.conductorRuns!.find(r=>r.run.id===id)!.workflow!.planningContext,context);
 const ready=await toReview(env,id);assert.equal(ready.execution,'plan-review');assert(ready.planReview);assert.equal(ready.planReview.accepted,undefined);
 assert.equal(env.generations.filter(r=>r.agentId==='a2'&&r.phase==='specify').length,1);assert.equal(env.calls,0);assert.equal(env.state.tasks.filter(r=>r.missionId===id).length,0);assert.equal(env.state.invocations.filter(r=>r.missionId===id).length,0);
 const saved=env.state.conductorRuns!.find(r=>r.run.id===id)!;
 assert.deepEqual(saved.run.agents.find(a=>a.id==='a1')!.artifacts,foundation);assert.deepEqual(saved.mission,draft);assert.equal(saved.planningRevisions?.length,1);
 assert.deepEqual(env.learning.entries.find(e=>e.key===failure.key),failure);
 const definition=env.state.cognitiveRuns!.find(r=>r.missionId===id&&r.agentId==='a2'&&r.method.family==='conductor:specify')!;
 assert.deepEqual(definition.method.addressesFailures,[],'resume reads no failure tables, so no revision is built from them');assert(definition.review.deferred);assert.deepEqual(env.learning.reads,[]);assert.equal(definition.status,'succeeded');
});

test('only proven untouched planner preparation receives the resume affordance',async()=>{
 const {env,id}=await blockedPreparation();const state=structuredClone(env.state),record=state.conductorRuns!.find(r=>r.run.id===id)!;
 assert(recoverablePlannerPreparation(state,record));
 const variants=[
  (s:typeof state)=>{s.workspace.activeMissionId='new-mission';},
  (_s:typeof state,r:typeof record)=>{r.run.status='indeterminate';},
  (_s:typeof state,r:typeof record)=>{r.run.blockers.push('unreviewed failure');},
  (_s:typeof state,r:typeof record)=>{r.workflow!.activeCommand={id:'running',until:new Date(Date.now()+60000).toISOString()};},
  (_s:typeof state,r:typeof record)=>{r.diagnostics=[];},
  (s:typeof state)=>{s.cognitiveRuns!.push({...s.cognitiveRuns![0],id:'uncertain',agentId:'a2',status:'failed'});},
  (_s:typeof state,r:typeof record)=>{r.run.agents[1].artifacts=r.run.agents[0].artifacts;},
 ];
 for(const change of variants){const copy=structuredClone(state),run=copy.conductorRuns!.find(r=>r.run.id===id)!;change(copy,run);assert.equal(recoverablePlannerPreparation(copy,run),false);}
 const run=env.state.conductorRuns!.find(r=>r.run.id===id)!;run.run.status='indeterminate';assert.equal(canReplan(env.state,run),false);
 await assert.rejects(env.store.conductorReplan(ownerCaller,id,randomUUID(),owner),/Interrupted work must be reconciled/);assert.equal(env.generations.length,0);
});

test('after an explicit resume the planner reads no learning tables, even with a new unreviewed failure on record',async()=>{
 const {env,id}=await blockedPreparation();env.learning.entries.push({...failure,key:'f'.repeat(64),result:'Unreviewed provider error'});env.clients.preflight=async()=>[];
 await env.store.conductorReplan(ownerCaller,id,randomUUID(),owner);const view=await toReview(env,id);
 assert.equal(view.execution,'plan-review');assert.equal(env.generations.filter(r=>r.agentId==='a2'&&r.phase==='specify').length,1);assert.equal(env.calls,0);
 const definition=env.state.cognitiveRuns!.find(r=>r.missionId===id&&r.agentId==='a2'&&r.method.family==='conductor:specify')!;assert(definition.review.deferred);assert.deepEqual(env.learning.reads,[]);
 assert.equal(env.learning.entries.length,2,'recorded failures are left untouched');
});

test('preparation status explains the learning stop without exposing method keys',()=>{
 assert.match(missionStatusMessage(LEARNING_REVISION_REQUIRED,true),/Resume mission preparation/);
 assert.doesNotMatch(missionStatusMessage(LEARNING_REVISION_REQUIRED,true),/failure key|substantive revision/);
 assert.match(missionStatusMessage(LEARNING_REVISION_REQUIRED),/reviewed correction/);
 assert.equal(missionStatusMessage('An exact task needs owner approval.'),'An exact task needs owner approval.');
});
