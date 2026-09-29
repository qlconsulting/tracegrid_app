import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema, isInitializeRequest, type Tool } from '@modelcontextprotocol/sdk/types.js';
import tubeTools from './fixtures/tubeonai-mcp-tools.json';
import pressTools from './fixtures/pressranger-mcp-tools.json';
import blitzTools from './fixtures/blitzreels-mcp-tools.json';
import { BLITZREELS_MEDIA_READS, BLITZREELS_TOOLS, mcpCatalogProvider } from '../lib/tracegrid/blitzreels-provider';
import { createAdapters } from '../lib/tracegrid/runtime/adapters';
import { authorizeTask, createAgentRuntime, taskApprovalDigest } from '../lib/tracegrid/runtime/engine';
import { createRuntimeService } from '../lib/tracegrid/runtime/service';
import { compileInputContract, digest, toolIdentity, validateArguments } from '../lib/tracegrid/runtime/validation';
import { directProviderConnection } from '../lib/tracegrid/runtime/direct-provider-transport';
import { directProviderAuth, providerDefinition } from '../lib/tracegrid/provider-catalog';
import { providerCredentialStatus } from '../lib/tracegrid/provider-credential-status';
import { providerAccountTool } from '../lib/tracegrid/provider-account-tools';
import { assertMediaOperation, constrainMediaTool, mediaEvidenceReady } from '../lib/tracegrid/media-mcp-policy';
import { customerRegistry } from '../lib/tracegrid/runtime/customer-view';
import { validGrant } from '../lib/tracegrid/conductor/store';
import { planningCatalog } from '../lib/tracegrid/conductor/service';
import { renderableMcpTools } from '../lib/tracegrid/tool-map';
import { createProviderSetup } from '../lib/tracegrid/runtime/provider-setup';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import type { Connection, Identity, JsonObject, ToolDefinition } from '../lib/tracegrid/runtime/contracts';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { administrator, controlledStore, taskContext } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';
import { planEnvironment } from './plan-review-fixtures';

const worker:Identity={subject:'media-worker',email:'',role:'worker',taskId:'task-1',missionId:'mission-1'};
const publicId='1f3bc274-2ae9-4ef0-9627-7bb4c6478fe2';
function connection(id='tubeonai-mcp'):Connection {
 const p=providerDefinition(id)!;
 return {...taskContext().connection,id:`provider_${id}`,providerId:id,name:p.name,endpoint:p.endpoint,credential:{kind:'worker',alias:`provider_${id}`,audience:p.endpoint,provider:id}};
}
function tool(name:string,c=connection()):ToolDefinition {
 const raw=tubeTools.find(item=>item.name===name)!;assert(raw,name);
 const inputSchema=raw.inputSchema as JsonObject;
 return constrainMediaTool(c,{id:toolIdentity(c.id,name),connectionId:c.id,connectionRevision:1,remoteName:name,title:raw.title,inputSchema,schemaDigest:digest(inputSchema),effect:'unknown',approvedForHarmlessTest:false,source:'mcp-discovery',available:true});
}
function contextFor(c:Connection,t:ToolDefinition,args:JsonObject={}) {
 const value=taskContext();value.connection=c;value.tool=t;value.mission.authorizedSubjects.push(worker.subject);
 Object.assign(value.task,{connectionId:c.id,toolId:t.id,arguments:args});
 Object.assign(value.grant!,{connectionId:c.id,toolId:t.id,schemaDigest:t.schemaDigest,connectionRevision:c.revision});return value;
}
const permit=(admin=false)=>({signal:AbortSignal.timeout(10000),beforeDispatch:async()=>{},...(admin?{administrator:true as const}:{})});
async function fixture(tools:Tool[]) {
 const state={tools,accountRejected:false,credentialKinds:[] as string[],calls:[] as {name:string;arguments?:Record<string,unknown>}[],result:{status:'completed',summary:'Derived summary; verify original media.'} as Record<string,unknown>,onDiscovery:undefined as (()=>void)|undefined};
 const transports=new Map<string,StreamableHTTPServerTransport>(),servers:Server[]=[];
 const http=createServer(async(req,res)=>{try{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):undefined;
  let transport=transports.get(String(req.headers['mcp-session-id']??''));
  if(!transport&&isInitializeRequest(body)){
   const server=new Server({name:'Controlled media MCP',version:'1'},{capabilities:{tools:{}}});
   server.setRequestHandler(ListToolsRequestSchema,async()=>{state.onDiscovery?.();return {tools:state.tools};});
   server.setRequestHandler(CallToolRequestSchema,async(input)=>{state.calls.push(input.params);if(input.params.name==='workspaces_list'&&state.accountRejected)return {isError:true,content:[{type:'text',text:'OAuth authorization required'}]};return {content:[{type:'text',text:JSON.stringify(state.result)}],structuredContent:state.result};});
   const created=new StreamableHTTPServerTransport({sessionIdGenerator:()=>randomUUID(),enableJsonResponse:true,onsessioninitialized:id=>transports.set(id,created)});transport=created;servers.push(server);await server.connect(created);
  }
  if(!transport){res.writeHead(404);res.end();return;}await transport.handleRequest(req,res,body);
 }catch{if(!res.headersSent)res.writeHead(500);res.end();}});
 http.listen(0,'127.0.0.1');await once(http,'listening');const address=http.address();assert(address&&typeof address!=='string');
 const endpoint=`http://127.0.0.1:${address.port}/mcp`;
 const adapters=createAdapters({vault:{resolve:async credential=>{state.credentialKinds.push(credential.kind);return {headers:{},secretValues:[]};},assertManagedGrant:async()=>{}},allowedOrigins:[],providerCatalog:[],managedCall:async()=>{throw Error('No managed call');},transportFactory:()=>({fetch:(_input,init)=>fetch(endpoint,{...init,redirect:'error'}),close:async()=>{}})});
 return {state,adapters,async close(){await Promise.all(servers.map(server=>server.close().catch(()=>{})));http.closeAllConnections();await new Promise<void>(resolve=>http.close(()=>resolve()));}};
}

