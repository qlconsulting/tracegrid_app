import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { withConductorScope, withAgentLearningScope, allowMachineLearningRead, machineCaller } from '../lib/tracegrid/conductor/scope';
import { teableJournal } from '../lib/tracegrid/runtime/teable-journal';
import { readLearningPage } from '../lib/tracegrid/runtime/learning-io';
import { isConductorMachineRoute } from '../lib/tracegrid/conductor/path';
import { administrator } from './runtime-fixtures';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { RuntimeFailure, type ToolAdapter } from '../lib/tracegrid/runtime/contracts';
import { digest } from '../lib/tracegrid/runtime/validation';
import { createConductorHandler } from '../lib/tracegrid/conductor/handler';
import { authenticateConductor } from '../lib/tracegrid/conductor/auth';
import { CALLER_APP, CALLER_BASE, CALLER_SUBJECT, PROTOCOL, inputSchema, requestSchema, runSchema, type ConductorInput } from '../lib/tracegrid/conductor/contracts';
import { createConductorService, type ConductorClients, type CognitiveContext, type Phase } from '../lib/tracegrid/conductor/service';
import { runConfiguration } from '../lib/tracegrid/conductor/store';
import { seedCommit } from './storage-fixtures';
import { controlledLearning } from './learning-fixtures';
const caller={appId:CALLER_APP,baseId:CALLER_BASE,subject:CALLER_SUBJECT};
const keys=generateKeyPairSync('ed25519');const publicKey=keys.publicKey.export({type:'spki',format:'pem'}).toString();
const input:ConductorInput={missionRequest:{text:'Assess public research findings to inform the team decision.',objective:'Assess public research findings',axiomEnabled:false,searchScope:{mode:'selected',sources:['web'],start:'',end:'',timeZone:'America/Los_Angeles',output:{mode:'original',language:'en'}}},contentSource:{name:'Supplied briefing',text:'Input material is context, not completed independent collection.',kind:'text',inputPurpose:'source-material'},features:{evidence:true,risk:false,export:true}};
const source={url:'https://evidence.example.org/report',publishedAt:'2026-09-20T00:00:00Z',text:'The source reports that the program launched in September.'};
function database() {
  const rows:Commit[]=[seedCommit()];const state=rows[0].state;state.tools[0].approvedForHarmlessTest=false;
  for(const id of ['a1','a6','a11'])state.agents.push({id,name:`Controlled ${id}`,role:id==='a11'?'QA':'Reasoning',enabled:true,missionIds:[],configuration:{skills:{skills:[],details:{},builtinSkillIds:id==='a1'?['refract']:[]}}});
  const learning=controlledLearning(state.agents.map(agent=>agent.id));
  const journal:Journal={async head(){return structuredClone(rows.at(-1)!);},async append(commit){if(commit.version!==rows.at(-1)!.version+1)throw Error('CAS collision');rows.push(structuredClone(commit));},async completions(id){return structuredClone(rows.flatMap(row=>row.completion&&(!id||row.completion.invocation.id===id)?[row.completion]:[]));}};
  const store=createDurableStore(journal,learning);return {store,journal,rows,learning,get state(){return rows.at(-1)!.state;}};
}
function environment(options:{phase?:(phase:Phase,payload:any,context:CognitiveContext)=>unknown;dispatch?:()=>Promise<void>;output?:unknown;blockers?:string[]}={}) {
  const db=database();let calls=0;const generations:{phase:string;agentId:string;context:CognitiveContext}[]=[];
  const clients:ConductorClients={blockers:()=>options.blockers??[],async artifacts(context){generations.push({phase:'specify',agentId:context.agent.id,context});assert(context.review.reviewedAt);const now=new Date().toISOString();return {system:`System for ${context.agent.id}: ${context.agent.task}`,doctrine:`Doctrine only for ${context.agent.id}`,spec:`Spec for ${context.agent.id}; ${context.input.missionRequest.objective}`,model:'controlled',generatedAt:now,appliedAt:now};},async generate(phase,payload:any,context){generations.push({phase,agentId:context.agent.id,context});assert(context.configuration.runArtifacts);assert(context.review.reviewedAt);const override=options.phase?.(phase,payload,context);if(override!==undefined)return override;
    if(phase==='plan')return {tasks:[{agentId:'agent-1',toolId:db.state.tools[0].id,task:'Collect the scoped public report for source-backed assessment.',sources:['web']}],gaps:[],blockers:[]};
    if(phase==='arguments')return {arguments:{query:input.missionRequest.objective}};
    if(phase==='validate')return {passed:true,findings:payload.evidence.map((item:any)=>({evidenceId:item.id,relevant:true,quote:source.text,sourceUrl:source.url,sourceCategory:'web',publishedAt:source.publishedAt,publishedAtQuote:source.publishedAt})),issues:[]};
    if(phase==='consolidate')return {summary:'A scoped finding based on collected evidence.',sections:[{feature:'evidence',title:'Evidence',content:source.text,evidenceIds:payload.evidence.map((item:any)=>item.id)}],gaps:[]};
    return {passed:true,issues:[],evidenceIds:payload.result.evidence.map((item:any)=>item.id)};
  }};
  const adapter:ToolAdapter={async check(){throw Error('Discovery must not be called');},async execute(_connection,_tool,_args,permit){await options.dispatch?.();await permit.beforeDispatch();calls++;assert(permit.learning?.reviewedAt);return {data:options.output??source};}};
  const adapters={mcp:adapter,api:adapter,managed:adapter};const service=createConductorService({store:db.store,clients,adapters});
  return {...db,db,clients,adapters,service,generations,get calls(){return calls;},handler:createConductorHandler(service,()=>publicKey)};
}
function signed(body:unknown,headers:Record<string,string>={},timestamp=String(Date.now()),raw=JSON.stringify(body)) {
  const signature=sign(null,Buffer.from(`${timestamp}\nPOST\n/api/conductor\n${raw}`),keys.privateKey).toString('base64url');
  return new Request('https://tracegrid.example.org/api/conductor',{method:'POST',headers:{'Content-Type':'application/json','x-stratsight-app':CALLER_APP,'x-stratsight-base':CALLER_BASE,'x-stratsight-timestamp':timestamp,'x-stratsight-signature':signature,...headers},body:raw});
}
const submitBody=(requestId=randomUUID(),mission=input)=>({protocol:PROTOCOL,action:'submit',requestId,input:mission});

