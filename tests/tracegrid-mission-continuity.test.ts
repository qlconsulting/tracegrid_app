import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { planEnvironment,beginReview,toReview,acceptReview,owner,ownerCaller,browserCommand,reviewMission } from './plan-review-fixtures';
import { createMissionRunner,backgroundEligible } from '../lib/tracegrid/conductor/background-runner';
import { createInteractiveConductor } from '../lib/tracegrid/conductor/interactive';
import { LOCAL_SPECIFICATION_MODEL } from '../lib/tracegrid/conductor/local-specification';
import { VALIDATION_REPLICA_LIMIT } from '../lib/tracegrid/conductor/validation-handoff';
import { createSessionWorkspaceJournal, withWorkspaceSession } from '../lib/tracegrid/runtime/session-workspace';
import { initialWorkspace } from '../lib/tracegrid/runtime/persistence-types';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createMissionHandlers } from '../lib/tracegrid/conductor/local-handler';
import { runnerSignature,verifiedRunnerRequest,missionRunnerOrigin } from '../lib/tracegrid/conductor/runner-auth';
import { assignedCollectionTask,interleaveCollection,prioritizeUnstartedCollector } from '../lib/tracegrid/conductor/collection-pipeline';
import { EXTERNAL_SEARCH_DIRECTIVE } from '../lib/tracegrid/conductor/source-handoff';
import { missionBrief, publicPlanText } from '../lib/tracegrid/conductor/plan-brief';
import type { MissionPlan } from '../lib/tracegrid/conductor/contracts';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import { RuntimeFailure, type ToolAdapter } from '../lib/tracegrid/runtime/contracts';
const lookupOwner=async(email:string)=>email===owner.email?{id:owner.subject,email,role:'Administrator' as const}:null;
const runner=(env:ReturnType<typeof planEnvironment>)=>createMissionRunner({store:env.store,service:env.service,lookupOwner});
async function accepted(env:ReturnType<typeof planEnvironment>){const id=await beginReview(env);await toReview(env,id);await acceptReview(env,id);return id;}

test('approved missions finish with fresh server workers and no browser advancement or status requests',async()=>{
 const env=planEnvironment(),id=await accepted(env);let more=true,steps=0;
 while(more&&steps++<45){const store=createDurableStore(env.journal,env.learning);const service=createInteractiveConductor({store,clients:env.clients,adapters:env.adapters});more=await createMissionRunner({store,service,lookupOwner}).step(id,randomUUID());}
 assert(steps<45);assert.equal(env.state.conductorRuns![0].run.status,'completed');assert.equal(env.calls,1);assert.equal(env.state.conductorRuns![0].run.result!.qa.status,'passed');
 const count=env.generations.length;await runner(env).step(id,randomUUID());assert.equal(env.generations.length,count);assert.equal(env.calls,1);
});

test('a mission the background runner finishes ends with learning for all agents, and no earlier step reads or saves learning',async()=>{
 const env=planEnvironment(),id=await accepted(env);let more=true,steps=0;
 assert.deepEqual([env.learning.reads,env.learning.entries],[[],[]],'intake, planning and plan review reference no learning');
 while(more&&steps++<45){
  if(!env.state.conductorRuns!.find(item=>item.run.id===id)!.lifecycle?.ended)assert.deepEqual([env.learning.reads,env.learning.entries],[[],[]],'no step before the end reads or saves learning');
  const store=createDurableStore(env.journal,env.learning);const service=createInteractiveConductor({store,clients:env.clients,adapters:env.adapters});more=await createMissionRunner({store,service,lookupOwner}).step(id,randomUUID());
 }
 const record=env.state.conductorRuns!.find(item=>item.run.id===id)!;
 assert(record.lifecycle?.ended);assert.equal(record.run.status,'completed');
 assert.equal(record.learningReview?.status,'completed');assert.equal(record.learningReview?.afterMission,true);
 assert(env.learning.entries.length>0,'the mission\'s outcomes are saved after it ends');
 for(const agentId of env.learning.agentIds)assert(env.learning.reads.includes(`${agentId}:success`)&&env.learning.reads.includes(`${agentId}:failure`),`learning reads every agent's tables: ${agentId}`);
});