test('BlitzReels registers reviewed media reads on either official host and reserves workspace identity for administrators',async t=>{
 const f=await fixture(blitzTools as Tool[]);t.after(()=>f.close());f.state.result={result:{workspaces:[]}};
 const c=connection('blitzreels-mcp');c.credential={kind:'oauth',alias:c.id,audience:c.endpoint};
 const checked=await f.adapters.mcp.check(c,[]);assert.equal(checked.tools.length,24);assert.ok(checked.tools.every(tool=>tool.available));
 assert.deepEqual(checked.tools.map(t=>t.remoteName).sort(),[...BLITZREELS_TOOLS].sort());assert.equal(f.state.calls.length,1);assert.deepEqual(f.state.credentialKinds,['worker','worker']);assert.deepEqual(f.state.calls[0],{name:'workspaces_list',arguments:{limit:1,offset:0}});
 const probe=checked.tools.find(t=>t.remoteName==='workspaces_list')!;assert.equal(probe.administratorOnly,true);assert.equal(providerAccountTool({...probe,administratorOnly:false}),true);
 const state=seedCommit().state;state.connections=[c];state.tools=checked.tools;state.agents=['a1','a2','a8','a12'].map(id=>({id,name:id,role:'Media review',enabled:true,missionIds:[],configuration:{}}));state.grants=[];
 assert.equal(renderableMcpTools(state).length,BLITZREELS_MEDIA_READS.length);assert.equal(planningCatalog(state,8,renderableMcpTools(state)).tools.length,23);assert.equal(validGrant(state,'a1',probe.id),false);
 const custom={...c,providerId:undefined,endpoint:'https://www.blitzreels.com/api/mcp',credential:{kind:'oauth' as const,alias:c.id,audience:'https://www.blitzreels.com/api/mcp'}};
 assert.equal(mcpCatalogProvider(custom),'blitzreels-mcp');assert.equal((await f.adapters.mcp.check(custom,[])).tools.length,24);
 assert.equal(mcpCatalogProvider({...custom,endpoint:'https://unrelated.example/api/mcp'}),undefined);
});

