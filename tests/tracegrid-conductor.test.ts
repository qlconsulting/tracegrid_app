import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { withConductorScope, withAgentLearningScope, allowMachineLearningRead, machineCaller } from '../lib/tracegrid/conductor/scope';
import { teableJournal } from '../lib/tracegrid/runtime/teable-journal';
import { readLearningPage } from '../lib/tracegrid/runtime/learning-io';
import { administrator } from './runtime-fixtures';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { RuntimeFailure, type ToolAdapter } from '../lib/tracegrid/runtime/contracts';
import { digest, toolIdentity } from '../lib/tracegrid/runtime/validation';
import { PROTOCOL, STEP_WINDOW_RENEWALS, inputSchema, runSchema, terminal, type ConductorInput } from '../lib/tracegrid/conductor/contracts';
import { createConductorService, planningCatalog, type ConductorClients, type CognitiveContext, type Phase } from '../lib/tracegrid/conductor/service';
import { collectedBy, runConfiguration, INTERRUPTED_EXECUTION } from '../lib/tracegrid/conductor/store';
import { SOURCE_REPLICA_LIMIT } from '../lib/tracegrid/conductor/source-handoff';
import { LEGACY_STEP_NOT_STARTED, PLANNING_STEP_NOT_STARTED, recoverablePlanningDraft, savedPlannerSpecification } from '../lib/tracegrid/conductor/planning-recovery';
import { readFileSync, writeFileSync } from 'node:fs';
import { applyConductorFoundation, foundationMetadata, foundationPackage, verifyFoundationPackage } from '../lib/tracegrid/governance/foundation';
import { createFoundationHandler } from '../lib/tracegrid/governance/handler';
import { axiomAuthentication, createAxiomTransport } from '../lib/tracegrid/conductor/axiom-auth';
import { createInteractiveConductor, assertMissionCoverage, INTERRUPTED_STEPS_IN_A_ROW, stepStore, type BaseReaders } from '../lib/tracegrid/conductor/interactive';
import { createMissionHandlers } from '../lib/tracegrid/conductor/local-handler';
import { traceGridCaller } from '../lib/tracegrid/conductor/auth';
import { localMissionInput, missionDateBoundary } from '../lib/tracegrid/conductor/local-input';
import { hasReviewedMissionResult } from '../lib/tracegrid/conductor/outcome';
import type { Mission } from '../lib/tracegrid/intelligence-types';
import { seedCommit } from './storage-fixtures';
import { journalDatabase, NCB_TEST_SECRET, seedJournal } from './nocodebackend-fixtures';
import { configuredAxiomEndpoint,AXIOMFORGE_PUBLISHED_ORIGIN } from '../lib/tracegrid/conductor/axiom-endpoint';
import { recoverableDefinitions } from '../lib/tracegrid/conductor/definition-recovery';
import { finalizeMission } from '../lib/tracegrid/runtime/lifecycle';
import { LEARNING_REVISION_REQUIRED, machinePublication, type LearningEntry } from '../lib/tracegrid/runtime/learning';
import { controlledLearning } from './learning-fixtures';
import type { McpSession, McpSessions } from '../lib/tracegrid/runtime/mcp-sessions';
import { builtInSkillIds } from '../lib/tracegrid/skills';
import { SEARCH_AGAIN_DIRECTIVE } from '../lib/tracegrid/conductor/search-policy';
import { runningBaseCall } from '../lib/tracegrid/conductor/base-calls';
import { collectionKey } from '../lib/tracegrid/conductor/collection-concurrency';
const caller=traceGridCaller(administrator);
const input:ConductorInput={missionRequest:{text:'Assess public research findings to inform the team decision.',objective:'Assess public research findings',axiomEnabled:false,searchScope:{mode:'selected',sources:['web'],start:'',end:'',timeZone:'America/Los_Angeles',output:{mode:'original',language:'en'}}},contentSource:{name:'Supplied briefing',text:'Input material is context, not completed independent collection.',kind:'text',inputPurpose:'source-material'},features:{evidence:true,risk:false,export:true}};
const source={url:'https://evidence.example.org/report',publishedAt:'2026-09-20T00:00:00Z',text:'The public research program launched in September.'};
function database() {
  const rows:Commit[]=[seedCommit()];const state=rows[0].state;state.tools[0].approvedForHarmlessTest=false;state.toolAccess=[{scope:'connection:connection-1',agentId:'agent-1',enabled:true}];
  for(const id of ['a1','a2','a6','a11'])state.agents.push({id,name:`Controlled ${id}`,role:id==='a11'?'QA':'Reasoning',enabled:true,missionIds:[],configuration:{skills:{skills:[],details:{},builtinSkillIds:id==='a1'?['refract']:[]}}});
  const learning=controlledLearning(state.agents.map(agent=>agent.id));
  const journal:Journal={async head(){return structuredClone(rows.at(-1)!);},async append(commit){if(commit.version!==rows.at(-1)!.version+1)throw Error('CAS collision');rows.push(structuredClone(commit));},async completions(id){return structuredClone(rows.flatMap(row=>row.completion&&(!id||row.completion.invocation.id===id)?[row.completion]:[]));}};
  const store=createDurableStore(journal,learning);return {store,journal,rows,learning,get state(){return rows.at(-1)!.state;}};
}
function assertRequiredRefract(context:CognitiveContext) {
  const skills=context.configuration.resolvedSkills as {id:string;instructions:string}[];
  assert.equal(skills.filter(skill=>skill.id==='refract').length,1,'Every agent stage must receive Refract exactly once');
  assert.match(skills.find(skill=>skill.id==='refract')!.instructions,/eight valid candidates/);
}
function environment(options:{phase?:(phase:Phase,payload:any,context:CognitiveContext)=>unknown;dispatch?:()=>Promise<void>;output?:unknown;blockers?:string[]}={}) {
  const db=database();let calls=0;const generations:{phase:string;agentId:string;context:CognitiveContext}[]=[];
  const clients:ConductorClients={blockers:()=>options.blockers??[],async artifacts(context){assertRequiredRefract(context);generations.push({phase:'specify',agentId:context.agent.id,context});assert(context.review.deferred==='mission-execution'? !context.review.reviewedAt : context.review.reviewedAt,'Learning stays deferred until after agent execution');assert.notEqual(context.agent.id,'a1','The Conductor foundation must never be regenerated');assert.equal(context.delegationCatalog,undefined);const now=new Date().toISOString();return {system:`System for ${context.agent.id}: ${context.agent.task}`,doctrine:`Doctrine only for ${context.agent.id}`,spec:`Spec for ${context.agent.id}; ${context.input.missionRequest.objective}`,model:'controlled',generatedAt:now,appliedAt:now};},async generate(phase,payload:any,context){assertRequiredRefract(context);generations.push({phase,agentId:context.agent.id,context});assert(context.configuration.runArtifacts);assert(context.review.deferred==='mission-execution'? !context.review.reviewedAt : context.review.reviewedAt,'Phases before the post-execution review carry a deferred receipt');if(context.agent.id==='a1'){assert.equal(context.agent.toolIds.length,0);assert(context.delegationCatalog?.tools.some(tool=>tool.agentIds.includes('agent-1')),'Conductor must receive eligible delegation pairs despite having no direct collection tools');assert(context.configuration.lockedFoundation);}const override=options.phase?.(phase,payload,context);if(override!==undefined)return override;
    if(phase==='plan')return {tasks:[{agentId:'agent-1',toolId:db.state.tools[0].id,task:'Collect the scoped public report for source-backed assessment.',sources:['web']}],gaps:[],blockers:[]};
    if(phase==='arguments')return {arguments:{query:input.missionRequest.objective}};
    if(phase==='validate')return {passed:true,findings:payload.evidence.map((item:any)=>({evidenceId:item.id,relevant:true,quote:source.text,sourceUrl:source.url,sourceCategory:'web',publishedAt:source.publishedAt,publishedAtQuote:source.publishedAt,governance:{claim:source.text,sourceWeight:'Moderate',weightingRationale:'The original report directly documents its own program announcement; independent operational verification is not available.',evidenceStatus:'Validated',independenceStatus:'Unknown',validationStatus:'Validated',confidenceContribution:'Slightly Increases'}})),issues:[]};
    if(phase==='consolidate')return {summary:'A scoped finding based on collected evidence.',sections:[{feature:'evidence',title:'Evidence',content:source.text,evidenceIds:payload.evidence.map((item:any)=>item.id)}],gaps:[]};
    return {passed:true,issues:[],evidenceIds:payload.result.evidence.map((item:any)=>item.id)};
  }};
  const adapter:ToolAdapter={async check(){throw Error('Discovery must not be called');},async execute(_connection,_tool,_args,permit){await options.dispatch?.();await permit.beforeDispatch();calls++;assert(permit.learning?.reviewedAt||permit.learning?.deferred==='mission-execution');return {data:options.output??source};}};
  const adapters={mcp:adapter,api:adapter,managed:adapter};const rawService=createConductorService({store:db.store,clients,adapters});
  // These existing execution cases explicitly choose the standard path; gate behavior has its own suite.
  const service={...rawService,async submit(...args:Parameters<typeof rawService.submit>){const result=await rawService.submit(...args),interactive=createInteractiveConductor({store:db.store,clients,adapters});let view=await interactive.view(args[0],result.id);if(view.execution==='conductor-configuration'&&view.specificationSetup?.mode==='choice'){await db.store.conductorConfigure(args[0],result.id,result.requestId,0,{action:'choose-conductor',mode:'standard'},administrator);view=await interactive.view(args[0],result.id);for(let i=0;i<8&&view.execution==='ready';i++)view=await interactive.advance(args[0],result.id,randomUUID());}return view.run;}};
  return {...db,db,clients,adapters,service,generations,get calls(){return calls;}};
}

test('mission input rejects receipts and unknown features and preserves objective, source, time, language and features',()=>{
  assert.deepEqual(inputSchema.parse(input),input);
  assert(!inputSchema.safeParse({...input,missionRequest:{...input.missionRequest,receipt:'not-forwarded'}}).success);
  assert(!inputSchema.safeParse({...input,features:{unknown:true}}).success);
  assert(!inputSchema.safeParse({...input,administrator:true}).success);
});

test('capabilities is read-only and exposes eligible assignments without requiring fixed grants',async()=>{
  const env=environment();env.db.state.connections[0].credential={kind:'secret',alias:'DO_NOT_LEAK'};env.db.state.grants[0].schemaDigest='stale';const before=digest(env.db.rows);
  const result=await env.service.capabilities(caller);assert.equal(result.protocol,PROTOCOL);assert.equal(result.ready,true);assert(result.tools[0].agentIds.includes('agent-1'));assert(!JSON.stringify(result).includes('DO_NOT_LEAK'));assert(!JSON.stringify(result).includes('inputSchema'));assert.equal(digest(env.db.rows),before);assert.equal(env.calls,0);assert.equal(env.generations.length,0);assert.equal(env.db.learning.reads.length,0);
});

test('aggregate catalogs over 500 tools retain late eligible tools without dispatch or mutation',async()=>{
 const env=environment();const tool=env.db.state.tools[0];env.db.state.tools=[...Array.from({length:1000},(_,i)=>({...tool,id:`unavailable-${i}`,available:false})),tool];const before=digest(env.db.rows);
 const result=await env.service.capabilities(caller);assert.equal(result.ready,true);assert.equal(result.tools.length,1001);assert.equal(result.tools.at(-1)?.id,tool.id);assert.equal(result.tools.filter(t=>t.available).length,1);assert.deepEqual(result.blockers,[]);assert(planningCatalog(env.db.state).tools.some(t=>t.id===tool.id));
 const handlers=createMissionHandlers({authenticate:async()=>administrator,store:env.store,service:createInteractiveConductor({store:env.store,clients:env.clients,adapters:env.adapters})});
 const response=await handlers.GET(new Request('https://tracegrid.example.org/api/missions'));assert.equal(response.status,200);const body=await response.json();assert.equal(body.capabilities.tools.length,1001);assert.equal(body.capabilities.ready,true);
 assert.equal(digest(env.db.rows),before);assert.equal(env.calls,0);assert.equal(env.generations.length,0);
 env.db.state.connections[0].enabled=false;const blocked=await env.service.capabilities(caller);assert.equal(blocked.ready,false);assert.equal(blocked.tools.length,1001);assert(blocked.blockers.some(b=>/No connected, available tool/.test(b)));
});

test('only a signed-in TraceGrid account caller can create or read missions',async()=>{
  const env=environment();
  for(const foreign of [{...caller,appId:'app-elsewhere'},{...caller,baseId:'base-elsewhere'},{...caller,subject:'app:elsewhere'}]){
    await assert.rejects(()=>env.service.submit(foreign,randomUUID(),'digest',input),{status:403});
    await assert.rejects(()=>env.service.capabilities(foreign),{status:403});
  }
  assert.equal(env.db.rows.length,1);assert.equal(env.calls,0);
});

test('owner-accepted mission execution uses isolated definitions, current adapters, real provenance and reviewed QA',async()=>{
  const env=environment();const defaults=structuredClone(env.db.state.agents.map(agent=>agent.configuration));const grants=structuredClone(env.db.state.grants);
  const run=await runAcceptedMission(env,randomUUID(),'accepted-intelligence',input);assert.equal(run.status,'completed');assert(run.result.qa.reviewedAt);assert.equal(run.result.qa.status,'passed');assert.equal(env.calls,1);
  assert.deepEqual(run.agents.map((agent:any)=>agent.id).sort(),['a1','a11','a2','a6','agent-1']);assert(run.agents.every((agent:any)=>agent.artifacts.system.includes(agent.id)&&agent.artifacts.appliedAt));
  assert(run.result.evidence[0].invocationId);assert(run.result.evidence[0].taskId);assert.equal(run.result.evidence[0].agentId,'agent-1');assert.equal(run.result.evidence[0].sourceUrl,source.url);
  assert.deepEqual(env.db.state.agents.map(agent=>agent.configuration),defaults);assert.deepEqual(env.db.state.grants,grants);assert.equal(env.db.state.conductorRuns![0].input.missionRequest.searchScope?.timeZone,input.missionRequest.searchScope?.timeZone);
  for(const generation of env.generations){assert.equal(generation.context.review.agentId,generation.agentId);if(generation.phase!=='specify'){const artifacts=generation.context.configuration.runArtifacts as {system:string};assert(generation.agentId==='a1'?artifacts.system===foundationPackage().documents[0].text:artifacts.system.includes(generation.agentId));}}
  for(const id of ['a1','a6','a11','agent-1']){assert(env.db.learning.reads.includes(`${id}:success`));assert(env.db.learning.reads.includes(`${id}:failure`));}
  assert(env.db.state.conductorRuns![0].diagnostics?.some(item=>item.agentId==='a11'&&item.phase==='conductor:qa'&&item.status==='succeeded'));
});

test('durable caller/request idempotency survives a new service instance and concurrent submissions',async()=>{
  const env=environment();const requestId=randomUUID();const bodyDigest=digest({requestId,input});
  const [first,second]=await Promise.all([env.service.submit(caller,requestId,bodyDigest,input),env.service.submit(caller,requestId,bodyDigest,input)]);assert.equal(second.id,first.id);assert.ok([first.status,second.status].includes('planning'));assert.equal(env.calls,0);assert.equal(env.db.state.conductorRuns?.length,1);
  const fresh=createConductorService({store:createDurableStore(env.db.journal,env.db.learning),clients:env.clients,adapters:env.adapters});assert.equal((await fresh.submit(caller,requestId,bodyDigest,input)).id,first.id);assert.equal(env.calls,0);
  const changed={...input,features:{evidence:true,risk:true}};await assert.rejects(()=>fresh.submit(caller,requestId,digest({requestId,input:changed}),changed),{status:409});
});

test('status is caller-owned, read-only and never resumes expired or incomplete work',async()=>{
  const env=environment();const requestId=randomUUID();const saved=await env.db.store.conductorBegin(caller,requestId,'digest',input);const run=env.db.state.conductorRuns![0];run.deadline=new Date(Date.now()-5000).toISOString();run.workflow!.activeCommand={id:randomUUID(),until:run.deadline};const before=digest(env.db.rows);
  const status=await env.service.status(caller,saved.record.run.id);assert.equal(status.status,'accepted','the 15 seconds after a deadline still show the live step');assert.equal(digest(env.db.rows),before);assert.equal(env.generations.length,0);assert.equal(env.calls,0);
  const repeated=await env.service.submit(caller,requestId,'digest',input);assert.equal(repeated.status,'accepted');assert.equal(digest(env.db.rows),before);
  run.deadline=new Date(Date.now()-20000).toISOString();const afterGrace=digest(env.db.rows);const later=await env.service.status(caller,saved.record.run.id);assert.notEqual(later.status,'indeterminate','a settled step waits for the next command; a status read does not close it');assert.equal(digest(env.db.rows),afterGrace);
  await assert.rejects(()=>env.service.status({...caller,subject:'someone-else'},saved.record.run.id),{status:403});await assert.rejects(()=>env.service.status(caller,'missing'),{status:404});
});

test('a conductor caller identity never becomes an administrator or gains configuration authority',async()=>{
  const env=environment();const actor={subject:caller.subject,email:'quintin@leveragelab.ai',role:'worker' as const};
  await assert.rejects(()=>env.db.store.registry(actor),{status:403});await assert.rejects(()=>env.db.store.setGrant({...env.db.state.grants[0],enabled:true},actor),{status:403});
  await assert.rejects(()=>env.db.store.saveAgentConfiguration('a1','skills',{},actor),{status:403});
  const method={family:'forged',approach:'Forged call',steps:['Try'],validation:['Try'],contract:{},parameterShape:{},revisionReason:'',addressesFailures:[]};
  await assert.rejects(()=>env.db.store.runCognitive('a1','mission-1',method,actor,async()=>true),{status:403});
});

test('missing tools and translation bindings produce explicit blocked stages without generated fallback',async()=>{
  for(const mode of ['tools','translation']){const env=environment();if(mode==='tools')env.db.state.tools=[];
    const mission=mode==='translation'?{...input,missionRequest:{...input.missionRequest,searchScope:{...input.missionRequest.searchScope!,output:{mode:'translated' as const,language:'es' as const}}}}:input;
    const run=await env.service.submit(caller,randomUUID(),digest(mission),mission);assert.equal(run.status,'blocked');assert(run.stages.some(stage=>stage.status==='blocked'));assert.equal(run.result,undefined);assert.equal(env.calls,0);assert.equal(env.generations.length,0);assert.match(run.blockers.join(' '),mode==='tools'?/source route/:/translation/i);
  }
});

