import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,writeFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {createRuntimeService} from '../lib/tracegrid/runtime/service';
import {createProviderSetup} from '../lib/tracegrid/runtime/provider-setup';
import {requireAdministrator} from '../lib/tracegrid/runtime/engine';
import {administrativeView,customerData,customerRegistry,approvalDetails,readableResult} from '../lib/tracegrid/runtime/customer-view';
import {createMissionHandlers} from '../lib/tracegrid/conductor/local-handler';
import {administrator,controlledStore} from './runtime-fixtures';
import {beginReview,planEnvironment,toReview,browserCommand} from './plan-review-fixtures';
import type {Identity,ToolAdapter} from '../lib/tracegrid/runtime/contracts';
const customer:Identity={subject:administrator.subject,email:'customer@example.com',role:'user'};
const adapter:ToolAdapter={async check(){throw Error('No provider check expected');},async execute(){throw Error('No dispatch expected');}};
function service(actor:Identity|null){const f=controlledStore();return {f,service:createRuntimeService({identity:{authenticate:async()=>actor},store:f.store,adapters:{mcp:adapter,api:adapter,managed:adapter},allowedOrigins:[]})};}

test('customers receive activity without the catalog and cannot change connections or grants',async()=>{
 const {f,service:runtime}=service(customer);const before=JSON.stringify(f.context);
 const view=await runtime.registry();assert.equal(view.agents.length,1);assert.equal(view.tasks.length,1);
 for(const key of ['connections','tools','grants','providerAccess'] as const)assert.deepEqual(view[key],[]);
 assert.equal(view.tasks[0].connectionId,'');assert.equal(view.tasks[0].toolId,'');
 for(const input of [{action:'check',connectionId:f.context.connection.id},{action:'delete-connection',connectionId:f.context.connection.id},{action:'grant',grant:{agentId:f.context.agent.id,connectionId:f.context.connection.id,toolId:f.context.tool.id,enabled:true}},{action:'configure-mcp',endpoint:'https://example.org/mcp',accessToken:'never-store-this'},{action:'set-tool-access',access:{scope:'provider:rtrvr',agentId:'a3',enabled:true}}])await assert.rejects(()=>runtime.command(input),{code:'permission_denied'});
 assert.equal(JSON.stringify(f.context),before);
 const setup=createProviderSetup({...f.store,approvedOrigins:async()=>[],approveOrigin:async()=>{throw Error('No mutation expected');}});
 await assert.rejects(()=>setup.list(customer),{code:'permission_denied'});await assert.rejects(()=>setup.install('pixeldrive-mcp',customer),{code:'permission_denied'});
 const admin=service(administrator);assert.equal((await admin.service.registry()).connections.length,1);
 assert.equal(administrativeView({...customer,role:'administrator'}),false);
});