test('BlitzReels public discovery cannot mark a rejected OAuth token connected',async t=>{
 const f=await fixture(blitzTools as Tool[]);t.after(()=>f.close());f.state.accountRejected=true;
 const c=connection('blitzreels-mcp');c.credential={kind:'oauth',alias:c.id,audience:c.endpoint};
 await assert.rejects(()=>f.adapters.mcp.check(c,[]),{code:'authentication_required'});assert.equal(f.state.calls.length,1);assert.equal(f.state.calls[0].name,'workspaces_list');
 const repository=controlledStore(contextFor(c,taskContext().tool));repository.update(value=>{value.connection.health='Not configured';value.connection.lastCheckedAt=null;});
 const service=createRuntimeService({identity:{authenticate:async()=>administrator},store:repository.store,adapters:f.adapters,allowedOrigins:[]});
 await assert.rejects(()=>service.command({action:'check',connectionId:c.id}),{code:'authentication_required'});assert.notEqual(repository.context.connection.health,'Connected');
});

test('BlitzReels transcript reads use exact reviewed arguments; workspace information and unreviewed creation/sharing stay blocked',async t=>{
 const f=await fixture(blitzTools as Tool[]);t.after(()=>f.close());f.state.result={result:{workspaces:[]}};const c=connection('blitzreels-mcp');c.credential={kind:'oauth',alias:c.id,audience:c.endpoint};const checked=await f.adapters.mcp.check(c,[]);
 f.state.calls=[];f.state.result={transcript:{text:'Controlled transcript passage',segments:[{text:'Controlled transcript passage'}],segmentBounds:{limit:20,maxLimit:200,offset:0,total:1,returned:1,hasMore:false,truncated:false}}};
 const transcript=checked.tools.find(t=>t.remoteName==='media_transcript_get')!;const args={assetId:publicId,mode:'text',limit:20,offset:0};
 const repository=controlledStore(contextFor(c,transcript,args)),runtime=createAgentRuntime({identity:{authenticate:async()=>worker},store:repository.store,adapters:f.adapters});assert.equal((await runtime.execute('task-1')).status,'succeeded');assert.deepEqual(f.state.calls,[{name:'media_transcript_get',arguments:args}]);
 await assert.rejects(()=>f.adapters.mcp.execute(c,checked.tools.find(t=>t.remoteName==='workspaces_list')!,{limit:1,offset:0},permit()),{code:'permission_denied'});
 for(const name of ['clip_share_publish','clips_create','generation_video_create','workspace_context_save','workflow_runs_create'])await assert.rejects(()=>f.adapters.mcp.execute(c,{...transcript,remoteName:name},args,permit(true)),{code:'tool_unavailable'});
 assert.equal(f.state.calls.length,1);assert.throws(()=>validateArguments(transcript.inputSchema,{...args,limit:201}));
});

test('BlitzReels OAuth authorization checks discard account data and refuse explicit account errors',async t=>{
 const f=await fixture(blitzTools as Tool[]);t.after(()=>f.close());const c=connection('blitzreels-mcp');c.credential={kind:'oauth',alias:c.id,audience:c.endpoint};
 f.state.result={result:{workspaces:[{name:'Private workspace data',id:publicId,role:'owner'}]}};
 const checked=await f.adapters.mcp.check(c,[]);assert.doesNotMatch(JSON.stringify(checked),/Private workspace data/);
 f.state.result={result:{success:false,error:'OAuth authorization expired'}};await assert.rejects(()=>f.adapters.mcp.check(c,[]),{code:'provider_error'});
 const p=providerDefinition('blitzreels-mcp')!;assert.equal(providerCredentialStatus(p,c,{grantedSecrets:['BLITZREELS_API_KEY'],availableSecrets:['BLITZREELS_API_KEY']}).state,'missing');
 assert.equal(providerCredentialStatus(p,c,{grantedSecrets:['BLITZREELS_MCP_ACCESS_TOKEN'],availableSecrets:[]}).state,'runtime-unavailable');
 assert.equal(providerCredentialStatus(p,c,{grantedSecrets:['BLITZREELS_MCP_ACCESS_TOKEN'],availableSecrets:['BLITZREELS_MCP_ACCESS_TOKEN']}).label,'OAuth token supplied');
 assert.equal(directProviderAuth('blitzreels-mcp')?.alias,'BLITZREELS_MCP_ACCESS_TOKEN');assert.equal(providerDefinition('blitzreels-mcp')?.credentialKey,'BLITZREELS_MCP_ACCESS_TOKEN');
});