test('unknown effects require exact-task approval and never dispatch through existing adapters',async()=>{
  const env=environment();env.db.state.tools[0].effect='unknown';
  // A separate read grant allows planning; the selected unknown-effect tool still requires approval.
  const readTool={...env.db.state.tools[0],id:'another-read-tool',effect:'read' as const};env.db.state.tools.push(readTool);env.db.state.grants.push({...env.db.state.grants[0],toolId:readTool.id});
  const run=await runAcceptedMission(env,randomUUID(),'approved-transport-not-approved-task',input);assert.equal(run.status,'blocked');assert.match(run.blockers.join(' '),/Approve this exact task/);assert.equal(env.calls,0);assert.equal(env.db.state.tasks.at(-1)!.writeApproval,null);
});

test('a grant revoked immediately before dispatch is never called; tool exhaustion records the gap and the mission ends without stopping on it',async()=>{
  let env:ReturnType<typeof environment>;env=environment({dispatch:async()=>{env.db.state.grants[0].enabled=false;}});
  const run=await runAcceptedMission(env,randomUUID(),'revoked-grant',input);assert.equal(run.status,'escalated');assert.equal(env.calls,0);
  const flow=env.db.state.conductorRuns!.find(record=>record.run.id===run.id)!.workflow!;assert(flow.recoveryActions?.some(item=>/grant|permissions/.test(item.reason)));assert(flow.plan!.gaps.some(gap=>gap.startsWith('Not collected:')));
});

test('unavailable learning storage never holds up a mission; the ended mission records its learning failure',async()=>{
  const env=environment();env.db.learning.fail();const run=await env.service.submit(caller,randomUUID(),'failed-learning',input);
  assert.equal(run.status,'planning','planning completes without the learning tables');assert.equal(env.calls,0);assert(env.generations.some(item=>item.phase==='plan'));assert.deepEqual(env.db.learning.reads,[]);
  const service=interactive(env),review=(await service.view(localCaller,run.id)).planReview!;
  await env.store.conductorAcceptPlan(localCaller,run.id,randomUUID(),review.revision,review.digest,administrator);
  let view=await service.view(localCaller,run.id);for(let n=0;n<60&&!view.lifecycle?.ended;n++)view=await service.advance(localCaller,run.id,randomUUID());
  assert(view.lifecycle?.ended,'the mission ran to its end');assert(env.calls>0,'agents executed without the learning tables');assert.equal(view.learning.status,'failed','post-mission learning records the storage failure');
  const count=env.generations.length;await service.advance(localCaller,run.id,randomUUID());assert.equal(env.generations.length,count,'an ended mission replays nothing');
});

test('a planner can report missing collection tools without inventing a task',async()=>{
  const env=environment({phase:phase=>phase==='plan'?{tasks:[],gaps:['The selected source is unavailable.'],blockers:['No authorized tool can cover this source requirement.']}:undefined});
  const run=await env.service.submit(caller,randomUUID(),'no-valid-plan',input);assert.equal(run.status,'planning');assert.equal(env.calls,0);assert.equal(env.db.state.conductorRuns![0].taskIds.length,0);assert.match(env.db.state.conductorRuns![0].workflow!.review!.plan.blockers.join(' '),/No authorized tool/);
});

test('an invented assignment is kept for agent assignment and malformed tool arguments enter the responsible agent’s Failure learning after the mission ends',async()=>{
  const planner=environment({phase:phase=>phase==='plan'?{tasks:[{agentId:'invented-agent',toolId:'invented-tool',task:'Collect the requested scoped records.',sources:['web']}],gaps:[],blockers:[]}:undefined});const blocked=await planner.service.submit(caller,randomUUID(),'bad-assignment',input);assert.equal(blocked.status,'blocked');assert.equal(planner.calls,0);
  assert(planner.db.state.conductorRuns?.find(record=>record.run.id===blocked.id)?.lifecycle?.ended,'the blocked mission ended');assert(planner.db.learning.entries.some(entry=>entry.agentId==='a1'&&entry.outcome==='failure'),'its planning failure is saved after the mission ends');assert(!planner.db.state.pendingLearning?.some(entry=>entry.missionId===blocked.id));
  const specialist=environment({phase:phase=>phase==='arguments'?{arguments:{unexpected:true}}:undefined});assert.equal((await runAcceptedMission(specialist,randomUUID(),'bad-arguments',input)).status,'completed','arguments built from the mission keep the task moving');assert.equal(specialist.calls,1);assert(specialist.db.learning.entries.some(entry=>entry.agentId==='agent-1'&&entry.outcome==='failure'));
  assert(specialist.db.state.tasks.every(task=>typeof task.arguments.query==='string'&&!('unexpected' in task.arguments)));
});

test('a timed-out generation ends its step like an interrupted one and is never restarted by submit or polling',async()=>{
  const env=environment({phase:phase=>{if(phase==='plan')throw new RuntimeFailure('timeout','Controlled ambiguous upstream generation.',504);}});const id=randomUUID();const run=await env.service.submit(caller,id,'timeout',input);assert.notEqual(run.status,'indeterminate');
  const saved=env.db.state.conductorRuns!.find(item=>item.run.id===run.id)!;assert.equal(terminal(saved.run.status),false);assert(saved.workflow?.activeCommand,'the step keeps its lease until it lapses');
  const count=env.generations.length;await env.service.status(caller,run.id);await env.service.submit(caller,id,'timeout',input);assert.equal(env.generations.length,count);assert.equal(env.calls,0);
});

test('a step that ends on a storage error continues from its last save once its lease lapses',async()=>{
  let failures=1;const env=environment({phase:phase=>{if(phase==='plan'&&failures-->0)throw new RuntimeFailure('storage_unavailable','NoCodeBackend journal storage rejected the request.',503);}});
  const requestId=randomUUID();const reservation=await env.store.conductorBegin(localCaller,requestId,'interrupted',input,{...localMission,features:input.features});const id=reservation.record.run.id;
  await env.store.conductorConfigure(localCaller,id,requestId,0,{action:'choose-conductor',mode:'standard'},administrator);
  const saved=()=>env.db.state.conductorRuns!.find(item=>item.run.id===id)!;
  let view=await driveLocal(env,id);assert.equal(view.execution,'running');assert.equal(terminal(saved().run.status),false);assert(saved().workflow?.activeCommand,'the step keeps its lease until it lapses');
  saved().deadline=new Date(Date.now()-20000).toISOString();view=await driveLocal(env,id);
  assert.equal(view.run.status,'completed');assert.equal(saved().workflow?.lapsedCommands?.length,1);
  // Only the interrupted planning generation ran again, with its own record; the earlier one stays saved as failed.
  const clean=environment();await runAcceptedMission(clean,randomUUID(),'clean',input);
  assert.equal(env.generations.filter(item=>item.phase==='plan').length,clean.generations.filter(item=>item.phase==='plan').length+1);
  assert.equal(env.db.state.cognitiveRuns!.filter(item=>item.missionId===id&&item.status==='failed').length,1);
});

test('a storage error in the final review ends the step as interrupted instead of concluding the mission',async()=>{
  let failures=1;const env=environment({phase:phase=>{if(phase==='report'&&failures-->0)throw new RuntimeFailure('storage_unavailable','NoCodeBackend journal storage rejected the request.',503);}});
  const requestId=randomUUID();const reservation=await env.store.conductorBegin(localCaller,requestId,'review-interrupted',input,{...localMission,features:input.features});const id=reservation.record.run.id;
  await env.store.conductorConfigure(localCaller,id,requestId,0,{action:'choose-conductor',mode:'standard'},administrator);
  const saved=()=>env.db.state.conductorRuns!.find(item=>item.run.id===id)!;
  let view=await driveLocal(env,id);assert.equal(saved().workflow?.step,'report');assert.equal(terminal(saved().run.status),false);assert(saved().workflow?.activeCommand);
  saved().deadline=new Date(Date.now()-20000).toISOString();view=await driveLocal(env,id);
  assert.equal(view.run.status,'completed');assert.equal(view.run.result?.qa?.status,'passed');
});

test('a receiver whose preparation hit a storage error is prepared again before the mission continues',async()=>{
  const env=environment();const id=await beginLocal(env);let armed=false,failed=0;
  // The receiver's status save fails once while collection runs, as one unanswered NoCodeBackend request would.
  const store=new Proxy(env.db.store,{get(target,property,receiver){const value=Reflect.get(target,property,receiver);if(property!=='conductorSave')return value;return async(...args:unknown[])=>{const run=args[3] as {agents:{id:string;status:string}[]};if(armed&&!failed&&run.agents.find(agent=>agent.id==='a6')?.status==='Generating AxiomForge specification'){failed++;throw new RuntimeFailure('storage_unavailable','NoCodeBackend journal storage rejected the request.',503);}return (value as (...input:unknown[])=>unknown).apply(target,args);};}});
  const service=createInteractiveConductor({store,clients:env.clients,adapters:env.adapters});
  const saved=()=>env.db.state.conductorRuns!.find(item=>item.run.id===id)!;
  let view=await service.view(localCaller,id);armed=true;
  for(let index=0;index<60&&!saved().workflow?.receiverFailures?.a6&&['ready','plan-review'].includes(view.execution);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  assert.equal(failed,1);assert.equal(saved().workflow?.receiverFailures?.a6?.code,'storage_unavailable');
  view=await driveLocal(env,id);
  assert.equal(view.run.status,'completed');assert.equal(saved().workflow?.receiverFailures?.a6,undefined);assert.equal(saved().workflow?.lapsedCommands?.length??0,0);
});

test('once a step has ended as interrupted, its other branches start nothing new but still save outcomes of work already sent',async()=>{
  const called:string[]=[];let ended=false;
  const fake=new Proxy({},{get:(_target,property)=>async(..._args:unknown[])=>{called.push(String(property));return property;}}) as unknown as Parameters<typeof stepStore>[0];
  const store=stepStore(fake,()=>ended) as unknown as Record<string,(...args:unknown[])=>Promise<unknown>>;
  const starts=['runCognitive','conductorTask','conductorSave','conductorRefill','conductorRenewStep','conductorAssign','reserveInvocation','ensureCallGrant'];
  for(const name of starts)assert.equal(await store[name](),name);
  assert.equal(await store.conductorBaseCalls(caller,'id','token',{start:{}}),'conductorBaseCalls');
  ended=true;
  for(const name of starts)await assert.rejects(async()=>store[name](),{code:'timeout'},name);
  await assert.rejects(async()=>store.conductorBaseCalls(caller,'id','token',{start:{}}),{code:'timeout'});
  for(const name of ['finishInvocation','recordRejectedAttempt','conductorSnapshot','conductorEvidence','conductorCheckpoint'])assert.equal(await store[name](),name);
  assert.equal(await store.conductorBaseCalls(caller,'id','token',{finish:{}}),'conductorBaseCalls');
});

test('a storage error while saving a prepared task ends the step as interrupted instead of exhausting the tool',async()=>{
  const env=environment();const id=await beginLocal(env);let failures=1;
  const store=new Proxy(env.db.store,{get(target,property,receiver){const value=Reflect.get(target,property,receiver);if(property!=='conductorTask')return value;return async(...args:unknown[])=>{if(failures>0){failures--;throw new RuntimeFailure('storage_unavailable','NoCodeBackend journal storage rejected the request.',503);}return (value as (...input:unknown[])=>unknown).apply(target,args);};}});
  const service=createInteractiveConductor({store,clients:env.clients,adapters:env.adapters});
  const saved=()=>env.db.state.conductorRuns!.find(item=>item.run.id===id)!;
  let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  assert.equal(failures,0);assert.equal(view.execution,'running');assert(saved().workflow?.activeCommand);
  assert.equal(JSON.stringify(saved()).includes('journal storage rejected'),false,'the storage error is not saved as a tool failure or gap');
  saved().deadline=new Date(Date.now()-20000).toISOString();view=await driveLocal(env,id);
  assert.equal(view.run.status,'completed');assert.equal(env.calls,1);
});

test('after three interrupted steps in a row, a fourth storage error or timeout stops the mission as blocked',async()=>{
  const env=environment({phase:phase=>{if(phase==='plan')throw new RuntimeFailure('timeout','Controlled ambiguous upstream generation.',504);}});
  const requestId=randomUUID();const reservation=await env.store.conductorBegin(localCaller,requestId,'stuck',input,{...localMission,features:input.features});const id=reservation.record.run.id;
  await env.store.conductorConfigure(localCaller,id,requestId,0,{action:'choose-conductor',mode:'standard'},administrator);
  const saved=()=>env.db.state.conductorRuns!.find(item=>item.run.id===id)!;
  for(let step=1;step<=INTERRUPTED_STEPS_IN_A_ROW;step++){await driveLocal(env,id);assert.equal(terminal(saved().run.status),false,`step ${step}`);assert(saved().workflow?.activeCommand,`step ${step}`);saved().deadline=new Date(Date.now()-20000).toISOString();}
  await driveLocal(env,id);assert.equal(saved().run.status,'blocked');assert.match(saved().run.blockers.join(' '),/The mission stopped: the 3 steps before this one ended before saving/);
  assert.equal(saved().workflow?.lapsedCommands?.length,INTERRUPTED_STEPS_IN_A_ROW);assert.equal(saved().workflow?.activeCommand,undefined);
});

test('input source text and successful account metadata cannot substitute for actual collected evidence',async()=>{
  const env=environment({output:{credits:100,status:'connected'}});const run=await runAcceptedMission(env,randomUUID(),'not-evidence',input);assert.equal(run.status,'escalated');assert.equal(run.result,undefined);assert.equal(env.calls,1);assert.match(run.blockers.join(' '),/nothing is asserted/);assert(env.db.learning.entries.some(entry=>entry.agentId==='a6'&&entry.outcome==='failure'));
});

test('requested publication dates and selected features are enforced, and QA failures prevent a completed mission',async()=>{
  const dateEnv=environment();const dated={...input,missionRequest:{...input.missionRequest,searchScope:{...input.missionRequest.searchScope!,start:'2026-09-22T00:00:00Z'}}};const old=await runAcceptedMission(dateEnv,randomUUID(),'old-publication',dated);assert.equal(old.status,'escalated');assert.equal(old.result,undefined);
  const featureEnv=environment({phase:(phase,payload:any)=>phase==='consolidate'?{summary:'Incorrect scope',sections:[{feature:'risk',title:'Risk',content:source.text,evidenceIds:payload.evidence.map((item:any)=>item.id)}],gaps:[]}:undefined});const featured=await runAcceptedMission(featureEnv,randomUUID(),'disabled-feature',input);
  assert(!featured.result?.sections.some(section=>section.feature==='risk'),'an unrequested feature never enters the report');assert(featured.result?.gaps.some(gap=>gap.startsWith('QA could not consolidate the package')));
  const qaEnv=environment({phase:(phase,payload:any)=>phase==='qa'?{passed:false,issues:['The result needs substantive revision.'],evidenceIds:payload.result.evidence.map((item:any)=>item.id)}:undefined});const run=await runAcceptedMission(qaEnv,randomUUID(),'qa-failure',input);assert.equal(run.status,'conditional');assert(run.result?.gaps.some(gap=>gap.includes('The result needs substantive revision.')));assert.equal(run.result?.qa.status,'failed');assert(qaEnv.db.learning.entries.some(entry=>entry.agentId==='a11'&&entry.outcome==='failure'));assert(!runSchema.safeParse({...run,status:'completed'}).success);
});

test('per-run definitions affect task fingerprints without overwriting saved skills and defaults',async()=>{
  const env=environment();const run=await runAcceptedMission(env,randomUUID(),'configuration-scope',input);const config=runConfiguration(env.db.state,'agent-1',run.id);assert(config.runArtifacts);assert.equal(env.db.state.agents[0].configuration.runArtifacts,undefined);assert.deepEqual((runConfiguration(env.db.state,'a1',run.id).resolvedSkills as {id:string}[]).map(skill=>skill.id),[...builtInSkillIds]);
});

test('native storage accepts a verified conductor scope without a browser session and isolates learning reads',async()=>{
  // The journal is a controlled NoCodeBackend table and learning a controlled Teable base, whatever this machine's environment holds.
  const keys=['TEABLE_API_URL','TEABLE_APP_TOKEN','NOCODEBACKEND_API_KEY','NCB_SECRET_KEY','NCB_INSTANCE','NCB_DATA_API_URL'];
  const originalFetch=globalThis.fetch;const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));let reads=0;const env=environment();const journalRows=journalDatabase();
  for(const key of keys)delete process.env[key];
  Object.assign(process.env,{TEABLE_API_URL:'https://teable.example.invalid',TEABLE_APP_TOKEN:'controlled-native-token',NOCODEBACKEND_API_KEY:NCB_TEST_SECRET});
  await seedJournal(journalRows,env.db.rows[0]);
  globalThis.fetch=async(url,init)=>{if(new URL(String(url)).hostname==='data.tracegrid.ai')return journalRows.fetch(url,init);assert.equal(init?.method,'POST');const body=JSON.parse(String(init?.body));assert.equal(typeof body.sql,'string','Read-only capabilities and learning cannot write records');reads++;return Response.json({rows:[]});};
  try{
    const nativeStore=createDurableStore(teableJournal);const service=createConductorService({store:nativeStore,clients:env.clients,adapters:env.adapters});const seeded=journalRows.requests.length;
    assert.equal((await withConductorScope(caller,()=>service.capabilities(caller))).ready,true);assert.equal(reads,0,'The journal is read from NoCodeBackend, not Teable');assert(journalRows.requests.length>seeded);assert.equal(machineCaller(),undefined);
    await withConductorScope(caller,async()=>{
      assert.throws(()=>allowMachineLearningRead('a3'),{status:403});
      await withAgentLearningScope('a3',async()=>{assert.deepEqual(await readLearningPage('a3','success'),[]);await assert.rejects(()=>readLearningPage('a6','failure'),{status:403});});
      await withAgentLearningScope('a1',async()=>assert.deepEqual(await readLearningPage('a6','failure'),[]));
    });
    await Promise.all(['a3','a6'].map(id=>withConductorScope(caller,()=>withAgentLearningScope(id,async()=>{await new Promise(resolve=>setImmediate(resolve));assert(allowMachineLearningRead(id));assert.throws(()=>allowMachineLearningRead(id==='a3'?'a6':'a3'),{status:403});}))));
    assert.equal(machineCaller(),undefined);assert.equal(reads,2);
  }finally{globalThis.fetch=originalFetch;for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test('TraceGrid administrators can inspect machine mission diagnostics without changing caller ownership',async()=>{
  const env=environment();env.db.state.tools=[];const run=await env.service.submit(caller,randomUUID(),'blocked-record',input);const registry=await env.db.store.registry(administrator);assert.equal(registry.conductorRuns?.[0].id,run.id);assert(registry.missions.some(item=>item.id===run.id));assert.deepEqual(env.db.state.missions.find(item=>item.id===run.id)?.authorizedSubjects,[caller.subject]);
});

const localCaller=traceGridCaller(administrator);
const localMission:Mission={name:'Controlled standalone mission',description:input.missionRequest.text,priority:'High',focus:['Documents'],startDate:'',endDate:'',confidence:85,features:{evidence:true},timeZone:'America/Los_Angeles',skillAssignments:[{agentId:'agent-1',skillIds:['refract']}]};
function enableCollector(env:ReturnType<typeof environment>,id:string,name:string) {
  if(env.db.state.agents.some(agent=>agent.id===id))return;
  env.db.state.agents.push({id,name,role:'Collection',enabled:true,missionIds:[],configuration:{skills:{skills:[],details:{},builtinSkillIds:[]}}});
  env.db.state.toolAccess=[...(env.db.state.toolAccess??[]),{scope:'connection:connection-1',agentId:id,enabled:true}];
  (env.db.learning.agentIds as string[]).push(id);
}
function interactive(env:ReturnType<typeof environment>) {return createInteractiveConductor({store:env.db.store,clients:env.clients,adapters:env.adapters});}
async function beginLocal(env:ReturnType<typeof environment>) {env.db.state.grants=[];const id=(await env.db.store.conductorBegin(localCaller,randomUUID(),randomUUID(),localMissionInput(localMission),localMission)).record.run.id;await env.store.conductorConfigure(localCaller,id,randomUUID(),0,{action:'choose-conductor',mode:'standard'},administrator);return id;}
async function driveLocal(env:ReturnType<typeof environment>,id:string,observe?:(view:Awaited<ReturnType<ReturnType<typeof interactive>['view']>>)=>void) {
  const service=interactive(env);let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++){
    if(view.execution==='plan-review'){
      const review=view.planReview!;if(!review.plan.tasks.length)break;
      await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);
      view=await service.view(localCaller,id);
    }else view=await service.advance(localCaller,id,randomUUID());
    observe?.(view);
  }
  return view;
}
async function runAcceptedMission(env:ReturnType<typeof environment>,requestId:string,bodyDigest:string,missionInput:ConductorInput) {
  const reservation=await env.store.conductorBegin(localCaller,requestId,bodyDigest,missionInput,{...localMission,features:missionInput.features});
  await env.store.conductorConfigure(localCaller,reservation.record.run.id,requestId,0,{action:'choose-conductor',mode:'standard'},administrator);
  return (await driveLocal(env,reservation.record.run.id)).run;
}
function localRequest(body:unknown,headers:Record<string,string>={}) {return new Request('https://tracegrid.example.org/api/missions',{method:'POST',headers:{'Content-Type':'application/json','sec-fetch-site':'same-origin',...headers},body:JSON.stringify(body)});}

