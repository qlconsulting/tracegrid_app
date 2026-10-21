import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { seedCommit } from './storage-fixtures';
import { controlledLearning } from './learning-fixtures';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { RuntimeFailure, type ToolAdapter } from '../lib/tracegrid/runtime/contracts';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { digest } from '../lib/tracegrid/runtime/validation';
import { createSourceRetrievalService } from '../lib/tracegrid/source-retrieval/service';
import { retrievePublicSource, RecoverableSourceError } from '../lib/tracegrid/source-retrieval/direct';
import { browserSourceResponseSchema, savedBrowserSourceResponseSchema, type SourceProvider } from '../lib/tracegrid/source-retrieval/contracts';
import { selectPublicReader, publicReadArguments, parseBrowserPage, extractPageHtml } from '../lib/tracegrid/source-retrieval/readers';
import { publicSourceUrl, inspectPublicSource, resolvePublicSource } from '../lib/tracegrid/source-retrieval/url';
import { PROTOCOL, sourceSchema } from '../lib/tracegrid/conductor/contracts';
import { traceGridCaller } from '../lib/tracegrid/conductor/auth';
import { administrator } from './runtime-fixtures';
import { projectedSource } from '../lib/tracegrid/source-retrieval/store';
import { readerFixture } from './source-reader-fixtures';
import { reviewedPublicPageRead,singlePageArguments } from '../lib/tracegrid/source-retrieval/public-read-contract';
import { authorizeTask } from '../lib/tracegrid/runtime/engine';
import { intakeCapabilityReview } from '../lib/tracegrid/intake/capabilities';
import { emptyMission } from '../lib/tracegrid/intelligence-types';
import { publicIntakeError,publicRetrievalNotice } from '../lib/tracegrid/intake/public-status';
import { methodKey, type LearningEntry } from '../lib/tracegrid/runtime/learning';
import reviewedFailures from './fixtures/public-reader-reviewed-failures.json';
import proxyCapableReaderSchema from './fixtures/rtrvr-public-reader-schema.json';
const caller=traceGridCaller(administrator);
const url='https://news.example.org/article';
const text='The city transit agency published a public report about ferry service in Seattle. The report describes planned maintenance and alternate routes for residents during September 2026.';
function environment(options:{direct?:typeof retrievePublicSource;fail?:SourceProvider[];timeout?:SourceProvider;revocation?:boolean;malformed?:unknown;realSelection?:boolean;invocationMs?:number;extraReaders?:boolean}={}) {
  const initial=seedCommit();initial.state.missions=[];initial.state.tasks=[];initial.state.agents=[{id:'a1',name:'Conductor',role:'Oversight',enabled:true,missionIds:[],configuration:{}},{id:'a3',name:'Collector',role:'Collection',enabled:true,missionIds:[],configuration:{}}];
  initial.state.connections=[];initial.state.tools=[];initial.state.grants=[];
  initial.state.approvedOrigins=['https://mcp.rtrvr.ai','https://api.notte.cc','https://mcp.search1api.com','https://mcp.customjs.space'];
  if(options.extraReaders)initial.state.toolAccess=[{scope:'search1api-mcp',agentId:'a3',enabled:true}];
  for(const provider of (options.extraReaders?['notte','rtrvr','search1api','customjs']:['notte','rtrvr']) as SourceProvider[]){const connectionId=`controlled-${provider}`;const inputSchema={type:'object',properties:{url:{type:'string'}},required:['url'],additionalProperties:false};
    initial.state.connections.push({id:connectionId,providerId:`${provider}-mcp`,name:`Controlled ${provider}`,kind:'mcp',transport:'streamable-http',endpoint:provider==='notte'?'https://api.notte.cc/mcp/':'https://mcp.rtrvr.ai/',enabled:true,revision:1,credential:{kind:'worker',alias:connectionId,audience:provider==='notte'?'https://api.notte.cc/mcp/':'https://mcp.rtrvr.ai/',provider:`${provider}-mcp`},health:'Connected',lastCheckedAt:new Date().toISOString(),error:null});
    initial.state.tools.push({id:`controlled-${provider}-reader`,connectionId,connectionRevision:1,remoteName:`controlled_${provider}_public_reader`,title:'Controlled single-page reader',inputSchema,schemaDigest:digest(inputSchema),effect:'read',approvedForHarmlessTest:false,available:true,source:'mcp-discovery'});
    initial.state.grants.push({agentId:'a3',connectionId,toolId:`controlled-${provider}-reader`,enabled:true,connectionRevision:1,schemaDigest:digest(inputSchema)});
  }
  const rows:Commit[]=[initial];const journal:Journal={async head(){return structuredClone(rows.at(-1)!);},async append(commit){if(commit.version!==rows.at(-1)!.version+1)throw Error('CAS');rows.push(structuredClone(commit));},async completions(id){return structuredClone(rows.flatMap(row=>row.completion&&(!id||row.completion.invocation.id===id)?[row.completion]:[]));}};
  const learning=controlledLearning(['a1','a3']);const store=createDurableStore(journal,learning);const calls:SourceProvider[]=[];
  const select:typeof selectPublicReader=(state,provider,address)=>{const tool=state.tools.find(item=>item.id===`controlled-${provider}-reader`);if(!tool)return 'Controlled reader is unavailable.';const connection=state.connections.find(item=>item.id===tool.connectionId)!;if(!state.grants.some(item=>item.toolId===tool.id&&item.enabled)||tool.effect!=='read')return 'Controlled reader is not authorized.';return {provider,agentId:'a3',connectionId:connection.id,toolId:tool.id,connectionRevision:connection.revision,schemaDigest:tool.schemaDigest,arguments:{url:address}};};
  const adapter:ToolAdapter={async check(){throw Error('No discovery operation should be requested by recovery.');},async execute(connection,_tool,args,permit){if(options.revocation)rows.at(-1)!.state.grants=[];await permit.beforeDispatch();const provider=connection.providerId!.replace(/-mcp$/,'') as SourceProvider;calls.push(provider);assert.equal(permit.learning?.deferred,'mission-execution','source recovery is intake and references no learning');assert.deepEqual(args,{url});if(options.timeout===provider)throw new RuntimeFailure('timeout','Controlled uncertain browser outcome',504);if(options.fail?.includes(provider))throw new RuntimeFailure('mcp_error','The MCP tool returned isError=true. The task was not successful.',502);return {data:options.malformed??{title:'Transit report',text,finalUrl:url,url}};}};
  const adapters={mcp:adapter,api:adapter,managed:adapter};
  const service=createSourceRetrievalService({store,adapters,direct:options.direct,select:options.realSelection?selectPublicReader:select,inspect:async(value)=>({url:value,resolvedUrl:value,status:403}),parse:(data,requested,final)=>parseBrowserPage(data,requested,final,async()=>{}),invocationMs:options.invocationMs});
  return {store,journal,learning,rows,calls,adapters,service,get state(){return rows.at(-1)!.state;}};
}
const retrieve=(env:ReturnType<typeof environment>,id=randomUUID(),hash='same-body')=>env.service.retrieve(caller,id,hash,url);