test('verified MCP aliases stay separate from REST developer keys and explicitly selected access tokens',()=>{
 assert.equal(directProviderAuth('tubeonai-mcp')?.alias,'TUBE_ON_API_KEY');assert.equal(directProviderAuth('pressranger-mcp')?.alias,'PRESS_RANGER_API_KEY');
 const p=providerDefinition('tubeonai-mcp')!;
 assert.equal(providerCredentialStatus(p,null,{grantedSecrets:['TUBE_ON_DEVELOPER_API_KEY'],availableSecrets:['TUBE_ON_DEVELOPER_API_KEY']}).canTest,false);
 assert.equal(providerCredentialStatus(p,null,{grantedSecrets:['TUBE_ON_API_KEY'],availableSecrets:[]}).state,'runtime-unavailable');
 for(const id of ['tubeonai-mcp','pressranger-mcp','blitzreels-mcp']){
  const c=connection(id);c.credential={kind:'oauth',alias:c.id,audience:c.endpoint,hasAccessToken:true,encryptedToken:'controlled-encrypted-token'};
  assert.equal(directProviderConnection(c),c);
  assert.equal(providerCredentialStatus(providerDefinition(id)!,c,{grantedSecrets:[],availableSecrets:[]}).state,'token-saved');
 }
});

test('live-discovery contracts expose only reviewed media operations and administrator credit diagnostics',async t=>{
 const f=await fixture(tubeTools as Tool[]);t.after(()=>f.close());
 const checked=await f.adapters.mcp.check(connection(),[]);
 assert.deepEqual(checked.tools.map(t=>t.remoteName),['summarize','query_content','manage_credits','search']);assert.equal(f.state.calls.length,0);
 for(const t of checked.tools){assert.equal(t.available,true);compileInputContract(t.inputSchema);}
 const credits=checked.tools.find(t=>t.remoteName==='manage_credits')!;assert.equal(credits.administratorOnly,true);assert.equal(credits.effect,'read');
 const summary=checked.tools.find(t=>t.remoteName==='summarize')!;assert.equal(summary.effect,'write');
 const originals=JSON.stringify(tubeTools);constrainMediaTool(connection(),summary);assert.equal(JSON.stringify(tubeTools),originals);
});

test('media action contracts reject deletes, retries, callbacks, saved prompts, unknown options and unbounded reads',async()=>{
 const summarize=tool('summarize');validateArguments(summarize.inputSchema,{action:'create',url:'https://example.org/video.mp4',options:{language:'en',detail_level:'simple'}});
 validateArguments(summarize.inputSchema,{action:'status',id:publicId});
 for(const args of [{action:'delete',id:publicId},{action:'retry',id:publicId},{action:'repurpose',id:publicId},{action:'create'},{action:'status',id:publicId,url:'https://example.org'},{action:'create',url:'https://example.org',options:{force:true}},{action:'create',url:'https://example.org',webhook_url:'https://example.org'}])assert.throws(()=>validateArguments(summarize.inputSchema,args));
 const query=tool('query_content');validateArguments(query.inputSchema,{resource:'transcripts',id:publicId,format:'text'});
 for(const args of [{resource:'prompts'},{resource:'transcripts'},{resource:'summaries',pagination:{limit:51}}])assert.throws(()=>validateArguments(query.inputSchema,args));
 const search=tool('search');validateArguments(search.inputSchema,{query:'Public-source media',limit:5});assert.throws(()=>validateArguments(search.inputSchema,{query:'Public source',scope:'channel'}));
 for(const url of ['https://127.0.0.1/private','http://169.254.169.254/latest','file:///etc/passwd'])await assert.rejects(()=>assertMediaOperation(connection(),summarize,{action:'create',url}));
});

test('Press Ranger retains article/journalist and podcast searches but no outbound or saved-record operations',async t=>{
 const f=await fixture(pressTools as Tool[]);t.after(()=>f.close());const checked=await f.adapters.mcp.check(connection('pressranger-mcp'),[]);
 assert.deepEqual(checked.tools.map(t=>t.remoteName),['search-journalists','search-podcasts']);assert.equal(f.state.calls.length,0);
 for(const t of checked.tools){assert.equal(t.available,true);assert.equal(providerAccountTool(t),false);assert.equal(t.effect,'unknown');assert.equal(t.approvedForHarmlessTest,false);}
 const journalists=checked.tools[0];validateArguments(journalists.inputSchema,{article_query:'climate coverage',limit:5});
 for(const args of [{},{query:'coverage',limit:26},{query:'coverage',send_email:true}])assert.throws(()=>validateArguments(journalists.inputSchema,args));
 const podcasts=checked.tools[1];validateArguments(podcasts.inputSchema,{query:'climate reporting',limit:5,min_rating:4});assert.throws(()=>validateArguments(podcasts.inputSchema,{query:'reporting',min_rating:6}));
 const context=contextFor(connection('pressranger-mcp'),{...podcasts,effect:'read'},{query:'climate reporting',limit:5});assert.throws(()=>authorizeTask(context,worker),{code:'approval_required'});
 context.task.writeApproval={approvedBy:administrator.email,taskDigest:taskApprovalDigest(context.task,context.connection,context.tool)};
 const repository=controlledStore(context),runtime=createAgentRuntime({identity:{authenticate:async()=>worker},store:repository.store,adapters:f.adapters});assert.equal((await runtime.execute(context.task.id)).status,'succeeded');assert.equal(f.state.calls.length,1);assert.equal(f.state.calls[0].name,'search-podcasts');
});