test('standalone intake authenticates locally, preserves mission scope and never executes on start, status or replay',async()=>{
  const env=environment();env.db.state.grants=[];const service=interactive(env);
  const handlers=createMissionHandlers({authenticate:async()=>administrator,store:env.db.store,service});
  const body={action:'start',requestId:randomUUID(),mission:localMission};
  const created=await handlers.POST(localRequest(body));assert.equal(created.status,200);const first=await created.json();assert.equal(first.execution,'conductor-configuration');assert.equal(first.run.status,'accepted');assert.equal(env.generations.length,0);
  assert.deepEqual(env.db.state.conductorRuns![0].mission,localMission);assert.deepEqual(env.db.state.missions.at(-1)!.specification,localMission);
  assert.equal((await (await handlers.POST(localRequest(body))).json()).run.id,first.run.id);assert.equal(env.db.state.conductorRuns!.length,1);
  const before=digest(env.db.rows);const status=await handlers.GET(new Request(`https://tracegrid.example.org/api/missions?runId=${first.run.id}`));assert.equal(status.status,200);assert.equal(digest(env.db.rows),before);assert.equal(env.calls,0);assert.equal(env.generations.length,0);
  const text=await status.text();assert(!text.includes(env.db.state.conductorRuns![0].token));assert(!text.includes('encryptedToken'));
  assert.equal((await handlers.POST(localRequest({...body,mission:{...localMission,description:'A changed request under the same ID.'}}))).status,409);
  assert.equal((await handlers.POST(localRequest(body,{'sec-fetch-site':'cross-site'}))).status,403);
  const anonymous=createMissionHandlers({authenticate:async()=>null,store:env.db.store,service});assert.equal((await anonymous.POST(localRequest(body))).status,401);
  const worker=createMissionHandlers({authenticate:async()=>({...administrator,role:'worker'}),store:env.db.store,service});assert.equal((await worker.POST(localRequest(body))).status,403);
  await assert.rejects(()=>service.view(traceGridCaller({...administrator,subject:'another-user'}),first.run.id),{status:404});
});

test('standalone execution dynamically assigns tools with no fixed grants and exposes intelligence before final QA',async()=>{
  const env=environment();const id=await beginLocal(env);let sawCollection=false;let sawDraft=false;
  const snapshots=[await interactive(env).view(localCaller,id)];
  const finished=await driveLocal(env,id,view=>{
    snapshots.push(structuredClone(view));
    if(view.collection.length&&!view.run.result){sawCollection=true;assert.equal(hasReviewedMissionResult(view.run),false);}
    if(view.run.result?.qa.status==='needs-review'){sawDraft=true;assert.equal(hasReviewedMissionResult(view.run),false);}
  });
  if(process.env.TRACEGRID_BROWSER_FIXTURE_FILE)writeFileSync(process.env.TRACEGRID_BROWSER_FIXTURE_FILE,JSON.stringify(snapshots));
  assert.equal(finished.run.status,'completed');assert(hasReviewedMissionResult(finished.run));assert(sawCollection);assert(sawDraft);assert.equal(env.calls,1);assert.equal(env.db.state.grants.length,1);assert.equal(env.db.state.grants[0].enabled,true);assert.equal(env.db.state.grants[0].agentId,'agent-1');
  assert.equal(env.db.state.workspace.activeMissionId,null);assert.equal(env.db.state.workspace.draft.description,'');assert.equal(finished.lifecycle?.status,'Complete');assert(finished.lifecycle?.workspaceResetAt);assert.equal(env.db.state.missions.find(m=>m.id===id)?.state,'closed');assert(env.db.state.workspaceHistory?.some(item=>item.missionId===id));assert(env.db.state.workspaceAudits?.some(item=>item.missionId===id&&item.type==='mission-finalized'));assert(finished.handoffs.length>0);
  const reviewed=(await env.db.store.registry(administrator)).evidence.find(item=>item.missionId===id);assert.equal(reviewed?.governance?.validationStatus,'Validated');assert.equal(reviewed?.governanceHistory?.length,1);
  assert.equal(finished.assignments.length,1);assert.equal(finished.assignments[0].agentId,'agent-1');assert(finished.run.agents.every(agent=>agent.artifacts?.appliedAt));
  assert.deepEqual((runConfiguration(env.db.state,'agent-1',id).resolvedSkills as {id:string}[]).map(skill=>skill.id),['refract']);
  assert(env.generations.every(generation=>generation.context.review.agentId===generation.agentId));
  const commands=[...env.db.state.conductorRuns![0].workflow!.commands];const calls=env.calls;const generations=env.generations.length;
  for(const command of commands)await interactive(env).advance(localCaller,id,command);
  assert.equal(env.calls,calls);assert.equal(env.generations.length,generations);
  const unrelated=await env.db.store.loadTask('task-1',{subject:localCaller.subject,email:'',role:'worker',missionId:'mission-1',taskId:'task-1'});assert.equal(unrelated,null);
});

test('confirmed collection failure uses only the next planned alternative and retains its limitation through QA',async()=>{
  const env=environment({phase:phase=>phase==='plan'?{tasks:env.db.state.tools.map(tool=>({agentId:'agent-1',toolId:tool.id,task:'Collect the same scoped public report through an assigned alternative.',sources:['web']})),gaps:[],blockers:[]}:undefined});
  const first=env.db.state.tools[0];env.db.state.tools.push({...first,id:'alternate-tool',remoteName:'alternate_lookup',title:'Alternate public lookup'});const calls:string[]=[];
  const adapter:ToolAdapter={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){await permit.beforeDispatch();calls.push(tool.id);if(tool.id===first.id)throw new RuntimeFailure('provider_error','Confirmed unavailable public source.',502);return {data:source};}};
  env.adapters.mcp=adapter;const view=await driveLocal(env,await beginLocal(env));assert.equal(view.run.status,'completed');assert.deepEqual(calls,[first.id,'alternate-tool']);assert.equal(view.recoveryActions.length,1);assert(view.run.result?.gaps.some(gap=>gap.includes('Confirmed unavailable')));assert.equal(env.db.state.grants.length,2);assert(env.db.state.grants.every(grant=>grant.enabled&&grant.agentId==='agent-1'));
});

function sourceFindings(payload:{evidence:{id:string;text:string}[]}) {
  return {passed:true,findings:payload.evidence.map(item=>{const url=item.text.includes(source.url)?source.url:'https://evidence.example.org/a';const quote=item.text.includes(source.text)?source.text:url;return {evidenceId:item.id,relevant:true,quote,sourceUrl:url,sourceCategory:'web',publishedAt:null,publishedAtQuote:null,governance:{claim:quote.slice(0,2000),sourceWeight:'Moderate',weightingRationale:'The original report directly documents its own program announcement; independent operational verification is not available.',evidenceStatus:'Validated',independenceStatus:'Unknown',validationStatus:'Validated',confidenceContribution:'Slightly Increases'}};}),issues:[]};
}
test('an external collector queues a replica extract for each source it finds',async()=>{
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a3',toolId:env.db.state.tools[0].id,task:'Search the public web for source leads only.',sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a3','Browser Collector');
  let calls=0;env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){await permit.beforeDispatch();calls++;return {data:calls===1?{signals:['https://evidence.example.org/a','https://evidence.example.org/b'],note:'Public research program leads.'}:source};}};
  const view=await driveLocal(env,await beginLocal(env));
  assert.equal(view.run.status,'completed');assert.equal(calls,3);
  const tasks=env.db.state.conductorRuns![0].workflow!.plan!.tasks;
  assert.deepEqual(tasks.filter(task=>task.duty==='extract').map(task=>task.sourceRef),['https://evidence.example.org/a','https://evidence.example.org/b']);
  assert.equal(tasks.filter(task=>task.duty==='extract').every(task=>task.agentId==='a3'&&task.toolId===env.db.state.tools[0].id),true);
});

test('a search answered as an MCP result queues a replica for each source and opens the page each one cites',async()=>{
  // Validation cites the address each page names for itself, as a reviewer quoting the collected text would.
  const pageFindings=(payload:{evidence:{id:string;text:string}[]})=>{const review=sourceFindings(payload);return {...review,findings:review.findings.map((finding,index)=>{const text=payload.evidence[index].text;const own=/URL Source: (https:\/\/\S+)/.exec(text)?.[1]??/https:\/\/evidence\.example\.org\/[a-z]+/.exec(text)?.[0]??finding.sourceUrl;return {...finding,sourceUrl:own,quote:text.includes(source.text)?source.text:own};})};};
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a3',toolId:env.db.state.tools[0].id,task:'Search the public web for source leads only.',sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?pageFindings(payload):undefined});
  enableCollector(env,'a3','Browser Collector');
  // Real MCP servers answer with content blocks: the search lists its results as JSON text and each page comes back as markdown.
  const flow=()=>env.db.state.conductorRuns![0].workflow!;
  let searches=0,pages=0;env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){await permit.beforeDispatch();
    const slot=savedSlot(env,permit.dispatch!.taskId);
    if(slot?.key.includes(':search:')){searches++;return {data:{content:[{type:'text',text:JSON.stringify({results:[{title:'Public research program report',url:'https://evidence.example.org/a',snippet:source.text},{title:'Public research program filing',url:'https://evidence.example.org/b',snippet:source.text}]})}]}};}
    pages++;const page=flow().plan!.tasks.find(task=>collectionKey(task)===slot?.key)?.sourceRef??'';
    // The cited link is relative: it resolves against the address the task fetched.
    return {data:{content:[{type:'text',text:`URL Source: ${page}\n\n# Report\n\n${source.text}\n\nSee the [cited filing](/cited).`}]}};}};
  const view=await driveLocal(env,await beginLocal(env));
  assert.equal(view.run.status,'completed');assert.equal(searches,1);assert.equal(pages,3);
  const tasks=flow().plan!.tasks;
  assert.deepEqual(tasks.filter(task=>task.duty==='extract').map(task=>task.sourceRef).sort(),['https://evidence.example.org/a','https://evidence.example.org/b','https://evidence.example.org/cited']);
  assert.equal(flow().emptySearches?.a3,undefined);
});

test('a source already tasked on the mission is not sent to another replica',async()=>{
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a3',toolId:env.db.state.tools[0].id,task:'Search the public web for source leads only.',sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a3','Browser Collector');
  // Answers by task, not by call order: a freed slot can start an extract before the search runs again.
  let calls=0,searches=0;env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){await permit.beforeDispatch();calls++;
    if(savedSlot(env,permit.dispatch!.taskId)?.key.includes(':search:')){
      searches++;
      if(searches===1)return {data:{signals:['https://evidence.example.org/a','https://evidence.example.org/b'],continueSearch:true,note:'Public research program leads.'}};
      if(searches===2)return {data:{signals:['https://evidence.example.org/a','https://evidence.example.org/c'],note:'More public research program leads.'}};
    }
    return {data:source};}};
  const view=await driveLocal(env,await beginLocal(env));
  assert.equal(view.run.status,'completed');assert.equal(calls,5);
  const flow=env.db.state.conductorRuns![0].workflow!;
  const refs=flow.plan!.tasks.filter(task=>task.duty==='extract').map(task=>task.sourceRef);
  assert.deepEqual([...refs].sort(),['https://evidence.example.org/a','https://evidence.example.org/b','https://evidence.example.org/c']);
  assert.deepEqual([...(flow.claimedSources??[])].sort(),refs.sort());
});

test('an empty external search is checked three more times and does not record a failure',async()=>{
  const env=environment({phase:phase=>phase==='plan'?{tasks:[{agentId:'a3',toolId:env.db.state.tools[0].id,task:'Search the public web for source leads only.',sources:['web']}],gaps:[],blockers:[]}:undefined});
  enableCollector(env,'a3','Browser Collector');
  let calls=0;env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){await permit.beforeDispatch();calls++;return {data:{signals:[],note:`${source.url}\n${source.text}`}};}};
  const view=await driveLocal(env,await beginLocal(env));
  assert.equal(view.run.status,'completed');assert.equal(calls,4);
  assert.equal(env.db.state.conductorRuns![0].workflow!.emptySearches?.a3,3);
  assert.equal(view.run.result?.gaps.some(gap=>/failure was not recorded|No credible source/i.test(gap)),false);
});

test('a failed collector runs once more with a different tool',async()=>{
  const env=environment();
  const first=env.db.state.tools[0];env.db.state.tools.push({...first,id:'alternate-tool',remoteName:'alternate_lookup',title:'Alternate public lookup'});const calls:string[]=[];
  const adapter:ToolAdapter={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){await permit.beforeDispatch();calls.push(tool.id);if(tool.id===first.id)throw new RuntimeFailure('provider_error','Confirmed unavailable public source.',502);return {data:source};}};
  env.adapters.mcp=adapter;const view=await driveLocal(env,await beginLocal(env));assert.equal(view.run.status,'completed');assert.deepEqual(calls,[first.id,'alternate-tool']);assert.equal(view.recoveryActions.length,1);assert.equal(view.recoveryActions[0].nextAction,'This collector’s remaining planned source routes continue the same collection.','GRIDLOCK tool coverage already planned the alternate tool for this collector');assert(view.run.result?.gaps.some(gap=>gap.includes('Confirmed unavailable')));
});
test('a failed collector whose other tools are all planned retries on a tool the plan did not already run',async()=>{
  const env=environment();
  const first=env.db.state.tools[0];for(let index=1;index<=15;index++)env.db.state.tools.push({...first,id:`alternate-${String(index).padStart(2,'0')}`,remoteName:`alternate_lookup_${index}`,title:'Alternate public lookup'});const calls:string[]=[];
  const adapter:ToolAdapter={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){await permit.beforeDispatch();calls.push(tool.id);if(tool.id==='alternate-14')throw new RuntimeFailure('provider_error','Confirmed unavailable public source.',502);return {data:source};}};
  env.adapters.mcp=adapter;const view=await driveLocal(env,await beginLocal(env));
  assert.deepEqual(calls.slice(0,16),[first.id,...Array.from({length:14},(_,index)=>`alternate-${String(index+1).padStart(2,'0')}`),'alternate-15'],'the plan runs 15 tools, and the retry takes the one tool it had not planned');
  assert.equal(view.recoveryActions[0].nextAction,'Continuing this task with another accessible source route.');
});

test('unknown-effect tasks pause with exact arguments and require bound approval before collection',async()=>{
  const env=environment();env.db.state.tools[0].effect='unknown';const id=await beginLocal(env);const service=interactive(env);
  const waiting=await driveLocal(env,id);assert.equal(waiting.execution,'approval');assert(waiting.approval);assert.equal(env.calls,0);assert.deepEqual(env.db.state.grants,[]);
  const before=digest(env.db.rows);await service.advance(localCaller,id,randomUUID());await service.view(localCaller,id);assert.equal(digest(env.db.rows),before);
  await assert.rejects(()=>env.db.store.conductorApprove(localCaller,id,waiting.approval!.taskId,'f'.repeat(64),administrator),{status:409});
  await env.db.store.conductorApprove(localCaller,id,waiting.approval!.taskId,waiting.approval!.digest,administrator);assert.equal(env.calls,0);
  const approved=digest(env.db.rows);await env.db.store.conductorApprove(localCaller,id,waiting.approval!.taskId,waiting.approval!.digest,administrator);assert.equal(digest(env.db.rows),approved);
  assert.equal((await driveLocal(env,id)).run.status,'completed');assert.equal(env.calls,1);
});

test('changed task arguments invalidate prior approval in the standalone workflow',async()=>{
  const env=environment();env.db.state.tools[0].effect='unknown';const id=await beginLocal(env);const waiting=await driveLocal(env,id);
  await env.db.store.conductorApprove(localCaller,id,waiting.approval!.taskId,waiting.approval!.digest,administrator);
  env.db.state.tasks.find(task=>task.id===waiting.approval!.taskId)!.arguments={query:'Changed after approval'};
  const stopped=await driveLocal(env,id);assert.notEqual(stopped.run.status,'completed');assert.equal(env.calls,0);assert(stopped.recoveryActions.some(item=>/approv/i.test(item.reason)),'the changed task is refused, never dispatched');
});