test('background work stays in the approving workspace after the owner signs in to a fresh workspace',async()=>{
 const env=planEnvironment();let current='approving-session';const store=createDurableStore(createSessionWorkspaceJournal(env.journal,async()=>current),env.learning),service=createInteractiveConductor({store,clients:env.clients,adapters:env.adapters});
 const id=await withWorkspaceSession(current,async()=>{
  const input=localMissionInput(reviewMission);input.missionRequest.searchScope={...input.missionRequest.searchScope!,mode:'selected',sources:['web']};
  const id=(await store.conductorBegin(ownerCaller,randomUUID(),randomUUID(),input,reviewMission)).record.run.id;await store.conductorConfigure(ownerCaller,id,randomUUID(),0,{action:'choose-conductor',mode:'standard'},owner);
  let view=await service.view(ownerCaller,id);for(let i=0;i<9&&view.execution==='ready';i++)view=await service.advance(ownerCaller,id,randomUUID());await store.conductorAcceptPlan(ownerCaller,id,randomUUID(),view.planReview!.revision,view.planReview!.digest,owner);return id;
 });
 current='fresh-session';env.state.sessionWorkspaces[current]={workspace:{...structuredClone(initialWorkspace),draft:{...structuredClone(initialWorkspace.draft),name:'New session draft'}},updatedAt:new Date().toISOString()};
 const worker=createMissionRunner({store,service,lookupOwner});for(let i=0;i<45;i++)if(!await worker.step(id,randomUUID()))break;
 assert.equal(env.state.conductorRuns![0].run.status,'completed');assert.equal(env.state.conductorRuns![0].workspaceSessionId,'approving-session');assert.equal(env.state.sessionWorkspaces[current].workspace.draft.name,'New session draft');assert.equal(env.state.sessionWorkspaces['approving-session'].workspace.activeMissionId,null);
});

test('the scheduler finds only accepted idle missions and rechecks the current owner before advancing',async()=>{
 const env=planEnvironment(),id=await beginReview(env);await toReview(env,id);assert.deepEqual(await runner(env).pending(),[]);
 await acceptReview(env,id);assert.deepEqual(await runner(env).pending(),[id]);
 // The `next dev` sweep lists only missions its own server has run.
 assert.deepEqual(await runner(env).pending(new Set()),[]);assert.deepEqual(await runner(env).pending(new Set([id])),[id]);const before=structuredClone(env.state);
 const revoked=createMissionRunner({store:env.store,service:env.service,lookupOwner:async()=>null});assert.equal(await revoked.step(id,randomUUID()),false);assert.deepEqual(env.state,before);
 const wrong=createMissionRunner({store:env.store,service:env.service,lookupOwner:async()=>({id:'another-owner',email:owner.email,role:'Administrator'})});assert.equal(await wrong.step(id,randomUUID()),false);assert.deepEqual(env.state,before);
 env.state.conductorRuns![0].workflow!.activeCommand={id:randomUUID(),until:new Date(Date.now()-1000).toISOString()};assert.deepEqual(await runner(env).pending(),[]);assert.equal(await runner(env).step(id,randomUUID()),false);assert.equal(env.calls,0);
});

test('missing execution configuration leaves approved work queued and it resumes when configuration is available',async()=>{
 const env=planEnvironment(),id=await accepted(env),before=structuredClone(env.state.conductorRuns![0]);let configured=false;
 const worker=createMissionRunner({store:env.store,service:env.service,lookupOwner,ready:()=>configured});
 assert.deepEqual(await worker.pending(),[]);assert.equal(await worker.step(id,randomUUID()),false);assert.deepEqual(env.state.conductorRuns![0],before);assert.equal(env.calls,0);
 configured=true;assert.deepEqual(await worker.pending(),[id]);assert.equal(await worker.step(id,randomUUID()),true);assert.equal(env.state.conductorRuns![0].workflow!.step,'define-agents');
});