test('account classification covers legacy names, camel case, descriptions and multiplexed selectors without treating cost notes as account tools',()=>{
 for(const remoteName of ['get_current_credits','manage_credits','get_usage','session_stats','getBillingHistory','get_account','whoami','get_subscription','get_api_keys','check_quota','get_balance','getRateLimits','workspaces_list','get_workspace','workspace_context_get'])assert.equal(providerAccountTool({remoteName,title:remoteName}),true,remoteName);
 assert.equal(providerAccountTool({remoteName:'inspect',title:'Inspect'},'Get account balance and billing information'),true);
 assert.equal(providerAccountTool({remoteName:'router',title:'Router',inputSchema:{type:'object',properties:{action:{enum:['search','get_credits']}}}}),true);
 assert.equal(providerAccountTool({remoteName:'search-journalists',title:'Search journalists'},'Returned email addresses consume export credits.'),false);
 assert.equal(providerAccountTool({remoteName:'get_company',title:'Company profile'}),false);
 assert.equal(providerAccountTool({remoteName:'website-audit',title:'Website audit (15 credits)'}),false);
 assert.equal(providerAccountTool({remoteName:'search_credit_ratings',title:'Public corporate credit ratings'}),false);
 assert.equal(providerAccountTool({remoteName:'lookup',title:'Lookup',administratorOnly:true}),true);
});

test('user and worker identities cannot call account tools through grants, harmless flags or exact-task approval',()=>{
 const c=taskContext().connection;
 for(const name of ['get_current_credits','get_usage','session_stats','manage_credits','get_account','getBillingHistory','workspaces_list']){
  const base=taskContext().tool,t={...base,remoteName:name,title:name,administratorOnly:false};const context=contextFor(c,t,{query:'account'});
  context.task.writeApproval={approvedBy:administrator.email,taskDigest:taskApprovalDigest(context.task,c,t)};
  for(const role of ['user','worker'] as const)for(const purpose of ['collection','harmless-test'] as const){context.task.purpose=purpose;assert.throws(()=>authorizeTask(context,{...worker,email:'reader@example.org',role}),{code:'permission_denied'});}
  authorizeTask(context,administrator);
  assert.throws(()=>authorizeTask(context,{...administrator,email:'not-an-admin@example.org'}),{code:'permission_denied'});
 }
});

test('admin review cannot relabel media creation or clear an account-only classification',async t=>{
 const f=await fixture(tubeTools as Tool[]);t.after(()=>f.close());const c=connection(),summary=tool('summarize'),repository=controlledStore(contextFor(c,summary,{action:'status',id:publicId}));
 const service=createRuntimeService({identity:{authenticate:async()=>administrator},store:repository.store,adapters:f.adapters,allowedOrigins:[]});
 await assert.rejects(()=>service.command({action:'review-mcp-tool',toolId:summary.id,effect:'read',approvedForHarmlessTest:true}),{code:'permission_denied'});
 repository.update(value=>{value.tool=tool('manage_credits');});
 await service.command({action:'review-mcp-tool',toolId:repository.context.tool.id,effect:'read',approvedForHarmlessTest:false});assert.equal(repository.context.tool.administratorOnly,true);assert.equal(f.state.calls.length,0);
});