test('concurrent execution commands cannot duplicate a generation and status observes the running agent',async()=>{
  const env=environment();const id=await beginLocal(env);const service=interactive(env);const original=env.clients.artifacts;
  for(let index=0;index<8&&(await service.view(localCaller,id)).execution==='ready';index++)await service.advance(localCaller,id,randomUUID());
  const review=(await service.view(localCaller,id)).planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);await service.advance(localCaller,id,randomUUID());
  assert.equal((await service.view(localCaller,id)).step,'define-agents');const beforeGenerations=env.generations.length;
  let release!:()=>void;let entered!:()=>void;const started=new Promise<void>(resolve=>{entered=resolve;});const gate=new Promise<void>(resolve=>{release=resolve;});
  env.clients.artifacts=async context=>{entered();await gate;return original(context);};
  const commandId=randomUUID();const pending=service.advance(localCaller,id,commandId);await started;
  const live=await service.view(localCaller,id);assert.equal(live.execution,'running');assert(live.run.agents.some(agent=>/Generating AxiomForge/.test(agent.status)));
  const duplicate=await service.advance(localCaller,id,commandId);const competing=await service.advance(localCaller,id,randomUUID());assert.equal(duplicate.execution,'running');assert.equal(competing.execution,'running');
  release();await pending;assert.equal(env.generations.length,beforeGenerations+1);assert.equal(env.calls,0);assert.equal((await service.view(localCaller,id)).execution,'ready');
});

test('expired active steps are indeterminate while idle checkpoints resume only on an explicit command',async()=>{
  const env=environment();const id=await beginLocal(env);const service=interactive(env);
  env.db.state.conductorRuns![0].deadline=new Date(Date.now()-1000).toISOString();const before=digest(env.db.rows);
  assert.equal((await service.view(localCaller,id)).execution,'ready');assert.equal(digest(env.db.rows),before);assert.equal(env.generations.length,0);
  await env.db.store.conductorClaimStep(localCaller,id,randomUUID());env.db.state.conductorRuns![0].deadline=new Date(Date.now()-5000).toISOString();
  const stale=digest(env.db.rows);assert.equal((await service.advance(localCaller,id,randomUUID())).run.status,'accepted','the 15 seconds after a deadline still belong to the claimed step');assert.equal(digest(env.db.rows),stale);assert.equal(env.generations.length,0);
});

test('failed QA and empty provider metadata never produce a completed standalone mission',async()=>{
  const qa=environment({phase:(phase,payload:any)=>phase==='qa'?{passed:false,issues:['Unsubstantiated finding'],evidenceIds:payload.result.evidence.map((item:any)=>item.id)}:undefined});
  const reviewed=await driveLocal(qa,await beginLocal(qa));assert.equal(reviewed.run.status,'conditional');assert.equal(reviewed.run.result?.qa.status,'failed');assert(!hasReviewedMissionResult(reviewed.run));
  const empty=environment({output:{credits:100}});const failed=await driveLocal(empty,await beginLocal(empty));assert.equal(failed.run.status,'escalated');assert.equal(failed.run.result,undefined);assert(!hasReviewedMissionResult(failed.run));
});

test('historical definition failures and retired endpoint checks never block a new definition during a mission',async()=>{
 for(const scenario of ['ready','unavailable','unknown-failure']){
  const env=environment();env.clients.preflight=async()=>[];
  const failure={key:'17d6e0b8acec923719f7c39a82097adf21b3397f4523b1af1b3bf63d05538ec8',agentId:'a6',sourceAgentId:'a6',outcome:'failure' as const,method:{family:'conductor:specify',approach:'Historical definition',steps:[],validation:[],contract:{phase:'specify',version:4},configurationDigest:'historical',parameterShape:{},revisionReason:'',addressesFailures:[]},runId:'historical',taskId:'historical',missionId:'historical',recordedAt:'2026-09-23T20:41:45.100Z',result:scenario==='unknown-failure'?'Unknown generation outcome':'AxiomForge’s agent API is not available. Restore its standalone app and authenticated agent route before generating specifications.',lesson:'Check the standalone API.',status:'failed'};
  env.learning.entries.push(failure);const id=await beginLocal(env),service=interactive(env);
  for(let i=0;i<5;i++)await service.advance(localCaller,id,randomUUID());
  assert.equal((await service.view(localCaller,id)).execution,'plan-review');
  let preflights=0;env.clients.preflight=async()=>{preflights++;return scenario==='unavailable'?['The standalone API is unavailable']:[];};
  const result=await driveLocal(env,id);
  assert.equal(result.run.status,'completed',`${scenario}: the recorded failure does not block the mission`);
  assert.equal(env.generations.filter(item=>item.agentId==='a6'&&item.phase==='specify').length,1);
  assert.equal(preflights,0,'no stage consults failure learning to choose a revision');
  assert.deepEqual(env.learning.entries.find(item=>item.key===failure.key),failure,'the historical record is retained');
  assert.equal(env.calls,1);
 }
});

test('planning checkpoints give context, definition, draft and review separate leases without replay',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const env=environment();enableCollector(env,'a2','Planning Agent');const id=await beginLocal(env);
  env.db.state.conductorRuns![0].input.missionRequest.objective='Assess Iran public research findings.';
  const originalArtifacts=env.clients.artifacts,originalGenerate=env.clients.generate;
  env.clients.artifacts=async context=>{t.mock.timers.tick(45000);return originalArtifacts(context);};
  env.clients.generate=async(phase,payload,context)=>{t.mock.timers.tick(40000);return originalGenerate(phase,payload,context);};
  const reads:string[]=[];
  const service=()=>createInteractiveConductor({store:env.store,clients:env.clients,adapters:env.adapters,readCommandPage:async url=>{reads.push(url);t.mock.timers.tick(10000);return {text:'Controlled planning context, not mission evidence.'};}});
  const commands:string[]=[];
  for(let index=0;index<5;index++){
    const before=env.generations.length;const command=randomUUID();commands.push(command);
    const next=await service().advance(localCaller,id,command);
    assert.equal(next.execution,index===4?'plan-review':'ready');assert(env.generations.length-before<=1,'At most one generation per durable step');
  }
  const saved=env.db.state.conductorRuns![0];
  assert.equal(saved.workflow?.step,'plan-review');assert.equal(reads.length,0);
  assert(saved.workflow?.planningContext);assert(saved.workflow?.plannerDraft?.tasks.length);
  assert.deepEqual(env.generations.map(item=>`${item.agentId}:${item.phase}`),['a2:specify','a2:plan','a1:plan']);
  assert.equal(env.calls,0);assert.equal(saved.run.agents.find(agent=>agent.id==='a2')?.status,'Draft reviewed by the Conductor');
  const before=digest(env.db.rows);
  for(const command of commands)await service().advance(localCaller,id,command);
  await service().view(localCaller,id);
  assert.equal(digest(env.db.rows),before);assert.equal(env.generations.length,3);assert.equal(reads.length,0);
});

test('a learning gate before Conductor dispatch preserves the completed planner draft on resume',async()=>{
 const env=environment();enableCollector(env,'a2','Planning Agent');const id=await beginLocal(env);const service=interactive(env);
 for(let index=0;index<4;index++)await service.advance(localCaller,id,randomUUID());
 const original=env.store.runCognitive;
 env.store.runCognitive=async(agentId,missionId,procedure,actor,execute,scope)=>{if(agentId==='a1'&&procedure.family==='conductor:plan')throw new RuntimeFailure('learning_conflict','Review related failures and save a substantive revision addressing every failure key before running.',409);return original(agentId,missionId,procedure,actor,execute,scope);};
 const stopped=await service.advance(localCaller,id,randomUUID());env.store.runCognitive=original;
 assert.equal(stopped.run.status,'blocked');assert.equal(stopped.canResumePlanning,true);assert.equal(env.calls,0);
 const state=env.db.state,record=state.conductorRuns![0];const saved=structuredClone(record.workflow!.plannerDraft);
 assert.deepEqual(recoverablePlanningDraft(state,record),saved);
 const changes:((changed:typeof state)=>void)[]=[
  s=>{s.conductorRuns![0].run.blockers=['Unknown provider outcome'];},
  s=>{s.conductorRuns![0].workflow!.plannerDraft!.tasks[0].task='Changed proposal after generation';},
  s=>{s.conductorRuns![0].diagnostics!.at(-1)!.cognitiveRunId='unmatched';},
  s=>{s.cognitiveRuns!.push({...s.cognitiveRuns!.at(-1)!,id:'a1-result',agentId:'a1',method:{...s.cognitiveRuns!.at(-1)!.method,family:'conductor:plan'}});},
  s=>{s.cognitiveRuns!.at(-1)!.status='running';},
  s=>{s.invocations.push({missionId:id,status:'indeterminate'} as typeof s.invocations[number]);},
  s=>{s.conductorRuns![0].workflow!.activeCommand={id:'live',until:new Date(Date.now()+10000).toISOString()};},
 ];
 for(const mutate of changes){const changed=structuredClone(state);mutate(changed);assert.equal(recoverablePlanningDraft(changed,changed.conductorRuns![0]),undefined);}
 const before=structuredClone(record.diagnostics),command=randomUUID();await env.store.conductorReplan(localCaller,id,command,administrator);
 const count=env.generations.length;const resumed=await service.advance(localCaller,id,randomUUID());
 assert.equal(resumed.execution,'plan-review');assert.equal(env.generations.length,count+1);assert.equal(env.generations.at(-1)!.agentId,'a1');assert.equal(env.calls,0);
 assert.deepEqual(env.db.state.conductorRuns![0].diagnostics!.slice(0,before!.length),before);
 assert.deepEqual(env.db.state.conductorRuns![0].workflow!.plannerDraft,saved);
});

test('verified pre-dispatch planning pauses recover the saved draft but unknown outcomes cannot resume',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const env=environment();enableCollector(env,'a2','Planning Agent');const id=await beginLocal(env);const service=interactive(env);
  for(let index=0;index<4;index++)await service.advance(localCaller,id,randomUUID());
  const original=env.store.runCognitive;
  // With its fresh step windows already used, the start guard is the last resort and pauses before any generation.
  env.store.runCognitive=async(agentId,missionId,procedure,actor,execute,scope)=>original(agentId,missionId,procedure,actor,async(review,configuration)=>{if(agentId==='a1'&&procedure.family==='conductor:plan'){env.db.state.conductorRuns![0].workflow!.activeCommand!.renewals=STEP_WINDOW_RENEWALS;t.mock.timers.tick(101000);}return execute(review,configuration);},scope);
  const paused=await service.advance(localCaller,id,randomUUID());env.store.runCognitive=original;
  assert.equal(paused.run.status,'blocked');assert.equal(paused.canResumePlanning,true);
  assert.equal(paused.run.blockers[0],PLANNING_STEP_NOT_STARTED);
  assert.equal(env.generations.filter(item=>item.agentId==='a1').length,0);
  const state=env.db.state,record=state.conductorRuns![0];
  const failure=state.cognitiveRuns!.findLast(item=>item.missionId===id&&item.status==='failed')!;
  // Reproduce the persisted v4 shape observed in Iran test 2, which predates checkpoints.
  failure.error=LEGACY_STEP_NOT_STARTED;(failure.method.contract as {version:number}).version=4;
  record.diagnostics!.at(-1)!.error=LEGACY_STEP_NOT_STARTED;
  record.run.status='indeterminate';record.run.blockers=[LEGACY_STEP_NOT_STARTED];
  record.deadline=new Date(Date.now()-1000).toISOString();record.workflow!.planningContext=undefined;record.workflow!.plannerDraft=undefined;
  const expected=record.diagnostics!.find(item=>item.agentId==='a2'&&item.phase==='conductor:plan')!.output;
  assert.deepEqual(recoverablePlanningDraft(state,record),expected);
  const variants:((s:typeof state)=>void)[]=[
    s=>{s.conductorRuns![0].workflow!.activeCommand={id:randomUUID(),until:new Date(Date.now()+10000).toISOString()};},
    s=>{s.conductorRuns![0].deadline=new Date(Date.now()+10000).toISOString();},
    s=>{s.conductorRuns![0].lifecycle={status:'Escalated',persistedAt:new Date().toISOString(),completedAt:new Date().toISOString(),workspaceResetAt:null,ended:true};},
    s=>{s.workspace.activeMissionId='another-run';},
    s=>{s.conductorRuns![0].taskIds.push('unexpected-task');},
    s=>{s.tasks.push({...s.tasks[0],missionId:id});},
    s=>{s.invocations.push({missionId:id,status:'indeterminate'} as typeof s.invocations[number]);},
    s=>{s.cognitiveRuns!.at(-1)!.status='running';},
    s=>{s.cognitiveRuns!.at(-1)!.error='The model request timed out after dispatch.';},
    s=>{s.cognitiveRuns!.at(-1)!.method.contract={phase:'plan',version:3};},
    s=>{s.conductorRuns![0].diagnostics!.at(-1)!.cognitiveRunId='unmatched-receipt';},
    s=>{s.conductorRuns![0].diagnostics!.find(item=>item.agentId==='a2'&&item.phase==='conductor:plan')!.output={tasks:[],gaps:[],blockers:[]};},
    s=>{s.conductorRuns![0].run.agents.find(agent=>agent.id==='a2')!.artifacts!.system='Changed after the saved generation';},
  ];
  for(const mutate of variants){const changed=structuredClone(state);mutate(changed);assert.equal(recoverablePlanningDraft(changed,changed.conductorRuns![0]),undefined);}
  const before=digest(env.db.rows);const visible=await service.view(localCaller,id);assert.equal(visible.canResumePlanning,true);assert.equal(visible.canReconcile,true);assert.equal(digest(env.db.rows),before);
  const closureEnv=environment();closureEnv.rows[0].state=structuredClone(state);
  await closureEnv.store.conductorReconcile(localCaller,id,'Close the verified undispatched planning pause without replaying its saved work.',administrator);
  assert.equal(closureEnv.db.state.conductorRuns![0].lifecycle?.ended,true);assert.equal(closureEnv.db.state.workspace.activeMissionId,null);assert.equal(closureEnv.calls,0);assert.equal(closureEnv.generations.length,0);assert.deepEqual(closureEnv.db.state.conductorRuns![0].diagnostics,record.diagnostics);
  await assert.rejects(()=>env.store.conductorReplan(localCaller,id,randomUUID(),{...administrator,role:'worker'}),{status:403});
  const artifacts=structuredClone(record.run.agents.find(agent=>agent.id==='a2')!.artifacts);
  const diagnostics=structuredClone(record.diagnostics);const command=randomUUID();
  await env.store.conductorReplan(localCaller,id,command,administrator);
  const checkpoint=digest(env.db.rows);await env.store.conductorReplan(localCaller,id,command,administrator);assert.equal(digest(env.db.rows),checkpoint);
  assert.deepEqual(env.db.state.conductorRuns![0].diagnostics,diagnostics);
  assert.deepEqual(env.db.state.conductorRuns![0].run.agents.find(agent=>agent.id==='a2')!.artifacts,artifacts);
  assert.equal(env.generations.length,2);assert.equal(env.calls,0);
  await service.advance(localCaller,id,randomUUID());
  const resumed=await service.advance(localCaller,id,randomUUID());
  assert.equal(resumed.step,'plan-review');assert.equal(resumed.execution,'plan-review');
  assert.deepEqual(env.generations.map(item=>`${item.agentId}:${item.phase}`),['a2:specify','a2:plan','a1:plan']);
  const review=env.db.state.cognitiveRuns!.at(-1)!;assert.equal(review.status,'succeeded');assert.equal(review.review.deferred,'mission-execution','planning resumes without consulting the recorded pause');assert.equal(review.method.revisionReason,'');assert.deepEqual(review.method.addressesFailures,[]);
  assert.equal(resumed.planningRevisions[0].previousBlockers[0],LEGACY_STEP_NOT_STARTED);
});

test('an empty proposal is revised through chat and returns to explicit acceptance',async()=>{
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[],gaps:[],blockers:['Controlled source prerequisite is not ready']}:phase==='plan-review'?{action:'revise',scope:'within',message:'The reviewed source is now available.',plan:{tasks:[{agentId:'agent-1',toolId:env.db.state.tools[0].id,task:'Collect the scoped original public research report.',sources:['web']}],gaps:[],blockers:[]}}:undefined});
  const id=await beginLocal(env),first=await driveLocal(env,id);assert.equal(first.run.status,'planning');assert.equal(first.execution,'plan-review');assert.equal(env.calls,0);
  const review=first.planReview!,commandId=randomUUID();const revised=await interactive(env).discuss(localCaller,id,commandId,review.revision,review.digest,'Refresh the proposal using the available reviewed source.',administrator);assert.equal(revised.execution,'plan-review');assert.equal(revised.planReview?.revision,2);
  const done=await driveLocal(env,id);assert.equal(done.run.status,'completed');assert.equal(env.calls,1);assert(done.planReview?.accepted);
});

test('planning revision cannot reopen ambiguous work or cross the administrator boundary',async()=>{
  const env=environment({phase:phase=>phase==='plan'?{tasks:[],gaps:[],blockers:['Controlled blocker']}:undefined});const id=await beginLocal(env);await driveLocal(env,id);await assert.rejects(()=>env.store.conductorReplan(localCaller,id,randomUUID(),{...administrator,role:'worker'}),{status:403});
  env.db.state.conductorRuns!.find(record=>record.run.id===id)!.run.status='indeterminate';await assert.rejects(()=>env.store.conductorReplan(localCaller,id,randomUUID(),administrator),{status:409});assert.equal(env.calls,0);
});

test('resuming a plan keeps the saved Planning Agent specification instead of specifying it again',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const env=environment({phase:phase=>phase==='plan'?{tasks:[],gaps:[],blockers:['Scope clarification required']}:undefined});enableCollector(env,'a2','Planning Agent');const id=await beginLocal(env);const service=interactive(env);
  for(let index=0;index<4;index++)await service.advance(localCaller,id,randomUUID());
  const original=env.store.runCognitive;
  env.store.runCognitive=async(agentId,missionId,procedure,actor,execute,scope)=>original(agentId,missionId,procedure,actor,async(review,configuration)=>{if(agentId==='a1'&&procedure.family==='conductor:plan'){env.db.state.conductorRuns![0].workflow!.activeCommand!.renewals=STEP_WINDOW_RENEWALS;t.mock.timers.tick(101000);}return execute(review,configuration);},scope);
  const paused=await service.advance(localCaller,id,randomUUID());env.store.runCognitive=original;assert.equal(paused.run.status,'blocked');
  const record=env.db.state.conductorRuns!.find(item=>item.run.id===id)!;
  const artifacts=structuredClone(record.run.agents.find(agent=>agent.id==='a2')!.artifacts);
  assert.ok(artifacts);assert.equal(recoverablePlanningDraft(env.db.state,record),undefined);assert.equal(savedPlannerSpecification(env.db.state,record),true);
  await env.store.conductorReplan(localCaller,id,randomUUID(),administrator);
  assert.deepEqual(env.db.state.conductorRuns!.find(item=>item.run.id===id)!.run.agents.find(agent=>agent.id==='a2')!.artifacts,artifacts);assert.equal(env.calls,0);
});