test('historical source recovery cannot hide the saved agent roster or rewrite its provider order',async()=>{
 const env=environment();const begun=await env.store.sourceBegin(caller,randomUUID(),'historical-read',url);
 const record=env.state.sourceRetrievals!.find(item=>item.id===begun.record.id)!;
 record.response.attempts=[{provider:'notte',status:'unavailable',detail:'Historical provider unavailable.'}];
 record.deadline=new Date(Date.now()-1000).toISOString();
 const before=digest(env.rows);const registry=await env.store.registry(administrator);
 assert.deepEqual(registry.agents,env.state.agents.map(({id,name,role})=>({id,name,role})));
 assert.equal(registry.sourceRetrievals?.[0].status,'indeterminate');
 assert.deepEqual(registry.sourceRetrievals?.[0].attempts,record.response.attempts);
 assert.equal(digest(env.rows),before);assert.equal(env.calls.length,0);
 assert.equal(browserSourceResponseSchema.safeParse(record.response).success,false);
 await assert.rejects(()=>env.store.sourceCheckpoint(caller,record.id,record.token,record.response,false));
 assert.equal(digest(env.rows),before);
});
test('historical display still rejects duplicate providers, invalid provenance and continued uncertain attempts',()=>{
 const env=environment();const attempt={provider:'notte' as const,status:'indeterminate' as const,connectionId:'c',toolId:'t',agentId:'a3',taskId:'task',invocationId:'invocation',startedAt:new Date().toISOString()};
 const response={protocol:PROTOCOL,requestId:randomUUID(),status:'indeterminate' as const,blockers:['Unconfirmed historical outcome'],attempts:[attempt]};
 assert.equal(savedBrowserSourceResponseSchema.safeParse(response).success,true);
 for(const attempts of [[{provider:'notte',status:'indeterminate'}],[{provider:'notte',status:'unavailable'},{provider:'notte',status:'unavailable'}],[attempt,{provider:'rtrvr',status:'unavailable'}]])assert.equal(savedBrowserSourceResponseSchema.safeParse({...response,attempts}).success,false);
 const record={id:'source-historical',caller,bodyDigest:'historical',url,token:randomUUID(),createdAt:new Date().toISOString(),deadline:new Date().toISOString(),settled:false,taskIds:[],agentIds:[],dispatchedTasks:[],response};
 assert.equal(projectedSource(env.state,record).attempts[0].invocationId,'invocation');
 const earlier={...record,response:{...response,protocol:'tracegrid-conductor-v0'}} as unknown as typeof record;
 assert.equal(projectedSource(env.state,earlier).protocol,PROTOCOL,'saved records with an earlier version tag project with the current one');
 assert.equal(env.calls.length,0);
});