test('actual runtime HTTP route returns a customer projection and rejects manual execution/configuration',async()=>{
 for(const actor of [customer,administrator,null]){
  const {service:runtime}=service(actor);let commands=0;
  const exports:Record<string,any>={};const full={ready:true,canConfigure:true,canExecute:true,storage:'Teable journal',authorizedEmail:administrator.email,dependencies:[]};
  const dependencies:Record<string,unknown>={
   '@/lib/tracegrid/runtime/identity-scope':{withIdentityScope:(fn:unknown)=>fn},
   '@/lib/tracegrid/runtime/bootstrap':{runtimeReadiness:async()=>full,runtimeService:{identity:runtime.identity,registry:runtime.registry,command:async()=>{commands++;return {};}}},
   '@/lib/tracegrid/runtime/customer-view':{administrativeView},
   '@/lib/tracegrid/runtime/engine':{requireAdministrator},
  };
  const require=(name:string)=>dependencies[name]??requireActual(name.replace('@/', '../'));
  const requireActual=(name:string)=>{if(name.endsWith('/service'))return {runtimeRequestSchema:{safeParse:()=>({success:true,data:{action:'execute'}})}};if(name.endsWith('/request-policy'))return {assertSameOriginBrowserRequest:()=>{}};if(name.endsWith('/contracts'))return {RuntimeFailure:Error};if(name.endsWith('/sanitize'))return {safeFailure:(error:any)=>({code:error.code,message:error.message}),sanitizeRuntimeResponse:(data:unknown)=>data};throw Error(name);};
  vm.runInNewContext(ts.transpileModule(readFileSync('app/api/runtime/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require,Response,Request,URL});
  const get=await exports.GET(new Request('https://test.example/api/runtime?view=registry'));const result=await get.json();
  if(!actor){assert.equal(get.status,401);continue;}
  assert.equal(get.status,200);assert.equal(result.readiness.canConfigure,actor===administrator);
  if(actor===customer){assert.equal(JSON.stringify(result).includes('Teable'),false);assert.equal(JSON.stringify(result).includes('tools.example.test'),false);assert.deepEqual(result.registry.connections,[]);}
  for(const action of ['execute','configure-mcp','grant']){const response=await exports.POST(new Request('https://test.example/api/runtime',{method:'POST',body:JSON.stringify({action})}));assert.equal(response.status,actor===administrator?200:403);}
  assert.equal(commands,actor===administrator?3:0);
 }
});

test('customer plan review hides wiring, retains the real digest and still accepts the current proposal',async()=>{
 const env=planEnvironment(),id=await beginReview(env),full=await toReview(env,id),before=JSON.stringify(full);
 const handlers=createMissionHandlers({authenticate:async()=>customer,store:env.store,service:env.service});
 const response=await handlers.GET(new Request(`https://tracegrid.example.org/api/missions?runId=${id}`));assert.equal(response.status,200);const view=await response.json();
 assert.equal(view.administrator,false);assert.deepEqual(view.assignments,[]);assert.deepEqual(view.planReview.toolBindings,[]);assert.equal(view.planReview.plan.tasks[0].toolId,'');assert.equal(view.run.agents.every((agent:any)=>!agent.artifacts&&agent.toolIds.length===0),true);
 assert.equal(view.planReview.digest,full.planReview!.digest);assert.equal(JSON.stringify(full),before);assert.equal(env.calls,0);
 const accepted=await handlers.POST(browserCommand({action:'accept-plan',runId:id,commandId:crypto.randomUUID(),revision:view.planReview.revision,digest:view.planReview.digest,accepted:true}));assert.equal(accepted.status,200);assert.equal((await accepted.json()).planReview.accepted.email,customer.email);assert.equal(env.calls,0);
 writeFileSync('/tmp/tracegrid-customer-view.json',JSON.stringify(view),{mode:0o600});
});

test('readable output and task approvals keep code, internal credentials and provider diagnostics out of customer views',()=>{
 const payload={content:[{type:'text',text:JSON.stringify({title:'Public source report',text:'The ferry schedule changed on Monday.',headers:{authorization:'never-show'},code:'alert(1)'})}],inputSchema:{secret:'never-show'}};
 assert.equal(readableResult(payload),'Public source report\n\nThe ferry schedule changed on Monday.');
 assert.equal(readableResult('const secret = "never-show";').includes('never-show'),false);
 const quotation={text:'The public article discusses Netlify and Teable.',sourceUrl:'https://example.org/article',connectionId:'private-connection'};
 assert.equal(customerData(quotation).text,quotation.text);assert.equal(customerData(quotation).connectionId,'');
 assert.equal(approvalDetails({query:'Public transport',limit:4}).requiresAdministrator,false);
 for(const args of [{code:'send()'},{input:{html:'<script>send()</script>'}},{url:'https://tools.example.org/mcp'},{token:'RTRVR_API_KEY'}])assert.equal(approvalDetails(args).requiresAdministrator,true);
 const fake={connections:[],tools:[],grants:[],agents:[],missions:[],tasks:[],invocations:[],evidence:[],handoffs:[]};assert.deepEqual(customerRegistry(fake).connections,[]);
});