test('duplicate server deliveries cannot repeat a generation and status GET remains read-only',async()=>{
 const env=planEnvironment(),id=await accepted(env),worker=runner(env);await worker.step(id,randomUUID());
 let release!:()=>void,entered!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;}),started=new Promise<void>(resolve=>{entered=resolve;});let generations=0;
 const original=env.clients.artifacts;env.clients.artifacts=async context=>{generations++;entered();await gate;return original(context);};
 const commandId=randomUUID(),first=worker.step(id,commandId);await started;
 const rows=env.rows.length;const response=await env.handlers.GET(new Request(`https://tracegrid.example.org/api/missions?runId=${id}`));assert.equal(response.status,200);assert.equal(env.rows.length,rows);
 assert.equal(await worker.step(id,commandId),false);assert.equal(await worker.step(id,randomUUID()),false);assert.equal(generations,1);release();await first;
 await worker.step(id,commandId);assert.equal(generations,1);assert.equal(env.calls,0);
});

test('cancellation fences the next worker and does not erase already saved work',async()=>{
 const env=planEnvironment(),id=await accepted(env);await runner(env).step(id,randomUUID());const prepared=structuredClone(env.state.conductorRuns![0].run.agents);
 await env.store.conductorCancel(ownerCaller,id,owner);const count=env.generations.length;await runner(env).step(id,randomUUID());assert.equal(env.generations.length,count);assert.equal(env.calls,0);assert.equal(env.state.conductorRuns![0].run.status,'cancelled');assert.deepEqual(env.state.conductorRuns![0].run.agents.map(a=>a.id),prepared.map(a=>a.id));
});

test('cancelling during dispatch preserves its outcome and prevents every later worker step',async()=>{
 const env=planEnvironment(),id=await accepted(env),worker=runner(env);let entered!:()=>void,release!:()=>void,calls=0;
 const started=new Promise<void>(resolve=>{entered=resolve;}),gate=new Promise<void>(resolve=>{release=resolve;});
 env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){await permit.beforeDispatch();calls++;entered();await gate;return {data:{url:'https://evidence.example.org/report',text:'The public research program launched in September.'}};}};
 for(let i=0;i<10&&env.state.conductorRuns![0].workflow!.step!=='collect';i++)await worker.step(id,randomUUID());
 const executing=worker.step(id,randomUUID());await started;await env.store.conductorCancel(ownerCaller,id,owner);release();await executing;
 assert.equal(env.state.conductorRuns![0].run.status,'cancelled');assert.equal(calls,1);assert(env.state.invocations.some(item=>item.missionId===id&&item.status==='succeeded'));assert.equal(await worker.step(id,randomUUID()),false);assert.equal(calls,1);
});

test('an uncertain receiver definition is never regenerated; its locally built specification lets the mission finish',async()=>{
 const env=planEnvironment(),id=await accepted(env);let attempts=0;const original=env.clients.artifacts;
 env.clients.artifacts=async context=>{if(context.agent.id==='a6'){attempts++;throw new RuntimeFailure('timeout','The current definition result is unknown.',504);}return original(context);};
 const worker=runner(env);for(let i=0;i<35;i++)if(!await worker.step(id,randomUUID()))break;
 const record=env.state.conductorRuns![0];assert.equal(record.run.status,'completed');assert.equal(env.calls,1);assert.equal(attempts,1);assert.equal(record.collection?.length,1);
 assert.equal(record.run.agents.find(agent=>agent.id==='a6')?.artifacts?.model,LOCAL_SPECIFICATION_MODEL);assert(record.workflow!.plan!.gaps.some(gap=>gap.includes('the Axiom Forge specification did not complete')));
 assert.deepEqual(await worker.pending(),[]);await worker.step(id,randomUUID());assert.equal(attempts,1);
});