test('a reviewed reader beyond the first 500 tools still retrieves one page after direct refusal',async()=>{
 const env=environment({realSelection:true,direct:async()=>{throw new RecoverableSourceError('Direct GET returned HTTP 403.');}});const {connection,tool}=readerFixture();
 env.state.connections=[connection];env.state.tools=[...Array.from({length:600},(_,i)=>({...tool,id:`unavailable-${i}`,available:false})),tool];env.state.grants=[];
 let calls=0;env.adapters.mcp.execute=async(_c,selected,args,permit)=>{assert.equal(selected.id,tool.id);assert.deepEqual(args,singlePageArguments(url));await permit.beforeDispatch();calls++;return {data:{title:'Transit report',text,finalUrl:url,url}};};
 const id=randomUUID(),result=await env.service.retrievePublic(caller,id,'large-catalog',url);
 assert.equal(result.status,'retrieved');assert.equal(result.direct?.status,'unreadable');assert.equal(result.source?.text,text);assert.equal(result.attempts[0].toolId,tool.id);assert.equal(calls,1);
 assert.equal(env.state.tools.length,601);assert.equal(env.state.conductorRuns?.length??0,0);
 assert.deepEqual(await env.service.retrievePublic(caller,id,'large-catalog',url),result);assert.equal(calls,1);
});

test('source recovery is intake: recorded failures neither block it nor are read, and its outcome waits for agent assignment',async()=>{
 for(const unknownAgent of [null,'a3','a1'] as const){
  const env=environment({realSelection:true});const {connection,tool}=readerFixture();env.state.connections=[connection];env.state.tools=[tool];env.state.grants=[];
  for(const entry of reviewedFailures){assert.equal(methodKey(entry.method),entry.key);env.learning.entries.push({...entry,outcome:'failure',missionId:'historical-source',taskId:'historical-task',runId:'historical-invocation',recordedAt:'2026-09-27T04:29:18.767Z',lesson:'Review the recorded condition before a new request.'} as LearningEntry);}
  if(unknownAgent){const earlier=env.learning.entries.find(e=>e.agentId===unknownAgent)!;const method={...earlier.method,approach:'Different unreviewed provider failure'};env.learning.entries.push({...earlier,method,key:methodKey(method),result:'Unknown new failure requiring a separate substantive repair.'});}
  let calls=0;env.adapters.mcp.execute=async(_c,_t,_args,permit)=>{await permit.beforeDispatch();calls++;assert.equal(permit.learning?.deferred,'mission-execution');return {data:{title:'Transit report',text,finalUrl:url,url}};};
  const saved=env.learning.entries.length;
  const result=await retrieve(env);
  assert.equal(result.status,'retrieved');assert.equal(calls,1);
  assert.deepEqual(env.learning.reads,[],'intake reads no learning');assert.equal(env.learning.entries.length,saved,'intake saves no learning');
  const invocation=env.state.invocations[0];assert.equal(invocation.learningReview?.deferred,'mission-execution');assert.equal(invocation.conductorReview,undefined);
  assert(env.state.pendingLearning?.some(entry=>entry.runId===invocation.id),'the recovery outcome waits for agent assignment');
  assert.equal(env.state.conductorRuns?.length??0,0);
 }
});

test('revoked endpoint approval prevents reader selection, reservation and dispatch',async()=>{
 const env=environment({realSelection:true});const {connection,tool}=readerFixture();env.state.connections=[connection];env.state.tools=[tool];env.state.grants=[];
 const selection=selectPublicReader(env.state,'rtrvr',url);assert.notEqual(typeof selection,'string');if(typeof selection==='string')return;
 const begun=await env.store.sourceBegin(caller,randomUUID(),'endpoint-check',url);env.state.approvedOrigins=[];
 assert.match(String(selectPublicReader(env.state,'rtrvr',url)),/not an approved HTTPS destination/);
 const before=digest(env.rows);await assert.rejects(()=>env.store.sourceTask(caller,begun.record.id,begun.record.token,selection),{code:'destination_blocked'});assert.equal(digest(env.rows),before);
 env.state.approvedOrigins=[new URL(connection.endpoint).origin];
 env.adapters.mcp.execute=async(_c,_t,_args,permit)=>{env.state.approvedOrigins=[];await permit.beforeDispatch();throw Error('Provider must not dispatch');};
 const result=await retrieve(env);assert.equal(result.status,'blocked');assert.equal(result.attempts[0].status,'unavailable');assert.equal(env.state.sourceRetrievals?.at(-1)?.dispatchedTasks.length,0);
});