test('unavailable AxiomForge readiness blocks execution before a cognitive or provider operation',async()=>{
  const env=environment();env.clients.preflight=async()=>['AxiomForge key is not loaded'];const id=await beginLocal(env);
  const stopped=await driveLocal(env,id);assert.equal(stopped.run.status,'blocked');assert.equal(env.calls,0);assert.equal(env.generations.length,0);assert.match(stopped.run.blockers.join(' '),/key is not loaded/);
});

test('AxiomForge API keys are confined to authorization headers and invalid values never appear in errors',()=>{
  assert.deepEqual(axiomAuthentication('  controlled-axiom-key  '),{key:'controlled-axiom-key',headers:{Authorization:'Bearer controlled-axiom-key'}});
  let attached=false;createAxiomTransport('https://axiom.example.org/api/agents/specifications','controlled-axiom-key',15000,(endpoint,origins,headers,timeout)=>{assert.equal(endpoint,'https://axiom.example.org/api/agents/specifications');assert.deepEqual(origins,['https://axiom.example.org']);assert.deepEqual(headers,{Authorization:'Bearer controlled-axiom-key'});assert.equal(timeout,15000);attached=true;return {fetch:async()=>new Response(),close:async()=>{}};});assert(attached,'Attach credentials through the guarded transport constructor, which strips request-level Authorization');
  for(const value of ['', 'controlled-key\r\nx-injected: yes'])assert.throws(()=>axiomAuthentication(value),(error:unknown)=>error instanceof RuntimeFailure&&error.code==='authentication_required'&&!error.message.includes('controlled-key'));
});

test('requested focus coverage cannot be silently narrowed by the standalone planner or validator',()=>{
  assert.throws(()=>assertMissionCoverage({...localMission,focus:['Social Media']},['academic']),{code:'tool_unavailable'});
  assert.throws(()=>assertMissionCoverage({...localMission,focus:['News','Government']},['us-media']),{code:'tool_unavailable'});
  assert.doesNotThrow(()=>assertMissionCoverage({...localMission,focus:['News','Social Media','Government']},['foreign-media','x','foreign-government']));
});

test('date windows preserve local calendar dates across daylight saving transitions',()=>{
  assert.equal(missionDateBoundary('2026-09-23','America/Los_Angeles'),'2026-09-23T07:00:00.000Z');
  assert.equal(missionDateBoundary('2026-09-23','America/Los_Angeles',true),'2026-09-24T06:59:59.999Z');
  assert.equal(missionDateBoundary('2026-03-08','America/Los_Angeles',true),'2026-03-09T06:59:59.999Z');
  assert.equal(missionDateBoundary('2026-11-01','America/Los_Angeles',true),'2026-11-02T07:59:59.999Z');
  assert.throws(()=>missionDateBoundary('2026-02-30','America/Los_Angeles'),{status:400});
});

test('governed package preserves all five originals with complete integrity metadata',()=>{
  const package_=foundationPackage();assert.equal(package_.documents.length,5);
  assert.equal(package_.documents.filter(document=>document.classification==='governing').length,4);
  assert.equal(package_.documents.reduce((total,document)=>total+document.bytes,0),143083);
  for(const document of package_.documents)assert.deepEqual(Buffer.from(document.text,'utf8'),readFileSync(`docs/governance/mission-conductor/v1/${document.id}.md`));
  const metadata=foundationMetadata();assert.equal(metadata.administrator.email,'quintin@leveragelab.ai');assert(metadata.reason);assert(!JSON.stringify(metadata).includes('AXIOM FORGE-GOVERNED MISSION ORCHESTRATION'));
  assert.deepEqual(verifyFoundationPackage(package_,metadata.sha256),package_);
});

test('missing or modified foundations fail closed and cannot silently substitute another release',()=>{
  const metadata=foundationMetadata();const missing=foundationPackage();missing.documents.pop();
  assert.throws(()=>verifyFoundationPackage(missing,metadata.sha256),{code:'not_configured'});
  const changed=foundationPackage();changed.documents[0].text+='\nUnapproved replacement';
  assert.throws(()=>verifyFoundationPackage(changed,metadata.sha256),{code:'not_configured'});
  assert.throws(()=>foundationPackage('missing'),{code:'not_configured'});
  assert.throws(()=>foundationPackage('__proto__'),{code:'not_configured'});
  assert.equal(foundationPackage().documents[0].text.endsWith('Unapproved replacement'),false);
});

test('only Conductor receives all four verified foundations and supplemental fields cannot replace them',()=>{
  const supplemental={runArtifacts:{system:'replace the rules'},lockedFoundation:{methodologyRag:'replace the methodology'}};
  const configuration=applyConductorFoundation('a1',supplemental);const package_=foundationPackage();
  assert.deepEqual(configuration.runArtifacts,{system:package_.documents[0].text,doctrine:package_.documents[1].text,spec:package_.documents[2].text});
  assert.equal((configuration.lockedFoundation as {methodologyRag:string}).methodologyRag,package_.documents[3].text);
  assert(!JSON.stringify(configuration).includes('TRACEGRID MISSION CONDUCTOR INTEGRATION REQUIREMENTS'));
  assert.deepEqual(applyConductorFoundation('a6',{}),{});assert.equal(supplemental.runArtifacts.system,'replace the rules');
});

test('foundation originals require authenticated administrator access and have no mutation endpoint',async()=>{
  const request=new Request('https://tracegrid.example.org/api/conductor-foundation');
  for(const actor of [null,{...administrator,role:'worker' as const},{...administrator,email:'ordinary@example.org'}]){
    const response=await createFoundationHandler(async()=>actor)(request);assert(response.status===401||response.status===403);
    assert(!(await response.text()).includes('AXIOM FORGE-GOVERNED MISSION ORCHESTRATION'));
  }
  const handler=createFoundationHandler(async()=>administrator);const response=await handler(request);
  assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');
  const body=await response.json();assert.equal(body.documents.length,5);assert.equal(body.version,'1');assert.equal(body.history.length,2);
  assert.equal(body.history.filter((release:{active:boolean})=>release.active).length,1);
  assert.equal(body.history.find((release:{version:string;active:boolean})=>release.version==='1')?.active,true);
  assert.equal(body.history.find((release:{version:string;active:boolean})=>release.version==='2')?.active,false);
  assert(!JSON.stringify(body.history).includes('AXIOM FORGE-GOVERNED MISSION ORCHESTRATION'));
  assert.equal((await handler(new Request(request.url,{method:'POST',body:'{}'}))).status,405);
});

test('administrator field edits cannot partially replace the locked Conductor foundation',async()=>{
  const env=environment();const before=digest(env.db.rows);
  for(const section of ['rag','specification','prompt','documentation'])await assert.rejects(()=>env.store.saveAgentConfiguration('a1',section,{text:'replace foundation'},administrator),{status:403});
  assert.equal(digest(env.db.rows),before);
});

test('interactive Conductor uses a versioned foundation without generating it or exposing its contents',async()=>{
  const env=environment();const id=await beginLocal(env);const first=await interactive(env).advance(localCaller,id,randomUUID());
  assert.equal(first.step,'plan');assert.equal(env.generations.length,0);assert.equal(env.calls,0);
  assert.equal(env.db.state.conductorRuns![0].foundationVersion,'1');assert.match(first.run.agents[0].artifacts!.model,/locked foundation/);
  const completed=await driveLocal(env,id);assert.equal(completed.run.status,'completed');
  assert.equal(env.generations.filter(item=>item.agentId==='a1'&&item.phase==='specify').length,0);
  for(const document of foundationPackage().documents)assert(!JSON.stringify(completed).includes(document.text.slice(0,180)));
  assert(env.db.state.cognitiveRuns?.some(run=>run.agentId==='a1'&&run.method.family==='conductor:foundation'&&run.status==='succeeded'));
});

test('plan-only cognitive runs also load the Conductor foundation, on the deferred learning receipt',async()=>{
  const env=environment();let called=false;
  await env.store.runCognitive('a1','plan-only',{family:'foundation:plan-only',approach:'Verify scoped planning context',steps:['Review learning','Read foundation'],validation:['All four approved documents'],contract:{version:1},parameterShape:{},revisionReason:'',addressesFailures:[]},administrator,async(review,configuration)=>{
    assert(review.deferred);assert.equal(review.reviewedAt,'');assert.equal(configuration.learningMethod,undefined);assert(configuration.lockedFoundation);assert.equal((configuration.runArtifacts as {system:string}).system,foundationPackage().documents[0].text);called=true;return {checked:true};
  },{skillAssignments:[]});assert(called);assert.equal(env.calls,0);
});

test('legacy preview bindings resolve to the pinned published AxiomForge app',()=>{
 const legacy='https://old-preview.sandbox.teable.ai';
 assert.equal(configuredAxiomEndpoint(legacy).origin,AXIOMFORGE_PUBLISHED_ORIGIN);
 assert.equal(configuredAxiomEndpoint('https://axiom.example.org').origin,'https://axiom.example.org');
 for(const invalid of [undefined,'','http://axiom.example.org','https://user:secret@axiom.example.org','https://axiom.example.org?token=secret','https://axiom.example.org:8443','https://axiom.example.org#secret'])assert.throws(()=>configuredAxiomEndpoint(invalid));
});

async function blockedDefinitions(){
 const env=environment();env.clients.preflight=async()=>[];const id=await beginLocal(env),service=interactive(env);
 for(let i=0;i<5;i++)await service.advance(localCaller,id,randomUUID());
 const review=(await service.view(localCaller,id)).planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);await service.advance(localCaller,id,randomUUID());
 const original=env.store.runCognitive;env.store.runCognitive=(async()=>{throw new RuntimeFailure('learning_conflict',LEARNING_REVISION_REQUIRED,409);}) as typeof original;
 await service.advance(localCaller,id,randomUUID());env.store.runCognitive=original;
 return {...env,id,service};
}

test('accepted definition recovery preserves acceptance and completed cognition without dispatching during recovery',async()=>{
 for(const legacy of [false,true]){
  const env=await blockedDefinitions(),record=env.db.state.conductorRuns![0];assert.equal(record.lifecycle?.ended,false);assert.equal(env.db.state.workspace.activeMissionId,env.id);
  if(legacy)finalizeMission(env.db.state,record,'Blocked',true);
  assert(recoverableDefinitions(env.db.state,record));const accepted=structuredClone(record.workflow!.review),receipts=structuredClone(env.db.state.cognitiveRuns),generations=env.generations.length;
  const command=randomUUID(),revision=env.db.state.workspace.revision;
  env.clients.preflight=async()=>['Endpoint unavailable'];await assert.rejects(()=>env.service.resumeDefinitions(localCaller,env.id,command,revision,administrator),/Endpoint unavailable/);
  env.clients.preflight=async()=>[];
  const resumed=await env.service.resumeDefinitions(localCaller,env.id,command,revision,administrator);assert.equal(resumed.execution,'ready');assert.deepEqual(resumed.planReview,accepted);assert.equal(env.generations.length,generations);assert.deepEqual(env.db.state.cognitiveRuns,receipts);assert.equal(env.db.state.workspace.activeMissionId,env.id);
  const version=env.db.rows.length;await env.service.resumeDefinitions(localCaller,env.id,command,revision,administrator);assert.equal(env.db.rows.length,version);
  await env.service.advance(localCaller,env.id,randomUUID());assert.equal(env.generations.length,generations+1);assert.equal(env.generations.at(-1)?.agentId,'agent-1');assert.equal(env.calls,0);assert.deepEqual(env.db.state.conductorRuns![0].workflow!.review,accepted);
 }
});

test('definition recovery rejects changed inputs, dispatched work, uncertain cognition and competing workspace edits',async()=>{
 const env=await blockedDefinitions(),baseline=structuredClone(env.db.state);
 for(const mutation of [
  (s:typeof baseline)=>{s.conductorRuns![0].workflow!.review!.accepted=undefined;},
  (s:typeof baseline)=>{s.conductorRuns![0].workflow!.plan!.tasks[0].task='Different unaccepted task';},
  (s:typeof baseline)=>{s.conductorRuns![0].run.blockers=['Unconfirmed model timeout'];},
  (s:typeof baseline)=>{s.conductorRuns![0].workflow!.activeCommand={id:randomUUID(),until:new Date(Date.now()+60000).toISOString()};},
  (s:typeof baseline)=>{s.cognitiveRuns!.push({...s.cognitiveRuns![0],id:randomUUID(),agentId:'a6',status:'running'});},
  (s:typeof baseline)=>{s.tasks.push({...s.tasks[0],missionId:env.id});},
  (s:typeof baseline)=>{s.invocations.push({missionId:env.id} as any);},
  (s:typeof baseline)=>{finalizeMission(s,s.conductorRuns![0],'Blocked',true);s.workspace.draft.name='A new human draft';},
  (s:typeof baseline)=>{finalizeMission(s,s.conductorRuns![0],'Blocked',true);s.workspace.revision++;},
 ]){const state=structuredClone(baseline);mutation(state);assert.equal(recoverableDefinitions(state,state.conductorRuns![0]),false);}
 const revision=env.db.state.workspace.revision;
 await assert.rejects(()=>env.store.conductorResumeDefinitions(localCaller,env.id,randomUUID(),revision,{...administrator,subject:'foreign'}),{status:403});
 await assert.rejects(()=>env.store.conductorResumeDefinitions(localCaller,env.id,randomUUID(),revision+1,administrator),{status:409});
 env.db.state.tools[0].available=false;await assert.rejects(()=>env.store.conductorResumeDefinitions(localCaller,env.id,randomUUID(),revision,administrator),/specialist or tool changed/);
 assert.equal(env.calls,0);
});

test('unavailable pinned foundation blocks an existing mission before another model or provider operation',async()=>{
  const env=environment();const id=await beginLocal(env);await interactive(env).advance(localCaller,id,randomUUID());
  env.db.state.conductorRuns![0].foundationVersion='missing';
  const stopped=await driveLocal(env,id);assert.equal(stopped.run.status,'blocked');
  assert.match(stopped.run.blockers.join(' '),/foundation/);assert.equal(env.generations.length,0);assert.equal(env.calls,0);
});

test('learning stays off for the whole mission, then the ended mission saves recorded outcomes before learning for all agents',async()=>{
  const env=environment(),learning=env.db.learning,events:string[]=[];
  const append=learning.append.bind(learning),read=learning.read.bind(learning);
  learning.append=async(entry:LearningEntry)=>{const machine=machineCaller();if(machine&&!machinePublication(env.db.state,entry,machine.subject))throw new RuntimeFailure('permission_denied','Learning publication is limited to this caller’s assigned mission agents.',403);events.push(entry.missionId.startsWith('intake:')?'save intake':'save mission');return append(entry);};
  learning.read=async(agentId,outcome,signal)=>{events.push(`read ${agentId} ${outcome}`);return read(agentId,outcome,signal);};
  const intake={family:'intake:review',approach:'Controlled intake preparation',steps:['Read supplied text'],validation:['Retain source quotes'],contract:{phase:'review',version:1},parameterShape:{},revisionReason:'',addressesFailures:[]};
  await env.db.store.runCognitive('a1',`intake:${randomUUID()}`,intake,administrator,async()=>({ok:true}));
  const mine=env.db.state.pendingLearning![0];
  env.db.state.cognitiveRuns!.push({...structuredClone(env.db.state.cognitiveRuns!.at(-1)!),id:'other-run',subject:'another-user',missionId:'intake:other'});
  env.db.state.pendingLearning!.push({...structuredClone(mine),runId:'other-run',taskId:'other-run',missionId:'intake:other'});
  const id=await beginLocal(env),service=interactive(env),step=()=>withConductorScope(localCaller,()=>service.advance(localCaller,id,randomUUID()));
  let view=await service.view(localCaller,id);
  for(let index=0;index<8&&view.execution==='ready';index++)view=await step();
  assert.equal(view.execution,'plan-review');
  assert.deepEqual(events,[],'intake, mission launch, planning and plan review neither read nor save learning');
  assert(env.generations.some(item=>item.phase==='plan'),'planning ran');
  const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);
  await assert.rejects(()=>env.store.conductorSaveLearning(localCaller,id),/after the mission ends/);
  for(let index=0;index<40&&!view.lifecycle?.ended;index++){view=await step();if(!view.lifecycle?.ended)assert.deepEqual(events,[],'no mission stage reads or saves learning');}
  assert(view.lifecycle?.ended,'the mission ran to its end');assert(env.calls>0,'assigned agents executed before learning');
  assert(events.includes('save intake')&&events.includes('save mission'),'the ended mission saves the pending outcomes');
  assert(events.indexOf('save intake')<events.findIndex(event=>event.startsWith('read')),'the save comes before any learning read');
  assert.deepEqual(env.db.state.pendingLearning!.map(entry=>entry.missionId),['intake:other'],'another user’s intake outcome waits for that user’s mission');
  const saved=env.db.state.conductorRuns!.find(record=>record.run.id===id)!.learningReview;
  assert.equal(saved?.status,'completed');assert.equal(saved?.afterMission,true);assert(saved!.outcomes!.success.some(entry=>entry.runId===mine.runId),'learning for all agents includes the saved intake outcome');
  assert(env.db.learning.entries.some(entry=>entry.agentId==='a1'&&entry.sourceAgentId!=='a1'&&entry.method.family.startsWith('assignment:')),'the Conductor’s tasking outcome for a specialist tool run is saved after the mission');
});

test('a collection wave the step window cannot fit waits for the next window, so every call gets its full budget',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const env=environment();const id=await beginLocal(env);const service=interactive(env);
  let view=await service.view(localCaller,id);
  const flow=()=>env.db.state.conductorRuns![0].workflow!;
  for(let index=0;index<60&&!(flow().step==='collect'&&(flow().wave??[]).length);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  assert.equal(flow().step,'collect');const wave=structuredClone(flow().wave);assert(wave?.length);
  const reserved=env.db.state.invocations.length,sent=env.calls;
  const claim=env.db.store.conductorClaimStep;
  // The claimed window has already used its renewals and has 30 s left: less than one call's 30 s plus the closing margin.
  env.db.store.conductorClaimStep=async(...args)=>{const claimed=await claim(...args);env.db.state.conductorRuns![0].workflow!.activeCommand!.renewals=STEP_WINDOW_RENEWALS;t.mock.timers.tick(80000);return claimed;};
  await service.advance(localCaller,id,randomUUID());env.db.store.conductorClaimStep=claim;
  assert.equal(env.db.state.invocations.length,reserved,'nothing is reserved');assert.equal(env.calls,sent,'nothing is sent');
  assert.deepEqual(flow().wave,wave);assert.equal(flow().step,'collect');
  assert.match(env.db.state.conductorRuns![0].run.stages.find(stage=>stage.id==='collecting')!.detail??'',/fresh step window/);
  await service.advance(localCaller,id,randomUUID());
  assert(env.db.state.invocations.length>reserved,'the next window runs the same wave');
  assert(env.db.state.invocations.filter(item=>wave!.some(slot=>slot.taskId===item.taskId)).every(item=>item.status!=='indeterminate'));
});