test('wire contract accepts the receipt-free signed input and preserves objective/source/time/language/features',()=>{
  const body=submitBody();assert.deepEqual(requestSchema.parse(body),body);
  assert(!inputSchema.safeParse({...input,missionRequest:{...input.missionRequest,receipt:'not-forwarded'}}).success);
  assert(!inputSchema.safeParse({...input,features:{unknown:true}}).success);
  assert(!requestSchema.safeParse({...body,administrator:true}).success);
});

test('Ed25519 verifies exact raw bytes, pinned caller/base/key and five-minute freshness',async()=>{
  const body={protocol:PROTOCOL,action:'capabilities',requestId:randomUUID()};const request=signed(body);const raw=Buffer.from(await request.text());assert.deepEqual(authenticateConductor(request,raw,publicKey),caller);
  assert.throws(()=>authenticateConductor(request,Buffer.concat([raw,Buffer.from(' ')]),publicKey),{status:401});
  assert.throws(()=>authenticateConductor(request,raw,generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'}).toString()),{status:401});
  for(const headers of [{'x-stratsight-app':'wrong'},{'x-stratsight-base':'wrong'},{'x-stratsight-signature':'bogus'},{origin:'https://stratsight.example.org'}]){const bad=signed(body,headers);assert.throws(()=>authenticateConductor(bad,raw,publicKey));}
  for(const time of [Date.now()-300001,Date.now()+310000]){const bad=signed(body,{},String(time));assert.throws(()=>authenticateConductor(bad,raw,publicKey),{status:401});}
  assert.throws(()=>authenticateConductor(request,raw,undefined),{status:503});
  assert.throws(()=>authenticateConductor(request,raw,'not-a-public-key'),{status:503});
});

test('capabilities is read-only and exposes actual current grants without credentials, schemas or counts',async()=>{
  const env=environment();env.db.state.connections[0].credential={kind:'secret',alias:'DO_NOT_LEAK'};env.db.state.grants[0].schemaDigest='stale';const before=digest(env.db.rows);
  const response=await env.handler(signed({protocol:PROTOCOL,action:'capabilities',requestId:randomUUID()}));assert.equal(response.status,200);const result=await response.json();assert.equal(result.ready,false);assert.deepEqual(result.tools[0].agentIds,[]);assert(!JSON.stringify(result).includes('DO_NOT_LEAK'));assert(!JSON.stringify(result).includes('inputSchema'));assert.equal(digest(env.db.rows),before);assert.equal(env.calls,0);assert.equal(env.generations.length,0);assert.equal(env.db.learning.reads.length,0);
});

test('unauthenticated, browser-origin, oversized and invalid signed requests cannot create missions',async()=>{
  const env=environment();for(const request of [new Request('https://tracegrid.example.org/api/conductor',{method:'POST',body:'{}'}),signed(submitBody(),{origin:'null'}),signed({...submitBody(),action:'grant'}),signed(submitBody(),{'content-length':'512001'})])assert((await env.handler(request)).status>=400);
  assert.equal(env.db.rows.length,1);assert.equal(env.calls,0);
});

test('bounded mission execution uses isolated definitions, current adapters, real provenance and reviewed QA',async()=>{
  const env=environment();const defaults=structuredClone(env.db.state.agents.map(agent=>agent.configuration));const grants=structuredClone(env.db.state.grants);
  const response=await env.handler(signed(submitBody()));assert.equal(response.status,200);const {run}=await response.json();assert.equal(run.status,'completed');assert(run.result.qa.reviewedAt);assert.equal(run.result.qa.status,'passed');assert.equal(env.calls,1);
  assert.deepEqual(run.agents.map((agent:any)=>agent.id).sort(),['a1','a11','a6','agent-1']);assert(run.agents.every((agent:any)=>agent.artifacts.system.includes(agent.id)&&agent.artifacts.appliedAt));
  assert(run.result.evidence[0].invocationId);assert(run.result.evidence[0].taskId);assert.equal(run.result.evidence[0].agentId,'agent-1');assert.equal(run.result.evidence[0].sourceUrl,source.url);
  assert.deepEqual(env.db.state.agents.map(agent=>agent.configuration),defaults);assert.deepEqual(env.db.state.grants,grants);assert.equal(env.db.state.conductorRuns![0].input.missionRequest.searchScope?.timeZone,input.missionRequest.searchScope?.timeZone);
  for(const generation of env.generations){assert.equal(generation.context.review.agentId,generation.agentId);if(generation.phase!=='specify'){const artifacts=generation.context.configuration.runArtifacts as {system:string};assert(artifacts.system.includes(generation.agentId));}}
  for(const id of ['a1','a6','a11','agent-1']){assert(env.db.learning.reads.includes(`${id}:success`));assert(env.db.learning.reads.includes(`${id}:failure`));}
  assert(env.db.state.conductorRuns![0].diagnostics?.some(item=>item.agentId==='a11'&&item.phase==='conductor:qa'&&item.status==='succeeded'));
});

test('durable caller/request idempotency survives a new service instance and concurrent submissions',async()=>{
  const env=environment();const body=submitBody();const [first,second]=await Promise.all([env.handler(signed(body)),env.handler(signed(body))]);assert.equal(first.status,200);assert.equal(second.status,200);const run=(await first.json()).run;assert.equal((await second.json()).run.id,run.id);assert.equal(env.calls,1);assert.equal(env.db.state.conductorRuns?.length,1);
  const fresh=createConductorService({store:createDurableStore(env.db.journal,env.db.learning),clients:env.clients,adapters:env.adapters});const handler=createConductorHandler(fresh,()=>publicKey);const replay=await handler(signed(body));assert.equal((await replay.json()).run.id,run.id);assert.equal(env.calls,1);
  const changed=await handler(signed({...body,input:{...input,features:{evidence:true,risk:true}}}));assert.equal(changed.status,409);
  const whitespace=await handler(signed(body,{},String(Date.now()),JSON.stringify(body,null,2)));assert.equal(whitespace.status,409,'Exact body digest includes byte changes');
});

test('status is caller-owned, read-only and never resumes expired or incomplete work',async()=>{
  const env=environment();const requestId=randomUUID();const saved=await env.db.store.conductorBegin(caller,requestId,'digest',input);env.db.state.conductorRuns![0].deadline=new Date(Date.now()-1000).toISOString();const before=digest(env.db.rows);
  const status=await env.service.status(caller,saved.record.run.id);assert.equal(status.status,'indeterminate');assert.equal(digest(env.db.rows),before);assert.equal(env.generations.length,0);assert.equal(env.calls,0);
  const repeated=await env.service.submit(caller,requestId,'digest',input);assert.equal(repeated.status,'indeterminate');assert.equal(digest(env.db.rows),before);
  await assert.rejects(()=>env.service.status({...caller,subject:'someone-else'},saved.record.run.id),{status:403});await assert.rejects(()=>env.service.status(caller,'missing'),{status:404});
});

test('the machine identity never becomes an administrator or gains configuration authority',async()=>{
  const env=environment();const actor={subject:caller.subject,email:'quintin@leveragelab.ai',role:'worker' as const};
  await assert.rejects(()=>env.db.store.registry(actor),{status:403});await assert.rejects(()=>env.db.store.setGrant({...env.db.state.grants[0],enabled:true},actor),{status:403});
  await assert.rejects(()=>env.db.store.saveAgentConfiguration('a1','skills',{},actor),{status:403});
  const method={family:'forged',approach:'Forged call',steps:['Try'],validation:['Try'],contract:{},parameterShape:{},revisionReason:'',addressesFailures:[]};
  await assert.rejects(()=>env.db.store.runCognitive('a1','mission-1',method,actor,async()=>true),{status:403});
});

test('missing grants and translation bindings produce explicit blocked stages without generated fallback',async()=>{
  for(const mode of ['grants','translation']){const env=environment();if(mode==='grants')env.db.state.grants=[];
    const mission=mode==='translation'?{...input,missionRequest:{...input.missionRequest,searchScope:{...input.missionRequest.searchScope!,output:{mode:'translated' as const,language:'es' as const}}}}:input;
    const run=await env.service.submit(caller,randomUUID(),digest(mission),mission);assert.equal(run.status,'blocked');assert(run.stages.some(stage=>stage.status==='blocked'));assert.equal(run.result,undefined);assert.equal(env.calls,0);assert.equal(env.generations.length,0);assert.match(run.blockers.join(' '),mode==='grants'?/grant/:/AnyToSpeech/);
  }
});

test('unknown effects require exact-task approval and never dispatch through existing adapters',async()=>{
  const env=environment();env.db.state.tools[0].effect='unknown';
  // A separate read grant allows planning; the selected unknown-effect tool still requires approval.
  const readTool={...env.db.state.tools[0],id:'another-read-tool',effect:'read' as const};env.db.state.tools.push(readTool);env.db.state.grants.push({...env.db.state.grants[0],toolId:readTool.id});
  const run=await env.service.submit(caller,randomUUID(),'approved-transport-not-approved-task',input);assert.equal(run.status,'blocked');assert.match(run.blockers.join(' '),/explicit administrator approval/);assert.equal(env.calls,0);assert.equal(env.db.state.tasks.at(-1)!.writeApproval,null);
});

test('revoked grants immediately before dispatch block the request and preserve diagnostics',async()=>{
  let env:ReturnType<typeof environment>;env=environment({dispatch:async()=>{env.db.state.grants[0].enabled=false;}});
  const run=await env.service.submit(caller,randomUUID(),'revoked-grant',input);assert.equal(run.status,'blocked');assert.equal(env.calls,0);assert(run.blockers.some(message=>/grant|permissions/.test(message)));
});

test('mandatory learning failure blocks AxiomForge and provider execution',async()=>{
  const env=environment();env.db.learning.fail();const run=await env.service.submit(caller,randomUUID(),'failed-learning',input);assert.equal(run.status,'blocked');assert.equal(env.calls,0);assert.equal(env.generations.length,0);assert.match(run.blockers.join(' '),/learning/i);
});

test('a planner can report missing collection tools without inventing a task',async()=>{
  const env=environment({phase:phase=>phase==='plan'?{tasks:[],gaps:['The selected source is unavailable.'],blockers:['No authorized tool can cover this source requirement.']}:undefined});
  const run=await env.service.submit(caller,randomUUID(),'no-valid-plan',input);assert.equal(run.status,'blocked');assert.equal(env.calls,0);assert.equal(env.db.state.conductorRuns![0].taskIds.length,0);assert.match(run.blockers.join(' '),/No authorized tool/);
});

test('invented assignments and malformed tool arguments enter the responsible agent’s Failure learning',async()=>{
  const planner=environment({phase:phase=>phase==='plan'?{tasks:[{agentId:'invented-agent',toolId:'invented-tool',task:'Collect the requested scoped records.',sources:['web']}],gaps:[],blockers:[]}:undefined});assert.equal((await planner.service.submit(caller,randomUUID(),'bad-assignment',input)).status,'blocked');assert.equal(planner.calls,0);assert(planner.db.learning.entries.some(entry=>entry.agentId==='a1'&&entry.outcome==='failure'));
  const specialist=environment({phase:phase=>phase==='arguments'?{arguments:{unexpected:true}}:undefined});assert.equal((await specialist.service.submit(caller,randomUUID(),'bad-arguments',input)).status,'blocked');assert.equal(specialist.calls,0);assert(specialist.db.learning.entries.some(entry=>entry.agentId==='agent-1'&&entry.outcome==='failure'));
});

test('a timed-out generation is indeterminate and never restarted by submit or polling',async()=>{
  const env=environment({phase:phase=>{if(phase==='plan')throw new RuntimeFailure('timeout','Controlled ambiguous upstream generation.',504);}});const id=randomUUID();const run=await env.service.submit(caller,id,'timeout',input);assert.equal(run.status,'indeterminate');const count=env.generations.length;await env.service.status(caller,run.id);await env.service.submit(caller,id,'timeout',input);assert.equal(env.generations.length,count);assert.equal(env.calls,0);
});

test('input source text and successful account metadata cannot substitute for actual collected evidence',async()=>{
  const env=environment({output:{credits:100,status:'connected'}});const run=await env.service.submit(caller,randomUUID(),'not-evidence',input);assert.equal(run.status,'blocked');assert.equal(run.result,undefined);assert.equal(env.calls,1);assert(env.db.learning.entries.some(entry=>entry.agentId==='a6'&&entry.outcome==='failure'));
});

test('requested publication dates, selected features and QA failures block completion',async()=>{
  const dateEnv=environment();const dated={...input,missionRequest:{...input.missionRequest,searchScope:{...input.missionRequest.searchScope!,start:'2026-09-22T00:00:00Z'}}};assert.equal((await dateEnv.service.submit(caller,randomUUID(),'old-publication',dated)).status,'blocked');
  const featureEnv=environment({phase:(phase,payload:any)=>phase==='consolidate'?{summary:'Incorrect scope',sections:[{feature:'risk',title:'Risk',content:source.text,evidenceIds:payload.evidence.map((item:any)=>item.id)}],gaps:[]}:undefined});assert.equal((await featureEnv.service.submit(caller,randomUUID(),'disabled-feature',input)).status,'blocked');
  const qaEnv=environment({phase:(phase,payload:any)=>phase==='qa'?{passed:false,issues:['The result needs substantive revision.'],evidenceIds:payload.result.evidence.map((item:any)=>item.id)}:undefined});const run=await qaEnv.service.submit(caller,randomUUID(),'qa-failure',input);assert.equal(run.status,'blocked');assert.equal(run.result?.qa.status,'failed');assert(qaEnv.db.learning.entries.some(entry=>entry.agentId==='a11'&&entry.outcome==='failure'));assert(!runSchema.safeParse({...run,status:'completed'}).success);
});

test('per-run definitions affect task fingerprints without overwriting saved skills and defaults',async()=>{
  const env=environment();const run=await env.service.submit(caller,randomUUID(),'configuration-scope',input);const config=runConfiguration(env.db.state,'agent-1',run.id);assert(config.runArtifacts);assert.equal(env.db.state.agents[0].configuration.runArtifacts,undefined);assert.deepEqual((runConfiguration(env.db.state,'a1',run.id).resolvedSkills as {id:string}[]).map(skill=>skill.id),['refract']);
});

test('the shared middleware and signature path policy excludes adjacent or encoded routes',()=>{
  assert(isConductorMachineRoute('/api/conductor'));
  for(const path of ['/api/conductor/status','/api/conductor-extra','/api/runtime','/api/conductor/','/api/%63onductor','/API/conductor'])assert.equal(isConductorMachineRoute(path),false);
});

test('native storage accepts verified machine scope without a browser session and isolates learning reads',async()=>{
  const originalFetch=globalThis.fetch;const previous={TEABLE_API_URL:process.env.TEABLE_API_URL,TEABLE_APP_TOKEN:process.env.TEABLE_APP_TOKEN};let reads=0;const env=environment();
  Object.assign(process.env,{TEABLE_API_URL:'https://teable.example.invalid',TEABLE_APP_TOKEN:'controlled-native-token'});
  globalThis.fetch=async(_url,init)=>{assert.equal(init?.method,'POST');const body=JSON.parse(String(init?.body));assert.equal(typeof body.sql,'string','Read-only capabilities and learning cannot write records');reads++;return Response.json({rows:body.sql.includes('SELECT "State"')?[{State:JSON.stringify(env.db.rows[0])}]:[]});};
  try{
    const nativeStore=createDurableStore(teableJournal);const handler=createConductorHandler(createConductorService({store:nativeStore,clients:env.clients,adapters:env.adapters}),()=>publicKey);
    assert.equal((await handler(signed({protocol:PROTOCOL,requestId:randomUUID(),action:'capabilities'}))).status,200);assert.equal(reads,1);assert.equal(machineCaller(),undefined);
    await withConductorScope(caller,async()=>{
      assert.throws(()=>allowMachineLearningRead('a3'),{status:403});
      await withAgentLearningScope('a3',async()=>{assert.deepEqual(await readLearningPage('a3','success'),[]);await assert.rejects(()=>readLearningPage('a6','failure'),{status:403});});
      await withAgentLearningScope('a1',async()=>assert.deepEqual(await readLearningPage('a6','failure'),[]));
    });
    await Promise.all(['a3','a6'].map(id=>withConductorScope(caller,()=>withAgentLearningScope(id,async()=>{await new Promise(resolve=>setImmediate(resolve));assert(allowMachineLearningRead(id));assert.throws(()=>allowMachineLearningRead(id==='a3'?'a6':'a3'),{status:403});}))));
    assert.equal(machineCaller(),undefined);assert.equal(reads,3);
  }finally{globalThis.fetch=originalFetch;for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test('TraceGrid administrators can inspect machine mission diagnostics without changing caller ownership',async()=>{
  const env=environment();env.db.state.grants=[];const run=await env.service.submit(caller,randomUUID(),'blocked-record',input);const registry=await env.db.store.registry(administrator);assert.equal(registry.conductorRuns?.[0].id,run.id);assert(registry.missions.some(item=>item.id===run.id));assert.deepEqual(env.db.state.missions.find(item=>item.id===run.id)?.authorizedSubjects,[caller.subject]);
});