test('source recovery uses existing exact grants, creates no qualified mission or collection evidence',async()=>{
 const env=environment();const grants=digest(env.state.grants);const result=await retrieve(env);assert.equal(result.status,'retrieved');assert.deepEqual(env.calls,['rtrvr']);assert.equal(result.source?.text,text);assert.equal(env.state.missions.length,0);assert.equal(env.state.conductorRuns?.length??0,0);assert.equal(digest(env.state.grants),grants);assert.equal(env.state.agents[1].missionIds.length,0);assert.equal((await env.journal.completions()).flatMap(item=>item.evidence).length,0);assert.equal((await env.journal.completions())[0].handoff.stage,'source-intake');assert.deepEqual(env.learning.reads,[],'intake source recovery reads no learning');
});
test('rtrvr confirmed failure is followed by exactly one Notte attempt',async()=>{
 const env=environment({fail:['rtrvr']});const result=await retrieve(env);assert.equal(result.status,'retrieved');assert.deepEqual(env.calls,['rtrvr','notte']);assert.deepEqual(result.attempts.map(item=>item.status),['failed','succeeded']);for(const attempt of result.attempts){assert(attempt.taskId&&attempt.invocationId&&attempt.agentId&&attempt.toolId&&attempt.connectionId&&attempt.startedAt&&attempt.finishedAt);}assert(browserSourceResponseSchema.safeParse(result).success);
});
test('final failure requires confirmed failures from the complete reader sequence',async()=>{
 const env=environment({fail:['rtrvr','notte','search1api','customjs'],extraReaders:true});const result=await retrieve(env);assert.equal(result.status,'failed');assert.deepEqual(env.calls,['rtrvr','notte','search1api','customjs']);assert.equal(result.source,undefined);
 const missing=environment({fail:['notte']});missing.state.grants=missing.state.grants.filter(item=>item.connectionId.includes('notte'));const blocked=await retrieve(missing);assert.equal(blocked.status,'blocked');assert.equal(blocked.attempts[0].provider,'rtrvr');assert.equal(blocked.attempts[0].status,'unavailable');assert.equal(blocked.attempts[0].invocationId,undefined);assert.deepEqual(missing.calls,['notte']);
});
test('missing grants and unsupported session tools stay unavailable without changing the registry',async()=>{
 const env=environment();env.state.grants=[];const before=digest([env.state.connections,env.state.tools,env.state.grants]);const result=await retrieve(env);assert.equal(result.status,'blocked');assert.deepEqual(result.attempts.map(item=>item.status),['unavailable','unavailable','unavailable','unavailable']);assert.equal(env.calls.length,0);assert.equal(env.state.invocations.length,0);assert.equal(digest([env.state.connections,env.state.tools,env.state.grants]),before);
 const liveContract={...env.state.tools[0],remoteName:'browser_scrape',inputSchema:{type:'object',properties:{browser_id:{type:'string'}},required:['browser_id']}};assert.equal(publicReadArguments('notte',liveContract,url),null);assert.match(selectPublicReader(env.state,'notte',url) as string,/no registered single-call/);
});
test('a public-page call grants the reader when the agent has no prior permission',async()=>{
 const env=environment();env.state.grants=[];const tool=env.state.tools.find(item=>item.id==='controlled-rtrvr-reader')!;
 tool.remoteName='cloud_scrape';tool.inputSchema={type:'object',properties:{urls:{type:'array'},timeoutMs:{type:'number'},settings:{type:'object'},response:{type:'object'}},required:['urls'],additionalProperties:false};tool.schemaDigest=digest(tool.inputSchema);
 const selection=selectPublicReader(env.state,'rtrvr',url);assert.equal(typeof selection,'object');
 if(typeof selection==='string')return;assert.equal(selection.agentId,'a3');
 const id=randomUUID();const begun=await env.store.sourceBegin(caller,id,'grant-body',url);
 await env.store.sourceTask(caller,begun.record.id,begun.record.token,selection);
 assert.equal(env.state.grants.length,1);assert.equal(env.state.grants[0].enabled,true);assert.equal(env.state.grants[0].agentId,'a3');assert.equal(env.state.grants[0].toolId,tool.id);
 env.state.grants[0].enabled=false;assert.match(selectPublicReader(env.state,'rtrvr',url) as string,/revoked/);
});
test('durable replay and concurrent requests never repeat calls; changed bytes and foreign callers conflict',async()=>{
 const env=environment();const id=randomUUID();const [a,b]=await Promise.all([retrieve(env,id),retrieve(env,id)]);assert.equal(a.status,'retrieved');assert(['retrieved','indeterminate'].includes(b.status));const before=digest(env.rows);assert.deepEqual(await retrieve(env,id),a);assert.equal(digest(env.rows),before);assert.equal(env.calls.length,1);await assert.rejects(()=>retrieve(env,id,'changed-body'),{status:409});await assert.rejects(()=>env.store.sourceRead({...caller,subject:'forged'},env.state.sourceRetrievals![0].id));
 const fresh=createDurableStore(env.journal,env.learning);assert.deepEqual(await fresh.sourceRead(caller,env.state.sourceRetrievals![0].id),a);
});
test('revocation at dispatch prevents the provider and is recorded as blocked rather than final unreadable',async()=>{
 const env=environment({revocation:true});const result=await retrieve(env);assert.equal(result.status,'blocked');assert.equal(env.calls.length,0);assert.equal(result.attempts[0].status,'unavailable');assert.equal(result.attempts[0].invocationId,undefined);assert.equal(env.state.invocations[0].status,'blocked');
});
test('uncertain rtrvr execution stops without Notte or replay',async()=>{
 const env=environment({timeout:'rtrvr'});const id=randomUUID();const result=await retrieve(env,id);assert.equal(result.status,'indeterminate');assert.deepEqual(env.calls,['rtrvr']);assert(result.attempts[0].invocationId);assert.equal(result.source,undefined);assert.deepEqual(await retrieve(env,id),result);assert.deepEqual(env.calls,['rtrvr']);
});
test('a settled provider success is recoverable after interruption before the retrieval checkpoint',async()=>{
 const env=environment();const original=env.store.sourceCheckpoint;env.store.sourceCheckpoint=async(...args)=>{if(args[3].status==='retrieved')throw new RuntimeFailure('audit_unavailable','Controlled checkpoint interruption',503);return original(...args);};const id=randomUUID();const result=await retrieve(env,id);assert.equal(result.status,'retrieved');const count=env.calls.length;assert.equal((await retrieve(env,id)).source?.text,text);assert.equal(env.calls.length,count);
});
test('a wrapper error after a durable failure does not hide that failure or stop confirmed fallback',async()=>{
 const env=environment({fail:['rtrvr']});const finish=env.store.finishInvocation;
 env.store.finishInvocation=async(...args)=>{await finish(...args);if(args[0].connectionId==='controlled-rtrvr')throw new Error('Interrupted after durable completion');};
 const result=await retrieve(env);assert.equal(result.status,'retrieved');assert.deepEqual(env.calls,['rtrvr','notte']);assert.equal(result.attempts[0].status,'failed');
});
test('checking settled uncertainty recovers committed failure without any provider replay',async()=>{
 const env=environment({fail:['rtrvr','notte','search1api','customjs'],extraReaders:true});await retrieve(env);
 const record=env.state.sourceRetrievals![0];record.response.status='indeterminate';const last=record.response.attempts.at(-1)!;last.status='indeterminate';delete last.finishedAt;record.response.blockers=['Unconfirmed wrapper outcome'];
 const before=digest(env.rows),calls=env.calls.length;const result=await env.store.sourceRead(caller,record.id);assert.equal(result.status,'blocked');assert.equal(result.attempts.at(-1)!.status,'failed');assert(result.attempts.at(-1)!.finishedAt);assert.equal(env.calls.length,calls);assert.equal(digest(env.rows),before);
 const invalid=structuredClone(record);invalid.response.attempts.at(-1)!.invocationId='not-this-invocation';assert.equal(projectedSource(env.state,invalid).status,'indeterminate');
});
test('an expired checkpoint recovers its active failed invocation but a live lease stays pending',async()=>{
 const env=environment({fail:['rtrvr','notte','search1api','customjs'],extraReaders:true});await retrieve(env);const record=env.state.sourceRetrievals![0];const last=record.response.attempts.pop()!;const tool=env.state.tools.find(item=>item.id===last.toolId)!;
 record.settled=false;record.response.status='indeterminate';record.activeTask={provider:last.provider,agentId:last.agentId!,connectionId:last.connectionId!,toolId:last.toolId!,taskId:last.taskId!,connectionRevision:1,schemaDigest:tool.schemaDigest,arguments:{url}};
 assert.equal((await env.store.sourceRead(caller,record.id)).status,'indeterminate');record.deadline=new Date(Date.now()-1000).toISOString();const before=digest(env.rows);const result=await env.store.sourceRead(caller,record.id);assert.equal(result.status,'blocked');assert.equal(result.attempts.at(-1)!.status,'failed');assert.equal(digest(env.rows),before);assert.equal(env.calls.length,4);
});