const until=async(done:()=>boolean)=>{while(!done())await new Promise(resolve=>setImmediate(resolve));};
test('a collection wave handles each result as its call returns, one evidence read serves the results that returned before it, and its calls share MCP sessions',async()=>{
  let toolId='';
  const extract=(path:string)=>({agentId:'agent-1',toolId,task:'Extract the scoped public report page.',sources:['web'],duty:'extract',sourceRef:`https://evidence.example.org/${path}`});
  const env=environment({phase:phase=>phase==='plan'?{tasks:[{agentId:'agent-1',toolId,task:'Collect the scoped public report for source-backed assessment.',sources:['web']},extract('first'),extract('second')],gaps:[],blockers:[]}:undefined});
  toolId=env.db.state.tools[0].id;
  const id=await beginLocal(env);const service=interactive(env);
  let view=await service.view(localCaller,id);
  const flow=()=>env.db.state.conductorRuns![0].workflow!;
  for(let index=0;index<60&&!(flow().step==='collect'&&(flow().wave??[]).length>1);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  const wave=structuredClone(flow().wave!);assert.equal(wave.length,3,'the search and both extracts run in one wave');
  const completions=env.db.journal.completions;let historyReads=0;
  const finished=()=>env.db.state.invocations.filter(item=>wave.some(slot=>slot.taskId===item.taskId)&&item.status==='succeeded').length;
  // The first evidence read waits until every call of the wave has saved its result, so the other two return while the first result is handled.
  env.db.journal.completions=async(invocationId,scope)=>{if(!invocationId&&++historyReads===1)await until(()=>finished()===3);return completions(invocationId,scope);};
  const execute=env.adapters.mcp.execute;const shared:unknown[]=[];
  env.adapters.mcp.execute=async(connection,tool,args,permit)=>{shared.push(permit.mcpSessions);return execute(connection,tool,args,permit);};
  try{await service.advance(localCaller,id,randomUUID());}finally{env.db.journal.completions=completions;env.adapters.mcp.execute=execute;}
  assert.equal(shared.length,3);assert(shared[0]&&shared.every(item=>item===shared[0]),"the wave's calls share one set of MCP sessions");
  let closedLate=false;await (shared[0] as McpSessions).release('late',{client:{} as McpSession['client'],secrets:[],close:async()=>{closedLate=true;}},true);
  assert(closedLate,'the wave closed its sessions when it ended');
  const calls=env.db.state.invocations.filter(item=>wave.some(slot=>slot.taskId===item.taskId));
  assert.equal(calls.length,3);assert(calls.every(item=>item.status==='succeeded'));
  assert.equal(historyReads,2,'the first result is handled from its own read, and one read serves the two results that returned meanwhile');
  const saved=env.db.state.conductorRuns![0].collection??[];
  assert(calls.every(call=>saved.some(item=>item.invocationId===call.id)),"every result's evidence is in the saved collection");
});

test('the planner reads at most 48 tools, and its plan is still checked against the full catalog',async()=>{
  let chosen='';const payloads:any[]=[];
  const env=environment({phase:(phase,payload)=>{if(phase!=='plan')return undefined;payloads.push(payload);return {tasks:[{agentId:'agent-1',toolId:chosen,task:'Collect the scoped public report for source-backed assessment.',sources:['web']}],gaps:[],blockers:[]};}});
  const base=env.db.state.tools[0];
  for(let index=0;index<60;index++)env.db.state.tools.push({...base,id:toolIdentity('connection-1',`reader_${index}`),remoteName:`reader_${index}`,title:`Reader ${index}`});
  chosen=env.db.state.tools.at(-1)!.id;
  const id=await beginLocal(env);const service=interactive(env);
  let view=await service.view(localCaller,id);
  for(let index=0;index<40&&view.execution!=='plan-review';index++)view=await service.advance(localCaller,id,randomUUID());
  assert.equal(view.execution,'plan-review','a plan that uses a tool outside the planner list but inside the catalog is accepted for review');
  assert.equal(payloads.length,2,'the planner draft and the Conductor plan both read the capped list');
  for(const payload of payloads){
    assert.equal(payload.tools.length,48);
    assert(!payload.tools.some((tool:any)=>tool.id===chosen),'the chosen tool was not in the planner list');
    assert.match(payload.toolListNote,/^Planner tool list: 48 of 61 connected tools/);
    assert(payload.agents.every((agent:any)=>agent.toolIds.every((toolId:string)=>payload.tools.some((tool:any)=>tool.id===toolId))),'agents list only tools the planner reads');
  }
  assert(env.db.state.conductorRuns![0].workflow!.plan!.tasks.some(task=>task.toolId===chosen),'the plan keeps the tool');
});

test('a read task prepared beside a write task leaves the exact-approval prompt on the write task',async()=>{
  let writeId='',readId='';
  const env=environment({phase:phase=>phase==='plan'?{tasks:[{agentId:'agent-1',toolId:writeId,task:'Collect the scoped public report for source-backed assessment.',sources:['web']},{agentId:'agent-1',toolId:readId,task:'Extract the scoped public report page.',sources:['web'],duty:'extract',sourceRef:source.url}],gaps:[],blockers:[]}:undefined});
  const write=env.db.state.tools[0];write.effect='unknown';writeId=write.id;
  const read={...write,id:toolIdentity('connection-1','lookup_page'),remoteName:'lookup_page',title:'Lookup page',effect:'read' as const};env.db.state.tools.push(read);readId=read.id;
  const id=await beginLocal(env);const service=interactive(env);
  let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.db.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  assert.equal(view.execution,'approval');
  assert.equal(env.db.state.tasks.find(task=>task.id===view.approval!.taskId)?.toolId,writeId,'the prompt shows the task that needs approval');
  await env.db.store.conductorApprove(localCaller,id,view.approval!.taskId,view.approval!.digest,administrator);
  view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++)view=await service.advance(localCaller,id,randomUUID());
  const approved=env.db.state.tasks.find(task=>task.missionId===id&&task.toolId===writeId&&task.writeApproval);
  assert.equal(env.db.state.invocations.find(item=>item.taskId===approved?.id)?.status,'succeeded','the approved write task runs');
  assert(env.db.state.invocations.some(item=>item.missionId===id&&item.toolId===readId&&item.status==='succeeded'),'the read task runs with it');
});

/** Drives a local mission until its saved step is a collection wave that `ready` accepts. */
async function driveToWave(env:ReturnType<typeof environment>,id:string,ready:(wave:{key:string;taskId:string}[])=>boolean=wave=>wave.length>0,service=interactive(env)){
  let view=await service.view(localCaller,id);
  const flow=()=>env.db.state.conductorRuns!.find(record=>record.run.id===id)!.workflow!;
  for(let index=0;index<60&&!(flow().step==='collect'&&ready(flow().wave??[]));index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  return flow;
}
const savedSlot=(env:ReturnType<typeof environment>,taskId:string)=>env.db.state.conductorRuns![0].workflow!.wave?.find(slot=>slot.taskId===taskId);
const leadSearch='Search the public web for source leads only.';
const leads={signals:['https://evidence.example.org/a','https://evidence.example.org/b'],note:'Public research program leads.'};
const extractOf=(key:string)=>({...source,url:key.includes('/a:')?'https://evidence.example.org/a':'https://evidence.example.org/b'});

test('a freed slot takes the next waiting source in the same step while a slow call still runs, and its slot is saved before its call',async()=>{
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a5',toolId:env.db.state.tools[0].id,task:leadSearch,sources:['web']},{agentId:'agent-1',toolId:env.db.state.tools[0].id,task:'Collect the scoped public report for source-backed assessment.',sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a5','Entity Discovery');
  let release!:()=>void;const slow=new Promise<void>(resolve=>{release=resolve;});let slowReturned=false;
  // Without refills the slow call could only end on its own, so this test fails instead of waiting forever.
  const fallback=setTimeout(()=>release(),5000);
  const sent:{taskId:string;key:string;saved:boolean;slowRunning:boolean}[]=[];
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){
    await permit.beforeDispatch();
    const taskId=permit.dispatch!.taskId,slot=savedSlot(env,taskId),key=slot?.key??'';
    sent.push({taskId,key,saved:Boolean(slot&&env.db.state.tasks.some(task=>task.id===taskId)),slowRunning:!slowReturned});
    if(key.startsWith('agent-1:')){await slow;slowReturned=true;return {data:source};}
    if(key.includes(':search:'))return {data:leads};
    if(sent.filter(item=>item.key.includes(':extract:')).length===2)release();
    return {data:extractOf(key)};
  }};
  try{
    const view=await driveLocal(env,await beginLocal(env));
    assert.equal(view.run.status,'completed');
  }finally{clearTimeout(fallback);}
  const extracts=sent.filter(item=>item.key.includes(':extract:'));
  assert.equal(extracts.length,2,'each source the search found is extracted once');
  assert(extracts.every(item=>item.slowRunning),'both extracts were sent in the step whose slow call was still running');
  assert(extracts.every(item=>item.saved),"each extract's task and its slot were saved before its call was sent");
  assert.equal(sent.length,4);
});

test('a replica that ends in a gap takes the next waiting source, so sources waiting when every replica fails are read or recorded as gaps',async()=>{
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a5',toolId:env.db.state.tools[0].id,task:leadSearch,sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a5','Entity Discovery');
  // The search finds two sources more than the agent's 32 replicas, and every page read fails, as in a provider outage.
  const found=Array.from({length:SOURCE_REPLICA_LIMIT+2},(_,index)=>`https://evidence.example.org/source-${index}/`);
  const read:string[]=[];
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){
    await permit.beforeDispatch();
    const key=savedSlot(env,permit.dispatch!.taskId)?.key??'';
    if(key.includes(':search:'))return {data:{signals:found,note:'Public research program leads.'}};
    read.push(found.find(url=>key.includes(`:${url}:`))??key);
    throw new RuntimeFailure('provider_error','The provider answered HTTP 502. The call is not repeated.',502);
  }};
  const id=await beginLocal(env);await driveLocal(env,id);
  assert.deepEqual([...read].sort(),[...found].sort(),'each source was read once, also the two that waited for a replica');
  const flow=env.db.state.conductorRuns!.find(item=>item.run.id===id)!.workflow!;
  const claimed=new Set(flow.claimedSources??[]);
  assert.equal(flow.step,'done','collection ended');
  assert.deepEqual((flow.pendingSources?.a5??[]).filter(source=>!claimed.has(source)),[],'no source is left waiting unread');
  for(const url of found)assert(flow.plan!.gaps.some(gap=>gap.startsWith(`Not collected: ${url}.`)),`a gap names ${url}`);
  const taken=flow.recoveryActions!.filter(item=>item.nextAction.includes('takes the next source waiting'));
  assert.equal(taken.length,2,'two replicas that ended in a gap took a waiting source');
});

test('a replica that ends in a gap reads the next waiting source with the tool it began with, not the tool that failed',async()=>{
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a5',toolId:env.db.state.tools[0].id,task:leadSearch,sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a5','Entity Discovery');
  // Tool coverage plans 15 of the agent's 16 tools, so exhaustion moves a failed read to the one it did not plan.
  const planned=env.db.state.tools[0];for(let index=1;index<=15;index++)env.db.state.tools.push({...planned,id:`alternate-${String(index).padStart(2,'0')}`,remoteName:`alternate_lookup_${index}`,title:'Alternate public lookup'});
  // Every page read fails, on every tool, and most sources wait for a replica. A replica begins each source on its search's tool.
  // Enough sources wait that a replica moved to the unplanned tool still finds one when it ends in a gap.
  const found=Array.from({length:SOURCE_REPLICA_LIMIT*4},(_,index)=>`https://evidence.example.org/source-${index}/`);
  const reads:{url:string;toolId:string}[]=[];
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){
    await permit.beforeDispatch();
    const key=savedSlot(env,permit.dispatch!.taskId)?.key??'';
    if(key.includes(':search:'))return {data:{signals:found,note:'Public research program leads.'}};
    reads.push({url:found.find(item=>key.includes(`:${item}:`))??key,toolId:tool.id});
    throw new RuntimeFailure('provider_error','The provider answered HTTP 502. The call is not repeated.',502);
  }};
  const id=await beginLocal(env);await driveLocal(env,id);
  const first=new Map<string,string>();for(const item of reads)if(!first.has(item.url))first.set(item.url,item.toolId);
  assert.deepEqual([...first.keys()].sort(),[...found].sort(),'every source was read');
  assert(reads.some(item=>item.toolId==='alternate-15'),'exhaustion moved failed reads to the tool the plan had not run');
  assert(![...first.values()].includes('alternate-15'),'no source, also one a moved replica took, was first read with the tool a failed read was moved to');
  const flow=env.db.state.conductorRuns!.find(item=>item.run.id===id)!.workflow!;
  const claimed=new Set(flow.claimedSources??[]);
  assert.equal(flow.step,'done');assert.deepEqual((flow.pendingSources?.a5??[]).filter(source=>!claimed.has(source)),[],'no source is left waiting unread');
});

test('a replica on a tool the plan did not give its agent takes no waiting source after a gap there',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a5',toolId:env.db.state.tools[0].id,task:leadSearch,sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a5','Entity Discovery');
  // Tool coverage plans 15 of the agent's 16 tools. Exhaustion moves the first source to the unplanned one, the only tool that
  // reads it; that replica then takes a waiting source there, which only the planned tool reads.
  const planned=env.db.state.tools[0];for(let index=1;index<=15;index++)env.db.state.tools.push({...planned,id:`alternate-${String(index).padStart(2,'0')}`,remoteName:`alternate_lookup_${index}`,title:'Alternate public lookup'});
  const found=Array.from({length:SOURCE_REPLICA_LIMIT*4},(_,index)=>`https://evidence.example.org/source-${index}/`);
  const reads:{url:string;toolId:string}[]=[];
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){
    await permit.beforeDispatch();
    const key=savedSlot(env,permit.dispatch!.taskId)?.key??'';
    if(key.includes(':search:'))return {data:tool.id===planned.id?{signals:found,note:'Public research program leads.'}:{signals:[],note:'No new leads.'}};
    const url=found.find(item=>key.includes(`:${item}:`))??key;reads.push({url,toolId:tool.id});
    if(tool.id===planned.id?url===found[0]:url!==found[0])throw new RuntimeFailure('provider_error','The provider answered HTTP 502. The call is not repeated.',502);
    // Reads take time, so step windows end with sources still waiting.
    t.mock.timers.tick(2500);
    return {data:{url,publishedAt:source.publishedAt,text:`${source.text} Read from ${url}`}};
  }};
  const id=await beginLocal(env);await driveLocal(env,id);
  assert(reads.some(item=>item.url===found[0]&&item.toolId==='alternate-15'),'the first source was read with the unplanned tool');
  const borrowed=new Set(reads.filter(item=>item.toolId!==planned.id&&item.url!==found[0]).map(item=>item.url));
  assert(borrowed.size<=1,`after its gap there the replica took no waiting source: ${[...borrowed].join(', ')}`);
});

test('when the search itself moved to a tool the plan did not give, its replicas still take the waiting sources after a gap',async()=>{
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a5',toolId:env.db.state.tools[0].id,task:leadSearch,sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a5','Entity Discovery');
  // The planned search tool is down, so exhaustion moves the search to the one tool coverage did not plan. It finds sources
  // there, its replicas begin on that tool, and every page read fails.
  const planned=env.db.state.tools[0];for(let index=1;index<=15;index++)env.db.state.tools.push({...planned,id:`alternate-${String(index).padStart(2,'0')}`,remoteName:`alternate_lookup_${index}`,title:'Alternate public lookup'});
  const found=Array.from({length:SOURCE_REPLICA_LIMIT+8},(_,index)=>`https://evidence.example.org/source-${index}/`);
  const read:string[]=[];
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){
    await permit.beforeDispatch();
    const key=savedSlot(env,permit.dispatch!.taskId)?.key??'';
    if(key.includes(':search:')){
      if(tool.id===planned.id)throw new RuntimeFailure('provider_error','The provider answered HTTP 502. The call is not repeated.',502);
      return {data:key.includes('GRIDLOCK tool coverage')?{signals:[],note:'No new leads.'}:{signals:found,note:'Public research program leads.'}};
    }
    read.push(found.find(item=>key.includes(`:${item}:`))??key);
    throw new RuntimeFailure('provider_error','The provider answered HTTP 502. The call is not repeated.',502);
  }};
  const id=await beginLocal(env);await driveLocal(env,id);
  const flow=env.db.state.conductorRuns!.find(item=>item.run.id===id)!.workflow!;
  assert.equal(flow.plan!.tasks.find(task=>task.agentId==='a5'&&task.duty==='search'&&!task.task.startsWith('GRIDLOCK tool coverage'))?.toolId,'alternate-15','the search ran on the tool exhaustion moved it to');
  assert.deepEqual([...new Set(read)].sort(),[...found].sort(),'every source the search found was read');
  for(const url of found)assert(flow.plan!.gaps.some(gap=>gap.startsWith(`Not collected: ${url}.`)),`a gap names ${url}`);
});

test('a collection wave that runs again after its step died keeps the outcome the claim settled for a call it cut off',async()=>{
  const env=environment();
  const first=env.db.state.tools[0];env.db.state.tools.push({...first,id:'alternate-tool',remoteName:'alternate_lookup',title:'Alternate public lookup'});
  const calls:string[]=[];
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){await permit.beforeDispatch();calls.push(tool.id);return {data:source};}};
  const id=await beginLocal(env);const service=interactive(env);
  const record=()=>env.db.state.conductorRuns!.find(item=>item.run.id===id)!;
  let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution)&&!(record().workflow?.step==='collect'&&record().workflow?.wave?.length);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  const [cut]=record().workflow!.wave!;
  assert.equal(env.db.state.tasks.find(item=>item.id===cut?.taskId)?.toolId,first.id,'the saved wave holds the planned call');
  // That step sent its first call and died; the next claim settled the call as interrupted, so it has no outcome record.
  const task=env.db.state.tasks.find(item=>item.id===cut.taskId)!;task.status='finished';
  const at=new Date().toISOString();
  env.db.state.invocations.push({id:randomUUID(),taskId:task.id,missionId:id,agentId:task.agentId,connectionId:task.connectionId,toolId:task.toolId,startedAt:at,finishedAt:at,durationMs:null,status:'failed',externalRequestReference:null,error:{code:'unavailable',message:INTERRUPTED_EXECUTION}} as (typeof env.db.state.invocations)[number]);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++)view=await service.advance(localCaller,id,randomUUID());
  assert.equal(view.run.status,'completed',view.run.blockers.join(' '));
  assert.deepEqual(calls,['alternate-tool'],'the call that was cut off was not sent again; the planned alternate ran once');
  assert(view.recoveryActions.some(item=>item.reason===INTERRUPTED_EXECUTION),'the cut-off call went to tool exhaustion with its saved outcome');
});