test('initial collection scheduling includes every selected collector, monitor and discovery role before repeat work',()=>{
 const task=(agentId:string,toolId:string)=>({agentId,toolId,task:'Collect relevant public material.',sources:['web' as const]});
 const plan:MissionPlan={tasks:[task('a3','one'),task('a3','two'),task('a4','three'),task('a5','four'),task('a7','five')],gaps:[],blockers:[]};
 const original=structuredClone(plan.tasks);plan.tasks=interleaveCollection(plan);assert.deepEqual(plan.tasks.map(t=>t.agentId),['a3','a4','a5','a7','a3']);assert.deepEqual([...plan.tasks].sort((a,b)=>a.toolId.localeCompare(b.toolId)),original.sort((a,b)=>a.toolId.localeCompare(b.toolId)));
 plan.tasks.splice(1,0,{...task('a3','extract'),duty:'extract',sourceRef:'https://source.example/a'});prioritizeUnstartedCollector(plan,1,['a3']);assert.equal(plan.tasks[1].agentId,'a4');assert(plan.tasks.some(t=>t.toolId==='extract'));
});

test('every first-group agent is prepared and starts before downstream generation, which overlaps an active collection',async()=>{
 const events:string[]=[],env=planEnvironment();
 const original=env.clients.artifacts;env.clients.artifacts=async context=>{events.push(`prepare:${context.agent.id}`);if(context.agent.id==='a6'){assert.deepEqual(events.filter(e=>e.startsWith('collect:')).slice(0,4),['collect:a3','collect:a4','collect:a5','collect:a7']);release();}return original(context);};
 const base=env.state.tools[0];env.state.tools=[];env.state.toolAccess=[];env.proposal.tasks=[];
 for(const id of ['a3','a4','a5','a7']){env.state.agents.push({id,name:`Agent ${id}`,role:'Collection',enabled:true,missionIds:[],configuration:{}});(env.learning.agentIds as string[]).push(id);env.state.tools.push({...base,id:`tool-${id}`,remoteName:`lookup_${id}`});env.state.toolAccess.push({scope:'connection:connection-1',agentId:id,enabled:true});env.proposal.tasks.push({agentId:id,toolId:`tool-${id}`,task:'Collect relevant public research sources.',sources:[id==='a4'?'x':'web']});}
 let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 const adapter:ToolAdapter={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){await permit.beforeDispatch();const agentId=tool.id.replace('tool-','');events.push(`collect:${agentId}`);if(agentId==='a7'&&events.filter(e=>e==='collect:a7').length===1)await gate;return {data:{url:`https://evidence.example.org/${agentId}`,text:'Relevant public research source.'}};}};
 const service=createInteractiveConductor({store:env.store,clients:env.clients,adapters:{mcp:adapter,api:adapter,managed:adapter}});
 const mission={...reviewMission,focus:['Documents','Social Media','Corporate'] as typeof reviewMission.focus},input=localMissionInput(mission);input.missionRequest.searchScope={...input.missionRequest.searchScope!,mode:'selected',sources:['web','x']};
 const id=(await env.store.conductorBegin(ownerCaller,randomUUID(),randomUUID(),input,mission)).record.run.id;await env.store.conductorConfigure(ownerCaller,id,randomUUID(),0,{action:'choose-conductor',mode:'standard'},owner);
 let view=await service.view(ownerCaller,id);for(let i=0;i<9&&view.execution==='ready';i++)view=await service.advance(ownerCaller,id,randomUUID());assert.equal(view.execution,'plan-review');await env.store.conductorAcceptPlan(ownerCaller,id,randomUUID(),view.planReview!.revision,view.planReview!.digest,owner);
 for(let i=0;i<25&&!events.includes('prepare:a6');i++){view=await service.advance(ownerCaller,id,randomUUID());assert.equal(view.execution,'ready',JSON.stringify(view.run.blockers));}
 assert(events.includes('prepare:a6'));const firstCollection=events.findIndex(e=>e.startsWith('collect:'));for(const id of ['a3','a4','a5','a7'])assert(events.indexOf(`prepare:${id}`)<firstCollection);assert.equal(env.state.conductorRuns![0].workflow!.startedCollectors?.length,4);
});