test('checking settled uncertainty recovers a completed source from durable provenance',async()=>{
 const env=environment();await retrieve(env);const record=env.state.sourceRetrievals![0];record.response.status='indeterminate';delete record.response.source;record.response.attempts[0].status='indeterminate';delete record.response.attempts[0].finishedAt;
 const before=digest(env.rows);const result=await env.store.sourceRead(caller,record.id);assert.equal(result.status,'retrieved');assert.equal(result.source?.text,text);assert.equal(env.calls.length,1);assert.equal(digest(env.rows),before);
});

test('expired reservations are indeterminate and cannot dispatch or restart',async()=>{
 const env=environment();const id=randomUUID();await env.store.sourceBegin(caller,id,'same-body',url);env.state.sourceRetrievals![0].deadline=new Date(Date.now()-1000).toISOString();const before=digest(env.rows);assert.equal((await retrieve(env,id)).status,'indeterminate');assert.equal(digest(env.rows),before);assert.equal(env.calls.length,0);
});
test('public URL guard rejects private/internal addresses, credentials, ports and URL tokens',async()=>{
 for(const value of ['http://news.example.org/a','https://127.0.0.1','https://[::1]','https://169.254.169.254/latest','https://10.1.1.1','https://site.internal','https://localhost.','https://user:pass@news.example.org','https://news.example.org:8443','https://news.example.org/?access_token=secret','https://news.example.org/?key=secret','https://news.example.org/?signature=secret'])assert.throws(()=>publicSourceUrl(value));
 await assert.rejects(()=>resolvePublicSource(new URL(url),async()=>[{address:'93.184.216.34',family:4},{address:'10.0.0.2',family:4}]),{code:'destination_blocked'});
 await assert.rejects(()=>resolvePublicSource(new URL(url),async()=>[{address:'::ffff:127.0.0.1',family:6}]),{code:'destination_blocked'});
});
test('redirects are checked before follow-up requests and a direct 403 is eligible for browser recovery',async()=>{
 const requests:string[]=[];const resolver=async()=>[{address:'93.184.216.34',family:4}];
 await assert.rejects(()=>inspectPublicSource(url,AbortSignal.timeout(1000),{resolver,transport:()=>({fetch:async(input)=>{requests.push(String(input));return new Response(null,{status:302,headers:{location:'https://127.0.0.1/private'}});},close:async()=>{}})}),{code:'destination_blocked'});assert.equal(requests.length,1);
 const result=await inspectPublicSource(url,AbortSignal.timeout(1000),{resolver,transport:()=>({fetch:async()=>new Response(null,{status:403}),close:async()=>{}})});assert.equal(result.status,403);assert.equal(result.resolvedUrl,url);
});
test('page recovery rejects snippets, generated answers, interstitials, oversized content and missing final URL',async()=>{
 for(const data of [{title:'Report',summary:text,finalUrl:url},{title:'Report',text,model:'generated',finalUrl:url},{title:'Just a moment',text,finalUrl:url},{title:'Report',text:'x'.repeat(10*1024*1024+1),finalUrl:url},{title:'Report',text},{title:'Report',text,finalUrl:'https://another.example.org/page'},{title:'Report',text,finalUrl:url,truncated:true}])await assert.rejects(()=>parseBrowserPage(data,url,url,async()=>{}));
 assert.throws(()=>extractPageHtml('<html><head><title>Metadata only</title><meta name="description" content="'+text+'"></head><body></body></html>'));
});
test('wire provenance rejects invented success and strict mission sources preserve browser retrieval',async()=>{
 const env=environment();const result=await retrieve(env);const source={...result.source,kind:'url',extractionMethod:'tracegrid-browser',inputPurpose:'source-material',browserRetrieval:{requestId:result.requestId,attempts:result.attempts}};assert.deepEqual(sourceSchema.parse(source),source);assert(!sourceSchema.safeParse({...source,browserRetrieval:undefined}).success);assert(!sourceSchema.safeParse({...source,unexpected:'instruction'}).success);
 assert(!browserSourceResponseSchema.safeParse({...result,attempts:[{provider:'notte',status:'succeeded'}]}).success);assert(!browserSourceResponseSchema.safeParse({...result,status:'failed',source:undefined}).success);assert(!browserSourceResponseSchema.safeParse({...result,attempts:[{...result.attempts[0],provider:'notte'}]}).success);
});
test('source retrieval accepts only a signed-in TraceGrid caller and never starts a mission',async()=>{
 const env=environment();const result=await retrieve(env);assert.equal(result.protocol,PROTOCOL);assert.equal(result.status,'retrieved');
 assert.equal(env.state.conductorRuns?.length??0,0);
 for(const foreign of [{...caller,appId:'app-elsewhere'},{...caller,subject:'app:elsewhere'}])await assert.rejects(()=>env.service.retrieve(foreign,randomUUID(),'other-body',url),{status:403});
 assert.equal(env.calls.length,1);
});