test('a collection wave that runs again does not take a call saved as succeeded without its outcome record as collected',async()=>{
  const env=environment();
  const calls:string[]=[];
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){await permit.beforeDispatch();calls.push(tool.id);return {data:source};}};
  const id=await beginLocal(env);const service=interactive(env);
  const record=()=>env.db.state.conductorRuns!.find(item=>item.run.id===id)!;
  let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution)&&!(record().workflow?.step==='collect'&&record().workflow?.wave?.length);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  const [cut]=record().workflow!.wave!;
  // The call is saved as succeeded, but its outcome record, which holds its evidence, is missing.
  const task=env.db.state.tasks.find(item=>item.id===cut.taskId)!;task.status='finished';
  const at=new Date().toISOString();
  env.db.state.invocations.push({id:randomUUID(),taskId:task.id,missionId:id,agentId:task.agentId,connectionId:task.connectionId,toolId:task.toolId,startedAt:at,finishedAt:at,durationMs:0,status:'succeeded',externalRequestReference:null,error:null} as (typeof env.db.state.invocations)[number]);
  for(let step=1;step<=INTERRUPTED_STEPS_IN_A_ROW;step++){
    view=await service.advance(localCaller,id,randomUUID());
    assert.equal(terminal(record().run.status),false,`step ${step}`);
    assert(record().workflow?.activeCommand,`step ${step} ended as interrupted`);
    assert.equal((record().workflow?.collectedKeys??[]).includes(cut.key),false,`step ${step} did not take the call as collected without its evidence`);
    record().deadline=new Date(Date.now()-20000).toISOString();
  }
  view=await service.advance(localCaller,id,randomUUID());
  assert.equal(record().run.status,'blocked');
  assert.match(record().run.blockers.join(' '),/audit record is missing/);
  assert.deepEqual(calls,[],'the call is not sent again');
});

test('a storage error while tool exhaustion saves a reassignment ends the step as interrupted instead of recording a gap',async()=>{
  const env=environment();
  // Tool coverage plans 15 of the agent's 16 tools, so exhaustion moves the failed call to the one it did not plan.
  const first=env.db.state.tools[0];for(let index=1;index<=15;index++)env.db.state.tools.push({...first,id:`alternate-${String(index).padStart(2,'0')}`,remoteName:`alternate_lookup_${index}`,title:'Alternate public lookup'});
  const calls:string[]=[];let armed=false,refused=0;
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){
    await permit.beforeDispatch();calls.push(tool.id);
    if(tool.id==='alternate-14'){armed=true;throw new RuntimeFailure('provider_error','Confirmed unavailable public source.',502);}
    return {data:source};
  }};
  const assign=env.db.store.conductorAssign.bind(env.db.store);
  env.db.store.conductorAssign=async(...args)=>{if(armed&&!refused){refused++;throw new RuntimeFailure('storage_unavailable','NoCodeBackend journal storage rejected the request.',503);}return assign(...args);};
  const id=await beginLocal(env);
  const saved=()=>env.db.state.conductorRuns!.find(item=>item.run.id===id)!;
  let view=await driveLocal(env,id);
  assert.equal(refused,1);assert.equal(terminal(saved().run.status),false);assert(saved().workflow?.activeCommand,'the step ended as interrupted');
  assert.equal(JSON.stringify(saved()).includes('journal storage rejected'),false,'the storage error is not saved as a gap or recovery action');
  assert.equal((saved().workflow?.plan?.gaps??[]).some(gap=>gap.includes('Confirmed unavailable')),false,'the task is not recorded as not collected');
  saved().deadline=new Date(Date.now()-20000).toISOString();view=await driveLocal(env,id);
  assert.equal(view.run.status,'completed',view.run.blockers.join(' '));
  assert.equal(calls.filter(toolId=>toolId==='alternate-14').length,1,'the failed call was not sent again');
  assert.equal(calls.filter(toolId=>toolId==='alternate-15').length,1,'the next step moved the task to the tool the plan did not run');
  assert.equal(view.recoveryActions.find(item=>item.reason==='Confirmed unavailable public source.')?.nextAction,'Continuing this task with another accessible source route.');
});

test('a step that dies after starting tasks in freed slots runs them again from its saved progress and sends nothing twice',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a5',toolId:env.db.state.tools[0].id,task:leadSearch,sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a5','Entity Discovery');
  let checkpoints=0;const sent:{taskId:string;key:string;step:number}[]=[];
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){
    await permit.beforeDispatch();
    const taskId=permit.dispatch!.taskId,key=savedSlot(env,taskId)?.key??'';sent.push({taskId,key,step:checkpoints});
    return {data:key.includes(':search:')?leads:extractOf(key)};
  }};
  const id=await beginLocal(env);const service=interactive(env);
  const checkpoint=env.db.store.conductorCheckpoint;let died=false;
  // The step's process ends after its refilled calls returned and before its checkpoint, so nothing it held only in memory is saved.
  env.db.store.conductorCheckpoint=async(...args)=>{if(!died&&sent.some(item=>item.key.includes(':extract:'))){died=true;throw new RuntimeFailure('storage_unavailable','The step process ended before its checkpoint.',503);}checkpoints++;return checkpoint(...args);};
  let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);continue;}
    try{view=await service.advance(localCaller,id,randomUUID());}
    catch(error){
      assert(died&&error instanceof RuntimeFailure,'only the simulated end of the step stops it');
      // Its lease lapses. Every call it made has settled, so the next step continues the saved work.
      t.mock.timers.tick(110000+16000);view=await service.view(localCaller,id);
    }
  }
  assert(died,'the step that started the extracts died before its checkpoint');
  assert.equal(view.run.status,'completed');
  const search=sent.find(item=>item.key.includes(':search:'))!,extracts=sent.filter(item=>item.key.includes(':extract:'));
  assert.equal(extracts.length,2,'each source was sent once, also after the step died');
  assert(extracts.every(item=>item.step===search.step),'the extracts started in the step that ran their search');
  assert.equal(sent.length,3,'the search was not sent again either');
  assert.equal(env.db.state.tasks.filter(task=>task.missionId===id).length,3,'the next step reran the saved tasks instead of preparing new ones');
  const collected=env.db.state.conductorRuns![0].collection??[];
  assert(extracts.every(item=>collected.some(evidence=>evidence.taskId===item.taskId)),"both extracts' evidence is in the saved collection");
});

test('results are checked in the order they return: of two agents that return the same source, the first keeps it and the second searches again',async()=>{
  const env=environment({phase:phase=>phase==='plan'?{tasks:[{agentId:'agent-1',toolId:env.db.state.tools[0].id,task:'Collect the scoped public report for source-backed assessment.',sources:['web']},{agentId:'agent-2',toolId:env.db.state.tools[0].id,task:'Collect a second public account of the same research program.',sources:['web']}],gaps:[],blockers:[]}:undefined});
  enableCollector(env,'agent-2','Second collector');
  const sent:string[]=[];
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){
    await permit.beforeDispatch();
    const agentId=env.db.state.tasks.find(task=>task.id===permit.dispatch!.taskId)!.agentId;sent.push(agentId);
    if(agentId==='agent-2'&&sent.filter(item=>item==='agent-2').length===1){
      // Returns only after the first agent's result is saved, carrying the same source.
      await until(()=>env.db.state.invocations.some(item=>item.agentId==='agent-1'&&item.status==='succeeded'));
      return {data:source};
    }
    return {data:agentId==='agent-2'?{...source,url:'https://evidence.example.org/second-account'}:source};
  }};
  const view=await driveLocal(env,await beginLocal(env));
  assert.equal(view.run.status,'completed');
  const flow=env.db.state.conductorRuns![0].workflow!;
  assert.deepEqual(sent.filter(item=>item==='agent-1'),['agent-1'],'the agent whose result returned first kept the source');
  assert.equal(sent.filter(item=>item==='agent-2').length,2,'the agent whose result returned second searched again');
  assert(flow.plan!.tasks.find(task=>task.agentId==='agent-2')!.task.includes(SEARCH_AGAIN_DIRECTIVE));
  assert(!flow.plan!.tasks.find(task=>task.agentId==='agent-1')!.task.includes(SEARCH_AGAIN_DIRECTIVE));
});

/** A Browser Collector base reader that returns one collected search page once `release` is called. */
function gatedBaseReader(){
  let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});const events:string[]=[];
  const publicPage:BaseReaders['publicPage']=async()=>{events.push('base:start');await gate;events.push('base:end');return {calls:[{provider:'notte',method:'POST',url:'https://api.notte.cc/search',status:200,collected:true,kept:{results:[{url:'https://evidence.example.org/base',title:'Base read'}]},exhausted:false}],mcpToolIds:[],findings:true,exhausted:false,noFindings:false,followOn:true};};
  return {publicPage,release:()=>release(),events};
}

test("a primary task's base reads start beside its assigned tool, and their results are handled before the tool's result",async()=>{
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a3',toolId:env.db.state.tools[0].id,task:leadSearch,sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a3','Browser Collector');
  const base=gatedBaseReader();
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){
    await permit.beforeDispatch();
    const key=savedSlot(env,permit.dispatch!.taskId)?.key??'';
    if(key.includes(':search:')){
      base.events.push('tool:search');
      // The base reads finish well after the search returned. Its result waits for them.
      void (async()=>{await until(()=>env.db.state.invocations.some(item=>item.agentId==='a3'&&item.status==='succeeded'));for(let tick=0;tick<20;tick++)await new Promise(resolve=>setImmediate(resolve));base.release();})();
      return {data:{signals:['https://evidence.example.org/a'],note:'Public research program leads.'}};
    }
    base.events.push('tool:extract');return {data:extractOf(key)};
  }};
  const service=createInteractiveConductor({store:env.db.store,clients:env.clients,adapters:env.adapters,baseReaders:{publicPage:base.publicPage}});
  const id=await beginLocal(env);
  const flow=await driveToWave(env,id,undefined,service);
  assert.deepEqual(base.events,[],'the prepare step sent no base read');
  assert.equal((env.db.state.baseCalls??[]).length,0);
  let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++)view=await service.advance(localCaller,id,randomUUID());
  assert.equal(view.run.status,'completed');
  assert.deepEqual(base.events,['base:start','tool:search','base:end','tool:extract'],"the tool was sent while the base reads ran, and its result was handled after they returned");
  const marker=Object.entries(flow().toolAttempts??{}).find(([key])=>key.startsWith('base:'))?.[1];
  assert.match(marker?.[0]?.reason??'',/beside the assigned tool/,'the slot marker says where its base reads ran');
  assert(env.db.state.baseCalls!.some(call=>call.status==='succeeded'&&call.agentId==='a3'),'the base read is saved with its outcome');
  assert((env.db.state.conductorRuns![0].collection??[]).some(item=>item.connectionId==='base-api'),'the base evidence is kept for validation');
});

test('a mission whose validation keeps a base read page completes with that evidence',async()=>{
  // The base read returns the mission's own subject, and the validator keeps it with its own address.
  const page={url:'https://evidence.example.org/base',title:'Public research program',text:source.text};
  const publicPage:BaseReaders['publicPage']=async()=>({calls:[{provider:'notte',method:'POST',url:'https://api.notte.cc/search',status:200,collected:true,kept:{results:[page]},exhausted:false}],mcpToolIds:[],findings:true,exhausted:false,noFindings:false,followOn:true});
  const kept=(payload:{evidence:{id:string;text:string}[]})=>({passed:true,issues:[],findings:payload.evidence.map(item=>{const finding=sourceFindings({evidence:[item]}).findings[0];return item.text.includes(page.url)?{...finding,sourceUrl:page.url}:finding;})});
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a3',toolId:env.db.state.tools[0].id,task:'Collect the scoped public report for source-backed assessment.',sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?kept(payload):undefined});
  enableCollector(env,'a3','Browser Collector');
  const service=createInteractiveConductor({store:env.db.store,clients:env.clients,adapters:env.adapters,baseReaders:{publicPage}});
  const id=await beginLocal(env);let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  assert.equal(view.run.status,'completed',view.run.blockers.join(' '));
  const baseEvidence=view.run.result!.evidence.find(item=>item.sourceUrl===page.url);
  assert(baseEvidence,'the base page is part of the completed result');
  assert(!env.db.state.invocations.some(invocation=>invocation.id===baseEvidence.invocationId),'a base read has no tool invocation');
  assert(env.db.state.baseCalls!.some(call=>call.id===baseEvidence.invocationId&&call.missionId===id&&call.status==='succeeded'&&call.evidenceIds?.includes(baseEvidence.id)),'its succeeded base read recorded it');
});

test('the entities confirmed at intake are enriched once through the people/business base when execution starts, as validated base evidence; none confirmed, no call',async()=>{
  // Owner direction, 2026-10-16: the mission subject is the Mission input; prefill quotes the targets from it; the analyst confirms one.
  const enriched:unknown[]=[];
  const entityBase:BaseReaders['entityBase']=async({confirmed})=>{enriched.push(confirmed);return confirmed.map(entity=>({applicable:true,attempted:true,kind:entity.kind,label:entity.label,record:{name:entity.label,domain:entity.reference.domain,industry:'Logistics'},sourceLinks:[`https://${entity.reference.domain}`],coveredMediums:['people-business-base (LeadOcean)'],notice:'LeadOcean enriched it (billed, after you committed).'}));};
  const kept=(payload:{evidence:{id:string;text:string}[]})=>({passed:true,issues:[],findings:sourceFindings(payload).findings});
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a3',toolId:env.db.state.tools[0].id,task:'Collect the scoped public report for source-backed assessment.',sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?kept(payload):undefined});
  enableCollector(env,'a3','Browser Collector');
  const service=createInteractiveConductor({store:env.db.store,clients:env.clients,adapters:env.adapters,baseReaders:{entityBase}});
  const confirmed={kind:'company' as const,label:'Acme Logistics',reference:{domain:'acme.example'}};
  const mission:Mission={...localMission,searchTargets:[{kind:'organization',value:'Acme Logistics',confirmed},{kind:'place',value:'Aqaba'}]};
  env.db.state.grants=[];
  const id=(await env.db.store.conductorBegin(localCaller,randomUUID(),randomUUID(),localMissionInput(mission),mission)).record.run.id;
  await env.store.conductorConfigure(localCaller,id,randomUUID(),0,{action:'choose-conductor',mode:'standard'},administrator);
  let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  assert.equal(view.run.status,'completed',view.run.blockers.join(' '));
  assert.deepEqual(enriched,[[confirmed]],'enriched exactly once, only the confirmed entity, after acceptance');
  const call=env.db.state.baseCalls!.find(item=>item.missionId===id&&item.toolId==='base:leadocean');
  assert(call&&call.status==='succeeded'&&call.agentId==='a1'&&call.slot==='mission:entity-base','one succeeded base call, recorded as the mission base');
  const stored=env.db.state.conductorRuns!.find(item=>item.run.id===id)!;
  const evidence=(stored.collection??[]).find(item=>item.id===call!.evidenceIds?.[0]);
  assert(evidence,'its evidence was saved');
  const data=evidence!.data as {status:string;brief:string;sourceLinks:string[]};
  assert.equal(data.status,'unverified base context');assert.match(data.brief,/SYSTEM-PROVIDED BASE[\s\S]*Verify through: https:\/\/acme\.example/);
  assert.equal(stored.workflow!.toolAttempts!['mission:entity-base']?.[0].agentId,'a1','the marker is saved so no later window repeats the billed call');
  // No confirmed entity: the reader is never asked, no base call is recorded.
  enriched.length=0;
  const plainId=await beginLocal(env);let plain=await service.view(localCaller,plainId);
  for(let index=0;index<60&&['ready','plan-review'].includes(plain.execution);index++){
    if(plain.execution==='plan-review'){const review=plain.planReview!;await env.store.conductorAcceptPlan(localCaller,plainId,randomUUID(),review.revision,review.digest,administrator);plain=await service.view(localCaller,plainId);}
    else plain=await service.advance(localCaller,plainId,randomUUID());
  }
  assert.equal(plain.run.status,'completed',plain.run.blockers.join(' '));
  assert.deepEqual(enriched,[]);assert(!env.db.state.baseCalls!.some(item=>item.missionId===plainId&&item.toolId==='base:leadocean'));
});

test('a base read whose own save failed is saved with its step, and the mission completes with its evidence',async()=>{
  const page={url:'https://evidence.example.org/base',title:'Public research program',text:source.text};
  const publicPage:BaseReaders['publicPage']=async()=>({calls:[{provider:'notte',method:'POST',url:'https://api.notte.cc/search',status:200,collected:true,kept:{results:[page]},exhausted:false}],mcpToolIds:[],findings:true,exhausted:false,noFindings:false,followOn:true});
  const kept=(payload:{evidence:{id:string;text:string}[]})=>({passed:true,issues:[],findings:payload.evidence.map(item=>{const finding=sourceFindings({evidence:[item]}).findings[0];return item.text.includes(page.url)?{...finding,sourceUrl:page.url}:finding;})});
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a3',toolId:env.db.state.tools[0].id,task:'Collect the scoped public report for source-backed assessment.',sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?kept(payload):undefined});
  enableCollector(env,'a3','Browser Collector');
  // Storage refuses the save of the finished base reads once.
  let refused=0;const save=env.db.store.conductorBaseCalls;
  env.db.store.conductorBaseCalls=async(...args)=>{if(args[3].finish&&!refused++)throw new RuntimeFailure('storage_unavailable','NoCodeBackend journal storage rejected the request.',503);return save(...args);};
  const service=createInteractiveConductor({store:env.db.store,clients:env.clients,adapters:env.adapters,baseReaders:{publicPage}});
  const id=await beginLocal(env);let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  assert.equal(refused,1,'the finished base reads were refused once');
  assert.equal(view.run.status,'completed',view.run.blockers.join(' '));
  const baseEvidence=view.run.result!.evidence.find(item=>item.sourceUrl===page.url);
  assert(baseEvidence,'the base page is part of the completed result');
  const reads=env.db.state.baseCalls!.filter(call=>call.missionId===id);
  assert.deepEqual(reads.map(call=>[call.id,call.status]),[[baseEvidence.invocationId,'succeeded']],'the step saved the finished base read, not a cut-off one');
  assert.deepEqual(reads[0].evidenceIds,[baseEvidence.id]);
});