test('source reviews and quality reviews run together within a step up to the replica cap, checkpointed before the separate final review',async()=>{
 const env=planEnvironment(),tool=env.state.tools[0];env.state.tools.push({...tool,id:'second-lookup',remoteName:'second_lookup'});env.proposal.tasks.push({...env.proposal.tasks[0],toolId:'second-lookup',task:'Collect another original public research report.'});
 let calls=0;env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){await permit.beforeDispatch();calls++;return {data:{url:`https://evidence.example.org/report-${calls}`,text:'The public research program launched in September.'}};}};
 const generate=env.clients.generate;env.clients.generate=async(phase,payload,context)=>{const result:any=await generate(phase,payload,context);if(phase==='validate')for(const finding of result.findings)finding.sourceUrl=(env.state.conductorRuns![0].collection!.find(item=>item.id===finding.evidenceId)!.data as {url:string}).url;return result;};
 const id=await accepted(env);let validation=0,qa=0,report=0;
 for(let step=0;step<50;step++){const store=createDurableStore(env.journal,env.learning),service=createInteractiveConductor({store,clients:env.clients,adapters:env.adapters}),worker=createMissionRunner({store,service,lookupOwner});const before=env.generations.length;const more=await worker.step(id,randomUUID());const phases=env.generations.slice(before).map(item=>item.phase);assert(phases.filter(p=>p==='validate').length<=VALIDATION_REPLICA_LIMIT);assert(phases.filter(p=>p==='qa').length<=VALIDATION_REPLICA_LIMIT);assert(!(phases.includes('validate')&&phases.includes('qa')),'validation is checkpointed before QA starts');assert(!(phases.includes('qa')&&phases.includes('report')),'the conductor report follows QA');validation+=phases.filter(p=>p==='validate').length;qa+=phases.filter(p=>p==='qa').length;report+=phases.filter(p=>p==='report').length;if(!more)break;}
 assert.equal(validation,2);assert.equal(qa,2);assert.equal(report,1);assert.equal(calls,2);assert.equal(env.state.conductorRuns![0].run.status,'completed');
});

test('concise plans preserve scope while hiding routed operations, including in the administrator mission view',async()=>{
 const env=planEnvironment(),id=await accepted(env),record=env.state.conductorRuns![0],review=record.workflow!.review!;
 const first={...review.plan.tasks[0],task:`Use Lookup on Controlled server to assess the public research program. ${EXTERNAL_SEARCH_DIRECTIVE}`};review.plan.tasks=[first,...Array.from({length:20},()=>({...first,coverage:true as const,task:`GRIDLOCK tool coverage: use Lookup on Controlled server for the same assignment. ${first.task}`}))];review.plan.gaps=['GRIDLOCK tool coverage · Agent runs 21 tools on 6 servers.','Retain uncertainty in the final findings.'];
 const brief=missionBrief(record,env.state),text=JSON.stringify(brief);assert.equal(brief.tasking.length,1);assert(!/Lookup|Controlled server|GRIDLOCK|MCP|one source per replica|21 tools/i.test(text));assert.match(text,/public research program/);assert.match(text,/uncertainty/);assert(text.length<1600);
 const compact=assignedCollectionTask(review.plan.tasks,'Assess the public research program.');assert.equal(compact.split(EXTERNAL_SEARCH_DIRECTIVE).length,2);assert(compact.length<1200);assert.equal(review.plan.tasks.length,21);
 record.run.blockers=['Lookup on Controlled server is unavailable.'];record.run.stages[0].detail=record.run.blockers[0];
 const handlers=createMissionHandlers({authenticate:async()=>owner,store:env.store,service:env.service});const visible=await (await handlers.GET(new Request(`https://tracegrid.example.org/api/missions?runId=${id}`))).json();assert.equal(visible.administrator,true);assert(!/Lookup|Controlled server/.test(JSON.stringify([visible.run.blockers,visible.run.stages])));assert.match(record.run.blockers[0],/Lookup/);
});