test('direct success needs no tools or grants and replays only the saved source',async()=>{
 let calls=0;const env=environment({direct:async()=>{calls++;return {name:'Report',text,url,resolvedUrl:url,retrievedAt:new Date().toISOString(),pageType:'article'};}});env.state.connections=[];env.state.tools=[];env.state.grants=[];
 const id=randomUUID();const result=await env.service.retrievePublic(caller,id,'direct',url);assert.equal(result.status,'retrieved');assert.equal(result.direct?.status,'retrieved');assert.deepEqual(result.attempts,[]);assert.equal(env.state.invocations.length,0);assert.equal(env.state.tasks.length,0);assert.deepEqual(await env.service.retrievePublic(caller,id,'direct',url),result);assert.equal(calls,1);
});
test('oversize and unsupported direct sources cannot dispatch browser recovery',async()=>{
 for(const status of [413,415]){const env=environment({direct:async()=>{throw new RuntimeFailure('invalid_arguments','Rejected direct source',status);}});const result=await env.service.retrievePublic(caller,randomUUID(),'reject',url);assert.equal(result.status,'blocked');assert.equal(result.direct?.status,'rejected');assert.deepEqual(result.attempts,[]);assert.equal(env.calls.length,0);assert.equal(env.state.invocations.length,0);}
});
test('confirmed direct unreadability permits governed recovery, uncertainty never repeats either path',async()=>{
 let calls=0;const env=environment({timeout:'rtrvr',direct:async()=>{calls++;throw new RecoverableSourceError('Unreadable shell');}});const id=randomUUID();const result=await env.service.retrievePublic(caller,id,'shell',url);assert.equal(result.status,'indeterminate');assert.deepEqual(env.calls,['rtrvr']);assert.equal(calls,1);assert.deepEqual(await env.service.retrievePublic(caller,id,'shell',url),result);assert.equal(calls,1);
});
test('the reviewed proxy-capable schema cannot inherit account routes or accept credentials',()=>{
 const {connection,tool}=readerFixture();const current={...tool,inputSchema:proxyCapableReaderSchema,schemaDigest:digest(proxyCapableReaderSchema)};
 assert.equal(current.schemaDigest,'5a3ea5587aeda0cffa3f781df7dae84eafb0b441c2122cf125e2f76c231c148e');
 const args=singlePageArguments(url);assert.deepEqual(args.settings,{proxyConfig:{mode:'none'},extractionConfig:{onlyTextContent:true}});
 assert(reviewedPublicPageRead(connection,current,args));assert(reviewedPublicPageRead(connection,tool,args));
 for(const settings of [{extractionConfig:{onlyTextContent:true}},{proxyConfig:{mode:'default'},extractionConfig:{onlyTextContent:true}},{proxyConfig:{mode:'custom',selectedProxyId:'saved-account-route'},extractionConfig:{onlyTextContent:true}},{proxyConfig:{mode:'none',customProxies:[]},extractionConfig:{onlyTextContent:true}}])assert.equal(reviewedPublicPageRead(connection,current,{...args,settings}),false);
 assert.equal(reviewedPublicPageRead(connection,current,{...args,authToken:'unapproved'}),false);
 const future={...current,inputSchema:{...proxyCapableReaderSchema,description:'Unreviewed contract'}};future.schemaDigest=digest(future.inputSchema);assert.equal(reviewedPublicPageRead(connection,future,args),false);
});
test('installed reader contracts are authorized only for exact source reads, never account actions',async()=>{
 for(const provider of ['rtrvr','search1api'] as const){const {connection,tool}=readerFixture(provider);const env=environment({realSelection:true});env.state.connections=[connection];env.state.tools=[tool];env.state.grants=[];env.state.agents.push({id:'a7',name:'Entity Research Agent',role:'Research',enabled:true,missionIds:[],configuration:{}});
 const selection=selectPublicReader(env.state,provider,url);assert.notEqual(typeof selection,'string',tool.schemaDigest);if(typeof selection==='string')continue;
 assert(reviewedPublicPageRead(connection,tool,selection.arguments));assert.equal(tool.effect,'unknown');
 for(const extra of [{webhooks:[]},{authToken:'unapproved'},{commands:[{action:'click'}]}])assert.equal(reviewedPublicPageRead(connection,tool,{...selection.arguments,...extra}),false);
 const changed={...tool,inputSchema:{...tool.inputSchema,description:'changed'}};changed.schemaDigest=digest(changed.inputSchema);assert.equal(reviewedPublicPageRead(connection,changed,selection.arguments),false);
 assert.equal(reviewedPublicPageRead({...connection,endpoint:'https://other.example.org'},tool,selection.arguments),false);
 if(provider==='rtrvr'){const begun=await env.store.sourceBegin(caller,randomUUID(),'reviewed',url);const taskId=await env.store.sourceTask(caller,begun.record.id,begun.record.token,selection);const actor={subject:caller.subject,email:'',role:'worker' as const,missionId:begun.record.id,taskId};const context=await env.store.loadTask(taskId,actor);assert(context);assert.doesNotThrow(()=>authorizeTask(context,actor));assert.throws(()=>authorizeTask({...context,task:{...context.task,purpose:'collection'}},actor),{code:'approval_required'});}
 }
});
test('the installed reader completes a real-shaped response and replays without additional dispatch',async()=>{
 const env=environment({realSelection:true});const {connection,tool}=readerFixture();env.state.connections=[connection];env.state.tools=[tool];env.state.grants=[];
 let calls=0;env.adapters.mcp.execute=async(_c,_t,args,permit)=>{await permit.beforeDispatch();calls++;assert.deepEqual(args,singlePageArguments(url));return {data:{content:[{type:'text',text:JSON.stringify({success:true,tabs:[{url,title:'Transit report',status:'success',content:text}]})}]},executedSchemaDigest:tool.schemaDigest};};
 const id=randomUUID();const result=await retrieve(env,id);assert.equal(result.status,'retrieved');assert.equal(result.source?.text,text);assert.equal(result.attempts[0].agentId,'a3');assert.deepEqual(await retrieve(env,id),result);assert.equal(calls,1);assert.equal((await env.journal.completions())[0].invocation.executedSchemaDigest,tool.schemaDigest);
 env.state.toolAccess=[{scope:'rtrvr-mcp',agentId:'a3',enabled:false}];assert.equal(typeof selectPublicReader(env.state,'rtrvr',url),'string');
});
test('reader envelopes reject access checks, wrong pages, truncation and multiple results',async()=>{
 const tab={url,title:'Transit report',status:'success',content:text};
 for(const data of [{success:true,tabs:[{...tab,title:'Access Denied'}]},{success:true,tabs:[{...tab,status:'error'}]},{success:true,tabs:[{...tab,url:'https://other.example.org'}]},{success:true,tabs:[tab],metadata:{outputTooLarge:true}},{success:true,tabs:[tab],metadata:{responseRef:'partial'}},{success:true,tabs:[tab,tab]}])await assert.rejects(()=>parseBrowserPage(data,url,url,async()=>{}));
 const html=`<html><head><title>Transit report</title></head><body><main><p>${text}</p></main></body></html>`;const envelope={content:[{type:'text',text:`HTML scraped successfully from ${url}. Length: ${html.length} characters.\n\n${html}`}]};
 assert.match((await parseBrowserPage(envelope,url,url,async()=>{},'customjs')).text,/ferry service/);await assert.rejects(()=>parseBrowserPage(envelope,url,url,async()=>{}));
});
test('all intake types use native capabilities without depending on the MCP catalog',()=>{
 const env=environment();const {connection,tool}=readerFixture();env.state.connections.push(connection);env.state.tools.push(tool);
 for(const kind of ['url','file','text'] as const){const mission={...structuredClone(emptyMission),contentSource:{kind,url,name:'Report',text}};const result=intakeCapabilityReview(env.state,mission);assert.equal(result.input,kind);assert.deepEqual(result.connections,[]);assert(result.nativeServices.includes('app-credit-source-review'));}
 assert.equal(env.state.tools.at(-1)?.effect,'unknown');assert.equal(env.calls.length,0);
});
test('website refusal and pre-dispatch learning blocks remain distinct in the intake notice',()=>{
 const notice=publicRetrievalNotice({status:'blocked',direct:{status:'unreadable',detail:'Direct GET returned HTTP 403.'},attempts:[{detail:'Review related failures and save a substantive revision addressing every failure key before running.'}]});
 assert.match(notice,/website restricted direct access/);assert.match(notice,/Automated recovery also stopped for review/);assert.match(notice,/link is retained/);
 assert.match(publicRetrievalNotice({status:'blocked',blockers:['This method has a documented failure. Change the procedure.']}),/earlier reader failure/);
 assert.doesNotMatch(publicRetrievalNotice({status:'indeterminate',blockers:['Review related failures and save a substantive revision']}),/stopped for review/);
});
test('public notices never echo provider names, HTML, JSON or internal exceptions',()=>{
 for(const detail of ['Notte rtrvr Teable {"stack":"raw"}','HTTP 403 <html>Access denied</html>','schema invalid at tools[0]']){const notice=publicRetrievalNotice({status:'blocked',blockers:[detail]});assert.doesNotMatch(notice,/Notte|rtrvr|Teable|<html>|stack|tools\[/i);assert.doesNotMatch(publicIntakeError(new Error(detail)),/Notte|rtrvr|Teable|<html>|stack|tools\[/i);}
});