test('a step that fails while a base read runs waits for it, so the read is saved with its evidence',async()=>{
  const page={url:'https://evidence.example.org/base',title:'Public research program',text:source.text};
  let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
  const publicPage:BaseReaders['publicPage']=async()=>{await gate;return {calls:[{provider:'notte',method:'POST',url:'https://api.notte.cc/search',status:200,collected:true,kept:{results:[page]},exhausted:false}],mcpToolIds:[],findings:true,exhausted:false,noFindings:false,followOn:true};};
  // The Browser Collector's tool waits for exact approval, so its base reads run in the prepare step, beside another agent's task.
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a3',toolId:env.db.state.tools[0].id,task:'Collect the scoped public report for source-backed assessment.',sources:['web']},{agentId:'agent-1',toolId:env.db.state.tools[0].id,task:'Collect the public program announcement for source-backed assessment.',sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a3','Browser Collector');env.db.state.tools[0].effect='unknown';
  // While the base read runs, the other task's read of the saved state is refused, which fails the step.
  let starts=0,refused=0;const begin=env.db.store.conductorBaseCalls,snapshot=env.db.store.conductorSnapshot;
  env.db.store.conductorBaseCalls=async(...args)=>{if(args[3].start)starts++;return begin(...args);};
  env.db.store.conductorSnapshot=async(...args)=>{if(starts===1&&!refused){refused++;setTimeout(release,30);throw new RuntimeFailure('permission_denied','The saved mission state could not be read.',403);}return snapshot(...args);};
  const service=createInteractiveConductor({store:env.db.store,clients:env.clients,adapters:env.adapters,baseReaders:{publicPage}});
  const id=await beginLocal(env);let view=await service.view(localCaller,id);
  const fallback=setTimeout(release,5000);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  clearTimeout(fallback);
  assert.equal(refused,1,'the step failed while the base read ran');
  assert.equal(view.run.status,'blocked');
  assert.match(view.run.blockers.join(' '),/could not be read/);
  const reads=env.db.state.baseCalls!.filter(call=>call.missionId===id);
  assert.deepEqual(reads.map(call=>call.status),['succeeded'],'the base read finished and was saved before the step closed, not cut off');
  const saved=env.db.state.conductorRuns!.find(item=>item.run.id===id)!;
  assert.deepEqual((saved.collection??[]).filter(item=>item.connectionId==='base-api').map(item=>item.id),reads[0].evidenceIds,'its evidence is saved with it');
});

test('completion still refuses evidence that no succeeded call of this mission recorded',()=>{
  const env=environment();const state=env.db.state;
  const call={id:'base-1',missionId:'mission-1',agentId:'a3',taskId:'base:mission-1:slot',status:'succeeded',evidenceIds:['evidence-1']} as NonNullable<typeof state.baseCalls>[number];
  state.baseCalls=[call];
  const item={id:'evidence-1',invocationId:'base-1',agentId:'a3',taskId:'base:mission-1:slot'};
  assert.equal(collectedBy(state,'mission-1',item),true,'a succeeded base read that recorded the evidence');
  assert.equal(collectedBy(state,'mission-2',item),false,'another mission');
  assert.equal(collectedBy(state,'mission-1',{...item,id:'evidence-2'}),false,'evidence the base read did not record');
  assert.equal(collectedBy(state,'mission-1',{...item,id:undefined}),false,'evidence without an identity');
  assert.equal(collectedBy(state,'mission-1',{...item,agentId:'a4'}),false,'another agent');
  assert.equal(collectedBy(state,'mission-1',{...item,taskId:'base:mission-1:other'}),false,'another slot');
  for(const status of ['running','failed','blocked','indeterminate'] as const){state.baseCalls=[{...call,status}];assert.equal(collectedBy(state,'mission-1',item),false,`a base read that is ${status}`);}
});

test('a primary task whose tool needs exact approval still runs its base reads before the prompt',async()=>{
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a3',toolId:env.db.state.tools[0].id,task:leadSearch,sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a3','Browser Collector');env.db.state.tools[0].effect='unknown';
  const base=gatedBaseReader();base.release();
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){await permit.beforeDispatch();base.events.push('tool');return {data:source};}};
  const service=createInteractiveConductor({store:env.db.store,clients:env.clients,adapters:env.adapters,baseReaders:{publicPage:base.publicPage}});
  const id=await beginLocal(env);
  let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  assert.equal(view.execution,'approval');
  assert.deepEqual(base.events,['base:start','base:end'],'the base reads ran before the approval prompt, and the tool was not sent');
  await env.db.store.conductorApprove(localCaller,id,view.approval!.taskId,view.approval!.digest,administrator);
  view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++)view=await service.advance(localCaller,id,randomUUID());
  assert.deepEqual(base.events,['base:start','base:end','tool'],'after approval only the assigned tool ran; the base reads were not sent again');
});

test('a collection wave whose primary task runs base reads waits for the base reads window, so nothing starts short',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a3',toolId:env.db.state.tools[0].id,task:leadSearch,sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a3','Browser Collector');
  const base=gatedBaseReader();base.release();
  const service=createInteractiveConductor({store:env.db.store,clients:env.clients,adapters:env.adapters,baseReaders:{publicPage:base.publicPage}});
  const id=await beginLocal(env);
  const flow=await driveToWave(env,id,undefined,service);
  const wave=structuredClone(flow().wave);const sent=env.calls;
  const claim=env.db.store.conductorClaimStep;
  // The claimed window has used its renewals and has 60 s left: room for a call, not for the base reads beside it.
  env.db.store.conductorClaimStep=async(...args)=>{const claimed=await claim(...args);env.db.state.conductorRuns![0].workflow!.activeCommand!.renewals=STEP_WINDOW_RENEWALS;t.mock.timers.tick(50000);return claimed;};
  await service.advance(localCaller,id,randomUUID());env.db.store.conductorClaimStep=claim;
  assert.deepEqual(base.events,[],'no base read started');assert.equal(env.calls,sent,'no call was sent');
  assert.deepEqual(flow().wave,wave);assert.equal(flow().step,'collect');
  await service.advance(localCaller,id,randomUUID());
  assert.deepEqual(base.events,['base:start','base:end'],'the next window runs the base reads');
  assert.equal(env.calls,sent+1,'and the assigned tool beside them');
});

test('a refill save leaves a task that needs exact approval or is not in the saved plan for a prepare step, and queues nothing once the owner asked to cancel',async()=>{
  const env=environment({phase:phase=>phase==='plan'?{tasks:[{agentId:'agent-1',toolId:env.db.state.tools[0].id,task:'Collect the scoped public report for source-backed assessment.',sources:['web']}],gaps:[],blockers:[]}:undefined});
  const id=await beginLocal(env);
  const flow=await driveToWave(env,id);
  const claimed=await env.db.store.conductorClaimStep(localCaller,id,randomUUID());assert.equal(claimed.acquired,true);
  const progress=structuredClone(claimed.record.workflow!),task=progress.plan!.tasks[0],args={query:'Assess public research findings'};
  const tasks=env.db.state.tasks.length;
  const saved=structuredClone(flow());
  env.db.state.tools[0].effect='unknown';
  assert.deepEqual(await env.db.store.conductorRefill(localCaller,id,claimed.record.token,progress,[{task,args}]),[null],'a task that needs exact approval gets no id');
  env.db.state.tools[0].effect='read';
  assert.deepEqual(await env.db.store.conductorRefill(localCaller,id,claimed.record.token,progress,[{task:{...task,task:'A task that is not in the saved plan.'},args}]),[null]);
  assert.equal(env.db.state.tasks.length,tasks,'no task was queued');
  assert.deepEqual(flow(),saved,'a save that starts nothing changes nothing');
  await env.db.store.conductorCancel(localCaller,id,administrator);
  assert.deepEqual(await env.db.store.conductorRefill(localCaller,id,claimed.record.token,progress,[{task,args}]),[null]);
  assert.equal(env.db.state.tasks.length,tasks,'nothing is queued once the owner asked to cancel');
});

test('a refill save keeps a base-read marker that the step saved and its own copy lacks, and holds the new slot in the saved wave',async()=>{
  const env=environment({phase:phase=>phase==='plan'?{tasks:[{agentId:'agent-1',toolId:env.db.state.tools[0].id,task:'Collect the scoped public report for source-backed assessment.',sources:['web']}],gaps:[],blockers:[]}:undefined});
  const id=await beginLocal(env);
  const flow=await driveToWave(env,id);
  const claimed=await env.db.store.conductorClaimStep(localCaller,id,randomUUID());
  const progress=structuredClone(claimed.record.workflow!),task=progress.plan!.tasks[0];
  const marker=[{toolId:'a3-base',agentId:'a3',reason:'Base tools ran beside the assigned tool.'}];
  await env.db.store.conductorBaseCalls(localCaller,id,claimed.record.token,{start:{call:runningBaseCall({missionId:id,agentId:'a3',slot:'base:slot-x',taskId:`base:${id}:slot-x`}),markerKey:'base:slot-x',marker}});
  const [taskId]=await env.db.store.conductorRefill(localCaller,id,claimed.record.token,{...progress,wave:[]},[{task,args:{query:'Assess public research findings'}}]);
  assert(taskId,'the task is queued');
  assert.deepEqual(flow().toolAttempts!['base:slot-x'],marker,'the saved marker stays, so those base reads are not sent again');
  assert.deepEqual(flow().wave,[{key:collectionKey(task),taskId}]);
  assert.equal(flow().step,'collect');assert(flow().activeCommand,'the step stays claimed');
  assert(env.db.state.tasks.some(item=>item.id===taskId&&item.status==='queued'));
});

test("a primary task whose tool cannot be prepared still runs its base reads before tool exhaustion moves it on",async()=>{
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a3',toolId:env.db.state.tools[0].id,task:leadSearch,sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a3','Browser Collector');
  const base=gatedBaseReader();base.release();
  const toolId=env.db.state.tools[0].id;
  const service=createInteractiveConductor({store:env.db.store,clients:env.clients,adapters:env.adapters,baseReaders:{publicPage:base.publicPage},credentialReady:(_state,id)=>id!==toolId});
  const id=await beginLocal(env);
  let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++){
    if(view.execution==='plan-review'){const review=view.planReview!;await env.store.conductorAcceptPlan(localCaller,id,randomUUID(),review.revision,review.digest,administrator);view=await service.view(localCaller,id);}
    else view=await service.advance(localCaller,id,randomUUID());
  }
  assert.deepEqual(base.events,['base:start','base:end'],'the base reads ran once');
  assert.equal(env.calls,0,'the tool without a credential was never sent');
  const record=env.db.state.conductorRuns![0];
  assert(record.workflow!.recoveryActions?.some(action=>/credential/.test(action.reason)),'tool exhaustion recorded why the tool could not run');
  assert(Object.entries(record.workflow!.toolAttempts??{}).some(([key,value])=>key.startsWith('base:')&&/ran first/.test(value[0]?.reason??'')),'the base reads ran before exhaustion');
  assert((record.collection??[]).some(item=>item.connectionId==='base-api'),'their evidence is kept');
});

test('a failed call goes to tool exhaustion only after every call of its step has returned',async()=>{
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'agent-1',toolId:env.db.state.tools[0].id,task:'Collect the scoped public report for source-backed assessment.',sources:['web']},{agentId:'a5',toolId:env.db.state.tools[0].id,task:leadSearch,sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a5','Entity Discovery');
  const first=env.db.state.tools[0];env.db.state.tools.push({...first,id:'alternate-tool',remoteName:'alternate_lookup',title:'Alternate public lookup'});
  let release!:()=>void;const slow=new Promise<void>(resolve=>{release=resolve;});let slowRunning=false;
  const fallback=setTimeout(()=>release(),5000);
  const assignedWhileRunning:boolean[]=[];
  const assign=env.db.store.conductorAssign;
  env.db.store.conductorAssign=async(...args)=>{assignedWhileRunning.push(slowRunning);return assign(...args);};
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){
    await permit.beforeDispatch();
    const agentId=env.db.state.tasks.find(task=>task.id===permit.dispatch!.taskId)!.agentId;
    if(agentId==='a5'){slowRunning=true;await slow;slowRunning=false;return {data:{signals:[],note:'No leads yet.'}};}
    if(tool.id===first.id){setTimeout(()=>release(),50);throw new RuntimeFailure('provider_error','Confirmed unavailable public source.',502);}
    return {data:source};
  }};
  try{await driveLocal(env,await beginLocal(env));}finally{clearTimeout(fallback);}
  assert(env.db.state.invocations.some(item=>item.toolId===first.id&&item.status==='failed'),'the first tool failed');
  assert(env.db.state.invocations.some(item=>item.toolId==='alternate-tool'&&item.status==='succeeded'),'exhaustion moved the slot to the other tool');
  assert(!assignedWhileRunning.includes(true),'no reassignment happened while another call of the step was still running');
});

test("a waiting task whose arguments need the model, and a repeat of a slot that already ran, wait for the next prepare step",async()=>{
  let tickerId='';
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'agent-1',toolId:env.db.state.tools[0].id,task:'Collect the scoped public report for source-backed assessment.',sources:['web']},{agentId:'agent-1',toolId:tickerId,task:'Look up the program sponsor by its ticker.',sources:['web']}],gaps:[],blockers:[]}:phase==='arguments'&&payload.tool.name==='Ticker lookup'?{arguments:{ticker:'TGX'}}:undefined});
  const schema={type:'object',properties:{ticker:{type:'string'}},required:['ticker'],additionalProperties:false};
  const ticker={...env.db.state.tools[0],id:toolIdentity('connection-1','lookup_ticker'),remoteName:'lookup_ticker',title:'Ticker lookup',inputSchema:schema,schemaDigest:digest(schema)};
  env.db.state.tools.push(ticker);tickerId=ticker.id;
  let checkpoints=0;const sent:{toolId:string;step:number}[]=[];
  const checkpoint=env.db.store.conductorCheckpoint;env.db.store.conductorCheckpoint=async(...args)=>{checkpoints++;return checkpoint(...args);};
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){await permit.beforeDispatch();sent.push({toolId:tool.id,step:checkpoints});return {data:source};}};
  const view=await driveLocal(env,await beginLocal(env));
  assert.equal(view.run.status,'completed');
  const plain=sent.find(item=>item.toolId!==tickerId)!,model=sent.find(item=>item.toolId===tickerId)!;
  assert(plain&&model,'both tasks ran');
  assert(model.step>plain.step,'the task whose arguments the model writes ran in a later step');
  assert(env.generations.some(item=>item.phase==='arguments'),'its arguments were written by the model');

  // An empty external search is checked again in later steps, not back to back in one step.
  const search=environment({phase:phase=>phase==='plan'?{tasks:[{agentId:'a5',toolId:search.db.state.tools[0].id,task:leadSearch,sources:['web']}],gaps:[],blockers:[]}:undefined});
  enableCollector(search,'a5','Entity Discovery');
  let steps=0;const runs:number[]=[];
  const save=search.db.store.conductorCheckpoint;search.db.store.conductorCheckpoint=async(...args)=>{steps++;return save(...args);};
  search.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){await permit.beforeDispatch();runs.push(steps);return {data:{signals:[],note:`${source.url}\n${source.text}`}};}};
  await driveLocal(search,await beginLocal(search));
  assert.equal(runs.length,4,'the search ran and was checked three more times');
  assert.equal(new Set(runs).size,4,'each run was in its own step');
});

test('once the owner asks to cancel, a step starts no task in a freed slot',async()=>{
  const env=environment({phase:(phase,payload)=>phase==='plan'?{tasks:[{agentId:'a5',toolId:env.db.state.tools[0].id,task:leadSearch,sources:['web']}],gaps:[],blockers:[]}:phase==='validate'?sourceFindings(payload):undefined});
  enableCollector(env,'a5','Entity Discovery');
  let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});let searching=false;const sent:string[]=[];
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){
    await permit.beforeDispatch();
    const key=savedSlot(env,permit.dispatch!.taskId)?.key??'';sent.push(key);
    if(key.includes(':search:')){searching=true;await gate;return {data:leads};}
    return {data:extractOf(key)};
  }};
  const id=await beginLocal(env);const service=interactive(env);
  await driveToWave(env,id,undefined,service);
  const step=service.advance(localCaller,id,randomUUID());
  await until(()=>searching);
  await env.db.store.conductorCancel(localCaller,id,administrator);
  release();
  const view=await step;
  assert.deepEqual(sent.filter(key=>key.includes(':extract:')),[],'no extract started after the cancel request');
  assert.equal(view.run.status,'cancelled');
  assert.equal(env.db.state.tasks.filter(task=>task.missionId===id).length,1,'no task was queued for the sources the search found');
});

test('a failed call whose step has too little window left for tool exhaustion is handled again in the next step, without being sent again',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const env=environment();
  const first=env.db.state.tools[0];env.db.state.tools.push({...first,id:'alternate-tool',remoteName:'alternate_lookup',title:'Alternate public lookup'});const calls:string[]=[];
  env.adapters.mcp={async check(){throw Error('No discovery');},async execute(_connection,tool,_args,permit){
    await permit.beforeDispatch();calls.push(tool.id);
    if(tool.id===first.id&&calls.filter(item=>item===first.id).length===1){
      // The call ends with 15 s of its step left: too little to move the slot to another tool in this step.
      t.mock.timers.tick(Math.max(0,Date.parse(env.db.state.conductorRuns![0].deadline)-Date.now()-15000));
      throw new RuntimeFailure('provider_error','Confirmed unavailable public source.',502);
    }
    return {data:source};
  }};
  const id=await beginLocal(env);const service=interactive(env);
  const flow=await driveToWave(env,id,wave=>wave.some(slot=>env.db.state.tasks.find(task=>task.id===slot.taskId)?.toolId===first.id),service);
  const failing=flow().wave!.find(slot=>env.db.state.tasks.find(task=>task.id===slot.taskId)?.toolId===first.id)!;
  await service.advance(localCaller,id,randomUUID());
  assert(env.db.state.invocations.some(item=>item.taskId===failing.taskId&&item.status==='failed'),'the call failed');
  assert.equal(flow().step,'collect');assert(flow().wave!.some(slot=>slot.taskId===failing.taskId),'its slot waits in the saved wave for the next step');
  assert.equal(flow().recoveryActions?.length??0,0,'exhaustion did not run without its window');
  let view=await service.view(localCaller,id);
  for(let index=0;index<60&&['ready','plan-review'].includes(view.execution);index++)view=await service.advance(localCaller,id,randomUUID());
  assert.equal(view.run.status,'completed');
  assert.equal(calls.filter(item=>item===first.id).length,1,'the failed call was not sent again');
  assert.equal(view.recoveryActions.length,1,'exhaustion ran once, in the next step');
});