test('conceptual plan wording preserves ordinary verbs and words containing operation names',()=>{
 const env=planEnvironment(),state={connections:[],tools:['read','search','translation','extract','port'].map(remoteName=>({...env.state.tools[0],remoteName,title:remoteName}))};
 const text='Research already includes translation. Extract the relevant report.';assert.equal(publicPlanText(text,state),text);assert.equal(publicPlanText('Use port for this source.',state),'Use available source for this source.');
});

test('only explicit execution transitions request a wake; GET and questions cannot drive or alter the mission',async()=>{
 const env=planEnvironment(),id=await beginReview(env);await toReview(env,id);let wakes=0,answers=0;
 const handlers=createMissionHandlers({authenticate:async()=>owner,store:env.store,service:env.service,wake:()=>{wakes++;},answerQuestion:async()=>{answers++;return 'Collection is queued for the approved scope.';}});
 const review=(await env.service.view(ownerCaller,id)).planReview!;await handlers.POST(browserCommand({action:'accept-plan',runId:id,commandId:randomUUID(),revision:review.revision,digest:review.digest,accepted:true}));assert.equal(wakes,1);
 const before=structuredClone(env.state.conductorRuns![0].workflow),command={action:'ask-mission',runId:id,commandId:randomUUID(),message:'What will the agents collect?'};
 const first=await handlers.POST(browserCommand(command));assert.equal(first.status,200);assert.equal((await first.json()).questions[0].answer,'Collection is queued for the approved scope.');await handlers.POST(browserCommand(command));await handlers.GET(new Request(`https://tracegrid.example.org/api/missions?runId=${id}`));assert.equal(wakes,1);assert.equal(answers,1);assert.deepEqual(env.state.conductorRuns![0].workflow,before);assert.equal(env.calls,0);
 await assert.rejects(()=>env.store.conductorQuestion({...ownerCaller,subject:'foreign'},id,randomUUID(),'Read this mission.',{...owner,subject:'foreign'}));
});

test('an uncertain Commander answer retains its request and is not generated again with a new delivery ID',async()=>{
 const env=planEnvironment(),id=await accepted(env);let answers=0;
 const handlers=createMissionHandlers({authenticate:async()=>owner,store:env.store,service:env.service,answerQuestion:async()=>{answers++;throw Error('Response lost');}});
 for(let i=0;i<2;i++)assert.equal((await handlers.POST(browserCommand({action:'ask-mission',runId:id,commandId:randomUUID(),message:'What has finished?'}))).status,200);
 assert.equal(answers,1);assert.equal(env.state.conductorRuns![0].questions!.length,1);assert.equal(env.state.conductorRuns![0].questions![0].status,'indeterminate');assert(backgroundEligible(env.state.conductorRuns![0]));
});

test('worker signatures reject altered bodies, wrong keys and expired requests; origins do not come from browser headers',()=>{
 const secret='controlled-worker-key',timestamp=String(Date.now()),body=JSON.stringify({action:'sweep'}),headers=new Headers({'x-tracegrid-time':timestamp,'x-tracegrid-signature':runnerSignature(body,timestamp,secret)});
 assert(verifiedRunnerRequest(body,headers,secret));assert(!verifiedRunnerRequest(body+' ',headers,secret));assert(!verifiedRunnerRequest(body,headers,'wrong'));assert(!verifiedRunnerRequest(body,headers,secret,Number(timestamp)+60001));assert(!verifiedRunnerRequest(body,headers,undefined));
 assert.equal(missionRunnerOrigin({NETLIFY:'true',URL:'https://tracegrid.ai'}),'https://tracegrid.ai');assert.equal(missionRunnerOrigin({DEPLOY_PRIME_URL:'https://abc--trace-grid.netlify.app'}),'https://abc--trace-grid.netlify.app');for(const URL of ['https://attacker.example','https://tracegrid.ai.attacker.example','http://tracegrid.ai','https://user:password@tracegrid.ai'])assert.throws(()=>missionRunnerOrigin({URL}));assert.throws(()=>missionRunnerOrigin({NETLIFY:'true'}));
});
