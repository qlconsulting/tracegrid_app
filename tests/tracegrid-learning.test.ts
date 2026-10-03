import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createDurableStore} from '../lib/tracegrid/runtime/durable-store';
import {createAgentRuntime} from '../lib/tracegrid/runtime/engine';
import {learningEntry,methodKey,readAllLearningPages,readLearningScope,reviewMethod,toolMethod} from '../lib/tracegrid/runtime/learning';
import {RuntimeFailure,type ToolAdapter} from '../lib/tracegrid/runtime/contracts';
import type {Commit,Journal} from '../lib/tracegrid/runtime/persistence-types';
import {administrator,taskContext} from './runtime-fixtures';
import {controlledLearning} from './learning-fixtures';
import {seedCommit} from './storage-fixtures';
function database(){
 const seed=seedCommit();seed.state.agents.push({id:'a1',name:'Mission Conductor',role:'Orchestration',enabled:true,missionIds:['mission-1'],configuration:{}});
 const rows:Commit[]=[seed];const journal:Journal={async head(){return structuredClone(rows.at(-1)!);},async append(commit){if(rows.some(row=>row.version===commit.version))throw Error('Unique revision');rows.push(structuredClone(commit));},async completions(id){return rows.flatMap(row=>row.completion&&(!id||row.completion.invocation.id===id)?[structuredClone(row.completion)]:[]);}};
 const learning=controlledLearning(),store=createDurableStore(journal,learning);let calls=0,failed=false;
 const adapter:ToolAdapter={async check(_c,tools){return {tools};},async execute(_c,_t,_a,permit){await permit.beforeDispatch();calls++;assert.equal(permit.learning?.agentId,'agent-1');if(failed)throw new RuntimeFailure('provider_error','Controlled source condition');return {data:{source:'controlled result'}};}};
 const runtime=createAgentRuntime({store,identity:{authenticate:async()=>administrator},adapters:{mcp:adapter,api:adapter,managed:adapter}});
 const nextTask=()=>store.createHarmlessTestTask({missionId:'mission-1',agentId:'agent-1',connectionId:'connection-1',toolId:taskContext().tool.id,arguments:{query:'new subject'}},administrator);
 return {journal,rows,learning,store,runtime,nextTask,get calls(){return calls;},failProvider(){failed=true;},restoreProvider(){failed=false;}};
}
const entry=(agentId:string,status='succeeded')=>learningEntry({agentId,method:toolMethod(taskContext()),runId:'run-1',taskId:'task-1',missionId:'mission-1',status,result:'Controlled outcome'});
test('growing repositories paginate beyond 100 records; partial reads fail closed',async()=>{
 const rows=Array.from({length:257},(_,index)=>({cursor:index+1,entry:{...entry('agent-1'),runId:`run-${index}`}})),cursors:number[]=[];
 const all=await readAllLearningPages(async cursor=>{cursors.push(cursor);return rows.filter(row=>row.cursor>cursor).slice(0,100);});assert.equal(all.length,257);assert.deepEqual(cursors,[0,100,200]);
 await assert.rejects(()=>readAllLearningPages(async cursor=>{if(cursor)throw Error('Page unavailable');return rows.slice(0,100);}));await assert.rejects(()=>readAllLearningPages(async()=>rows.slice(0,100)),{code:'learning_unavailable'});
});
test('specialists read only their own pair; conductor reads every pair',async()=>{
 const repo=controlledLearning(['a1','a2','a3']);await repo.append(entry('a2'));await repo.append(entry('a3','failed'));const own=await readLearningScope(repo,'a2');assert.deepEqual(repo.reads,['a2:success','a2:failure']);assert.equal(own.success.length,1);assert.equal(own.failure.length,0);
 repo.reads.length=0;const all=await readLearningScope(repo,'a1');assert.equal(all.success.length,1);assert.equal(all.failure.length,1);assert.equal(repo.reads.length,6);await assert.rejects(()=>readLearningScope(repo,'foreign'),{code:'learning_unavailable'});
});
test('method identity ignores subjects, run IDs, whitespace and incidental values',()=>{
 const first=taskContext(),second=taskContext();second.task.id='new-task';second.mission.id='new-mission';second.task.arguments={query:'different subject'};const a=toolMethod(first),b=toolMethod(second);b.approach=` ${b.approach.toUpperCase()} `;assert.equal(methodKey(a),methodKey(b));b.steps.push('Verify an additional prerequisite');assert.notEqual(methodKey(a),methodKey(b));
});
test('an administrator harmless probe can use an enabled agent on a paused mission without a prior assignment',async()=>{
 const db=database();const mission=db.rows[0].state.missions[0];mission.state='paused';const agent=db.rows[0].state.agents.find(item=>item.id==='agent-1')!;agent.missionIds=[];
 const id=await db.store.createHarmlessTestTask({missionId:'mission-1',agentId:'agent-1',connectionId:'connection-1',toolId:taskContext().tool.id,arguments:{query:'account'}},administrator);
 const result=await db.runtime.execute(id);assert.equal(result.status,'succeeded');assert.equal(db.calls,1);assert.deepEqual((await db.journal.head()).state.agents.find(item=>item.id==='agent-1')!.missionIds,[]);
 await assert.rejects(()=>db.store.createHarmlessTestTask({missionId:'mission-1',agentId:'agent-1',connectionId:'connection-1',toolId:taskContext().tool.id,arguments:{query:'worker'}},{...administrator,role:'worker'}),{code:'permission_denied'});
 const closed=database();closed.rows[0].state.missions[0].state='closed';closed.rows[0].state.agents.find(item=>item.id==='agent-1')!.missionIds=[];
 await assert.rejects(()=>closed.store.createHarmlessTestTask({missionId:'mission-1',agentId:'agent-1',connectionId:'connection-1',toolId:taskContext().tool.id,arguments:{query:'closed'}},administrator),{code:'permission_denied'});
});
test('a tool run reads no learning, and its outcomes and the conductor tasking outcome are saved once its mission has no open task',async()=>{
 const db=database(),first=await db.runtime.execute('task-1');assert.equal(first.status,'succeeded');assert(first.learningReview?.deferred);assert.equal(first.learningReview?.successCount,0);assert.deepEqual(db.learning.reads,[]);assert.equal(db.learning.entries.length,2);assert.equal(db.learning.entries.find(item=>item.agentId==='a1')?.sourceAgentId,'agent-1');
 const second=await db.runtime.execute(await db.nextTask());assert.equal(second.status,'succeeded');assert(second.learningReview?.deferred);assert.equal(second.learningReview?.reusedSuccessKey,null);assert.equal(db.calls,2);assert.deepEqual(db.learning.reads,[]);assert.equal((await db.journal.head()).state.pendingLearning?.length??0,0);
});
test('a recorded failure does not block a repeat during a run; every outcome is still recorded',async()=>{
 const db=database();db.failProvider();assert.equal((await db.runtime.execute('task-1')).status,'failed');assert.equal(db.learning.entries.filter(item=>item.outcome==='failure').length,2);
 const repeated=await db.runtime.execute(await db.nextTask());assert.equal(repeated.status,'failed');assert.notEqual(repeated.error?.code,'learning_conflict');assert.equal(db.calls,2);
 db.restoreProvider();assert.equal((await db.runtime.execute(await db.nextTask())).status,'succeeded');assert.equal(db.calls,3);assert.equal(db.learning.entries.filter(item=>item.outcome==='success').length,2);assert.deepEqual(db.learning.reads,[]);
});
test('reason-only changes and unaddressed failures cannot bypass review',async()=>{
 const repo=controlledLearning(),failure=entry('agent-1','failed');await repo.append(failure);const method={...failure.method,revisionReason:'Try again',addressesFailures:[failure.key]};await assert.rejects(()=>reviewMethod(repo,'agent-1',method),{code:'learning_conflict'});method.steps=[...method.steps,'New validation step'];method.addressesFailures=[];await assert.rejects(()=>reviewMethod(repo,'agent-1',method),{code:'learning_conflict'});
});
test('unreadable learning storage does not hold up dispatch; the outcome waits in the journal and the learning view stays blocked',async()=>{
 const db=database();db.learning.fail();await assert.rejects(()=>db.runtime.execute('task-1'),{code:'audit_unavailable'});assert.equal(db.calls,1);assert.equal((await db.journal.head()).state.pendingLearning?.length,2);assert.equal((await db.journal.completions())[0].invocation.status,'succeeded');await assert.rejects(()=>createDurableStore(db.journal).learningTables('agent-1',administrator),{code:'learning_unavailable'});
});
test('completion survives failed learning writes and reconciles without rerunning',async()=>{
 const db=database(),append=db.learning.append;db.learning.append=async()=>{throw Error('Learning write unavailable');};await assert.rejects(()=>db.runtime.execute('task-1'),{code:'audit_unavailable'});assert.equal(db.calls,1);assert.equal((await db.journal.head()).state.pendingLearning?.length,2);assert.equal((await db.journal.completions())[0].invocation.status,'succeeded');db.learning.append=append;const view=await createDurableStore(db.journal,db.learning).learningTables('agent-1',administrator);assert.equal(view.success.length,1);assert.equal(db.learning.entries.length,2);assert.equal((await db.journal.head()).state.pendingLearning?.length,0);assert.equal((await db.runtime.execute('task-1')).status,'succeeded');assert.equal(db.calls,1);
});
test('connection deletion revokes access but retains evidence and learning',async()=>{
 const db=database();await db.runtime.execute('task-1');await db.store.deleteConnection('connection-1',administrator);const registry=await db.store.registry(administrator);assert.equal(registry.connections.length,0);assert.equal(registry.tools.length,0);assert.equal(registry.grants.length,0);assert.equal(registry.evidence.length,1);assert.equal(db.learning.entries.length,2);
});
test('active connections cannot be deleted; workers cannot browse or edit learning',async()=>{
 const db=database();await db.store.reserveInvocation((await db.store.loadTask('task-1',administrator))!,administrator);await assert.rejects(()=>db.store.deleteConnection('connection-1',administrator),{code:'task_busy'});const worker={...administrator,role:'worker' as const,taskId:'task-1',missionId:'mission-1'};await assert.rejects(()=>db.store.learningTables('a1',worker),{code:'permission_denied'});await assert.rejects(()=>db.store.deleteConnection('connection-1',worker),{code:'permission_denied'});
});
test('cognitive generation runs on the deferred receipt and its successes and failures are saved once the mission has no open task',async()=>{
 const db=database(),method={...toolMethod(taskContext()),family:'teable-ai:plan'};assert.deepEqual(await db.store.runCognitive('a1','mission-1',method,administrator,async(review,configuration)=>{assert.equal(review.agentId,'a1');assert(review.deferred);assert.equal(configuration.learningMethod,undefined);return {accepted:true};}),{accepted:true});const revised={...method,steps:[...method.steps,'Another procedure']};await assert.rejects(()=>db.store.runCognitive('a1','mission-1',revised,administrator,async()=>{throw Error('Invalid output');}));
 let calls=0;await db.store.runCognitive('a1','mission-1',revised,administrator,async()=>{calls++;});assert.equal(calls,1,'a recorded failure does not block the repeat');assert.deepEqual(db.learning.reads,[]);
 assert.equal(db.learning.entries.length,0,'task-1 is still open, so the mission has not ended');assert.equal((await db.journal.head()).state.pendingLearning?.length,3);
 assert.equal((await db.runtime.execute('task-1')).status,'succeeded');assert.equal((await db.journal.head()).state.pendingLearning?.length??0,0);assert.equal(db.learning.entries.filter(item=>item.agentId==='a1'&&item.outcome==='failure').length,1);
});
