import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema, isInitializeRequest, type Tool } from '@modelcontextprotocol/sdk/types.js';
import pressTools from './fixtures/pressranger-mcp-tools.json';
import { createAdapters } from '../lib/tracegrid/runtime/adapters';
import { authorizeTask, createAgentRuntime, taskApprovalDigest } from '../lib/tracegrid/runtime/engine';
import { compileInputContract, digest, toolIdentity, validateArguments } from '../lib/tracegrid/runtime/validation';
import { directProviderConnection } from '../lib/tracegrid/runtime/direct-provider-transport';
import { directProviderAuth, providerDefinition } from '../lib/tracegrid/provider-catalog';
import { providerCredentialStatus } from '../lib/tracegrid/provider-credential-status';
import { providerAccountTool } from '../lib/tracegrid/provider-account-tools';
import { customerRegistry } from '../lib/tracegrid/runtime/customer-view';
import { createProviderSetup } from '../lib/tracegrid/runtime/provider-setup';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import type { Connection, Identity, JsonObject, ToolDefinition } from '../lib/tracegrid/runtime/contracts';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { administrator, controlledStore, taskContext } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';
import { planEnvironment } from './plan-review-fixtures';

const worker:Identity={subject:'media-worker',email:'',role:'worker',taskId:'task-1',missionId:'mission-1'};
function connection(id='pressranger-mcp'):Connection {
 const p=providerDefinition(id)!;
 return {...taskContext().connection,id:`provider_${id}`,providerId:id,name:p.name,endpoint:p.endpoint,credential:{kind:'worker',alias:`provider_${id}`,audience:p.endpoint,provider:id}};
}
function pressTool(name:string,c=connection()):ToolDefinition {
 const raw=(pressTools as {name:string;title?:string;inputSchema:JsonObject}[]).find(item=>item.name===name)!;assert(raw,name);
 const inputSchema=raw.inputSchema as JsonObject;
 return {id:toolIdentity(c.id,name),connectionId:c.id,connectionRevision:1,remoteName:name,title:raw.title??name,inputSchema,schemaDigest:digest(inputSchema),effect:'unknown',approvedForHarmlessTest:false,source:'mcp-discovery',available:true};
}
function accountTool(c:Connection):ToolDefinition {
 const inputSchema:JsonObject={type:'object',properties:{action:{type:'string'}},additionalProperties:false};
 return {id:toolIdentity(c.id,'manage_credits'),connectionId:c.id,connectionRevision:1,remoteName:'manage_credits',title:'Provider credits and usage',inputSchema,schemaDigest:digest(inputSchema),effect:'read',approvedForHarmlessTest:false,source:'mcp-discovery',available:true,administratorOnly:true};
}
function contextFor(c:Connection,t:ToolDefinition,args:JsonObject={}) {
 const value=taskContext();value.connection=c;value.tool=t;value.mission.authorizedSubjects.push(worker.subject);
 Object.assign(value.task,{connectionId:c.id,toolId:t.id,arguments:args});
 Object.assign(value.grant!,{connectionId:c.id,toolId:t.id,schemaDigest:t.schemaDigest,connectionRevision:c.revision});return value;
}
async function fixture(tools:Tool[]) {
 const state={tools,accountRejected:false,credentialKinds:[] as string[],calls:[] as {name:string;arguments?:Record<string,unknown>}[],result:{status:'completed'} as Record<string,unknown>,onDiscovery:undefined as (()=>void)|undefined};
 const transports=new Map<string,StreamableHTTPServerTransport>(),servers:Server[]=[];
 const http=createServer(async(req,res)=>{try{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):undefined;
  let transport=transports.get(String(req.headers['mcp-session-id']??''));
  if(!transport&&isInitializeRequest(body)){
   const server=new Server({name:'Controlled media MCP',version:'1'},{capabilities:{tools:{}}});
   server.setRequestHandler(ListToolsRequestSchema,async()=>{state.onDiscovery?.();return {tools:state.tools};});
   server.setRequestHandler(CallToolRequestSchema,async(input)=>{state.calls.push(input.params);return {content:[{type:'text',text:JSON.stringify(state.result)}],structuredContent:state.result};});
   const created=new StreamableHTTPServerTransport({sessionIdGenerator:()=>randomUUID(),enableJsonResponse:true,onsessioninitialized:id=>transports.set(id,created)});transport=created;servers.push(server);await server.connect(created);
  }
  if(!transport){res.writeHead(404);res.end();return;}await transport.handleRequest(req,res,body);
 }catch{if(!res.headersSent)res.writeHead(500);res.end();}});
 http.listen(0,'127.0.0.1');await once(http,'listening');const address=http.address();assert(address&&typeof address!=='string');
 const endpoint=`http://127.0.0.1:${address.port}/mcp`;
 const adapters=createAdapters({vault:{resolve:async credential=>{state.credentialKinds.push(credential.kind);return {headers:{},secretValues:[]};},assertManagedGrant:async()=>{}},allowedOrigins:[],providerCatalog:[],managedCall:async()=>{throw Error('No managed call');},transportFactory:()=>({fetch:(_input,init)=>fetch(endpoint,{...init,redirect:'error'}),close:async()=>{}})});
 return {state,adapters,async close(){await Promise.all(servers.map(server=>server.close().catch(()=>{})));http.closeAllConnections();await new Promise<void>(resolve=>http.close(()=>resolve()));}};
}