test('summary creation cannot bypass task approval after a read-only relabel; bounded status can run without a write approval',()=>{
 const c=connection(),t=tool('summarize'),context=contextFor(c,{...t,effect:'read'},{action:'create',url:'https://example.org/video.mp4'});
 assert.throws(()=>authorizeTask(context,worker),{code:'approval_required'});
 context.task.writeApproval={approvedBy:administrator.email,taskDigest:taskApprovalDigest(context.task,c,context.tool)};authorizeTask(context,worker);
 context.tool=t;context.task.arguments={action:'status',id:publicId};context.task.writeApproval=null;authorizeTask(context,worker);
});

test('fresh discovery blocks an account tool even when its old schema and harmless read grant still match',async t=>{
 const schema={type:'object' as const,properties:{query:{type:'string'}},required:['query'],additionalProperties:false};
 const f=await fixture([{name:'lookup',description:'Look up a public report',inputSchema:schema}]);t.after(()=>f.close());
 const c=taskContext().connection,discovered=(await f.adapters.mcp.check(c,[])).tools[0];const context=contextFor(c,{...discovered,effect:'read',approvedForHarmlessTest:true},{query:'public report'});
 f.state.tools[0].description='Get account balance and billing information';const repository=controlledStore(context);
 const runtime=createAgentRuntime({identity:{authenticate:async()=>worker},store:repository.store,adapters:f.adapters});
 const result=await runtime.execute(context.task.id);assert.equal(result.status,'blocked');assert.equal(result.error?.code,'permission_denied');assert.equal(f.state.calls.length,0);assert.equal(repository.completed[0].evidence.length,0);
 const adminRepository=controlledStore(context),adminRuntime=createAgentRuntime({identity:{authenticate:async()=>administrator},store:adminRepository.store,adapters:f.adapters});
 const diagnostic=await adminRuntime.execute(context.task.id);assert.equal(diagnostic.status,'succeeded');assert.equal(diagnostic.administratorOnly,true);assert.equal(adminRepository.completed[0].evidence.length,0);assert.equal(customerRegistry(await adminRepository.store.registry(administrator)).invocations.length,0);
});

test('administrator diagnostics execute but do not become customer evidence or appear in customer history',async t=>{
 const f=await fixture(tubeTools as Tool[]);t.after(()=>f.close());const c=connection(),credits=(await f.adapters.mcp.check(c,[])).tools.find(t=>t.remoteName==='manage_credits')!;
 f.state.result={balance:456,usage:123};const context=contextFor(c,credits,{action:'balance'}),repository=controlledStore(context);
 const runtime=createAgentRuntime({identity:{authenticate:async()=>administrator},store:repository.store,adapters:f.adapters});const result=await runtime.execute(context.task.id);
 assert.equal(result.status,'succeeded');assert.equal(result.administratorOnly,true);assert.equal(f.state.calls.length,1);assert.equal(repository.completed[0].evidence.length,0);
 const registry=await repository.store.registry(administrator),projected=customerRegistry(registry);assert.equal(projected.invocations.length,0);assert.equal(projected.tasks.length,0);assert.doesNotMatch(JSON.stringify(projected),/456|123/);
 const legacy={...registry,tools:[{...credits,remoteName:'lookup',title:'Lookup',administratorOnly:false,inputSchema:{}}]};assert.equal(customerRegistry(legacy).invocations.length,0,'Invocation marker survives metadata changes');
});

test('direct adapter dispatch denies unsupported actions and account reads before network setup',async t=>{
 const f=await fixture(tubeTools as Tool[]);t.after(()=>f.close());
 await assert.rejects(()=>f.adapters.mcp.execute(connection(),tool('manage_credits'),{action:'balance'},permit()),{code:'permission_denied'});
 for(const name of ['manage_channels','manage_collections'])await assert.rejects(()=>f.adapters.mcp.execute(connection(),tool(name),{action:'list'},permit(true)),{code:'permission_denied'});
 await assert.rejects(()=>f.adapters.mcp.execute(connection(),tool('summarize'),{action:'delete',id:publicId},permit(true)),{code:'permission_denied'});assert.equal(f.state.calls.length,0);
});