test('Press Ranger resolves its verified MCP alias, flags a granted-but-unavailable key, and keeps an explicit access token',()=>{
 assert.equal(directProviderAuth('pressranger-mcp')?.alias,'PRESS_RANGER_API_KEY');
 const press=providerDefinition('pressranger-mcp')!;
 assert.equal(providerCredentialStatus(press,null,{grantedSecrets:['PRESS_RANGER_API_KEY'],availableSecrets:[]}).state,'runtime-unavailable');
 const c=connection('pressranger-mcp');c.credential={kind:'oauth',alias:c.id,audience:c.endpoint,hasAccessToken:true,encryptedToken:'controlled-encrypted-token'};
 assert.equal(directProviderConnection(c),c);
 assert.equal(providerCredentialStatus(press,c,{grantedSecrets:[],availableSecrets:[]}).state,'token-saved');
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

test('durable just-in-time grants never elevate a customer account tool, and provider installation stays explicit',async()=>{
 const initial=seedCommit(),c=connection('pressranger-mcp'),t=accountTool(c),context=contextFor(c,t,{action:'balance'});initial.state.connections=[c];initial.state.tools=[t];initial.state.grants=[];initial.state.tasks=[{...context.task,status:'queued'}];initial.state.missions[0].authorizedSubjects.push(worker.subject);
 const rows:Commit[]=[initial];const journal:Journal={head:async()=>structuredClone(rows.at(-1)!),append:async commit=>{rows.push(structuredClone(commit));},completions:async()=>[]};
 const store=createDurableStore(journal);assert(await store.ensureCallGrant(context.task.id,worker));assert.equal(rows.at(-1)!.state.grants.length,0);assert.equal(rows.length,1);
 const env=planEnvironment(),setup=createProviderSetup(env.store),before=env.rows.length;await setup.list(administrator);assert.equal(env.rows.length,before);
 await assert.rejects(()=>setup.install('pressranger-mcp',{...administrator,role:'user'}),{code:'permission_denied'});
 await setup.install('pressranger-mcp',administrator);await setup.install('pressranger-mcp',administrator);assert.equal(env.state.connections.filter(c=>c.providerId==='pressranger-mcp').length,1);assert.equal(env.state.connections.find(c=>c.providerId==='pressranger-mcp')?.health,'Not configured');assert.equal(env.calls,0);
});