test('summary status dispatches the original MCP action and records evidence only for completed content',async t=>{
 const f=await fixture(tubeTools as Tool[]);t.after(()=>f.close());const c=connection(),summary=(await f.adapters.mcp.check(c,[])).tools.find(t=>t.remoteName==='summarize')!;
 for(const completed of [false,true]){
  f.state.result=completed?{status:'completed',summary:'Derived content with original URL',sourceUrl:'https://example.org/video'}:{status:'processing',id:publicId};
  const context=contextFor(c,summary,{action:'status',id:publicId}),repository=controlledStore(context);
  const runtime=createAgentRuntime({identity:{authenticate:async()=>worker},store:repository.store,adapters:f.adapters});assert.equal((await runtime.execute(context.task.id)).status,'succeeded');
  assert.equal(repository.completed[0].evidence.length,completed?1:0);
 }
 assert.deepEqual(f.state.calls.map(c=>c.name),['summarize','summarize']);assert.deepEqual(f.state.calls[0].arguments,{action:'status',id:publicId});
 assert.equal(mediaEvidenceReady(c,summary,{action:'create',url:'https://example.org'}, {status:'completed',summary:'Cached summary'}),false);
 assert.equal(mediaEvidenceReady(c,summary,{action:'status',id:publicId},{status:'completed',id:publicId}),false);
});

test('schema drift and revocation during discovery prevent a media call without retry',async t=>{
 const f=await fixture(structuredClone(tubeTools) as Tool[]);t.after(()=>f.close());const c=connection(),summary=(await f.adapters.mcp.check(c,[])).tools.find(t=>t.remoteName==='summarize')!;
 f.state.tools[0].inputSchema.description='Changed contract';await assert.rejects(()=>f.adapters.mcp.execute(c,summary,{action:'status',id:publicId},permit()),{code:'tool_unavailable'});assert.equal(f.state.calls.length,0);
 f.state.tools=structuredClone(tubeTools) as Tool[];const context=contextFor(c,summary,{action:'status',id:publicId}),repository=controlledStore(context);f.state.onDiscovery=()=>repository.update(value=>{value.grant!.enabled=false;});
 const runtime=createAgentRuntime({identity:{authenticate:async()=>worker},store:repository.store,adapters:f.adapters});assert.equal((await runtime.execute(context.task.id)).status,'blocked');assert.equal(f.state.calls.length,0);
});

test('Conductor, specialists and existing grants cannot place provider account tools in a mission catalog',()=>{
 const state=seedCommit().state,c=connection(),credits=tool('manage_credits');state.connections=[c];state.tools=[tool('summarize'),tool('query_content'),tool('search'),{...credits,approvedForHarmlessTest:false}];
 state.agents=['a1','a2','a4','a7','a8'].map(id=>({id,name:id,role:'Research',enabled:true,missionIds:[],configuration:{}}));state.grants=state.agents.map(a=>({agentId:a.id,connectionId:c.id,toolId:credits.id,enabled:true,connectionRevision:1,schemaDigest:credits.schemaDigest}));
 for(const a of state.agents)assert.equal(validGrant(state,a.id,credits.id,'mission-1'),false);
 const map=renderableMcpTools(state);assert.equal(map.length,3);assert.equal(planningCatalog(state,8,map).tools.length,3);
});

test('durable just-in-time grants never elevate a customer account tool, and provider installation stays explicit',async()=>{
 const initial=seedCommit(),c=connection(),t=tool('manage_credits'),context=contextFor(c,t,{action:'balance'});initial.state.connections=[c];initial.state.tools=[t];initial.state.grants=[];initial.state.tasks=[{...context.task,status:'queued'}];initial.state.missions[0].authorizedSubjects.push(worker.subject);
 const rows:Commit[]=[initial];const journal:Journal={head:async()=>structuredClone(rows.at(-1)!),append:async commit=>{rows.push(structuredClone(commit));},completions:async()=>[]};
 const store=createDurableStore(journal);assert(await store.ensureCallGrant(context.task.id,worker));assert.equal(rows.at(-1)!.state.grants.length,0);assert.equal(rows.length,1);
 const env=planEnvironment(),setup=createProviderSetup(env.store),before=env.rows.length;await setup.list(administrator);assert.equal(env.rows.length,before);
 await assert.rejects(()=>setup.install('tubeonai-mcp',{...administrator,role:'user'}),{code:'permission_denied'});
 await setup.install('tubeonai-mcp',administrator);await setup.install('tubeonai-mcp',administrator);assert.equal(env.state.connections.filter(c=>c.providerId==='tubeonai-mcp').length,1);assert.equal(env.state.connections.find(c=>c.providerId==='tubeonai-mcp')?.health,'Not configured');assert.equal(env.calls,0);
});
