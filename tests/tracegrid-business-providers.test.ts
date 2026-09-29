import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { providerApiTools, providerDefinition, selectProviderTools, directProviderAuth, keylessProvider } from '../lib/tracegrid/provider-catalog';
import { BRIGHT_DATA_GROUPS, connectSafelySearchTool } from '../lib/tracegrid/business-provider-contracts';
import { createAdapters } from '../lib/tracegrid/runtime/adapters';
import { createDirectProviderTransport } from '../lib/tracegrid/runtime/direct-provider-transport';
import { authenticatedMcpUrl } from '../lib/tracegrid/runtime/provider-query-auth';
import { createSafeTransport } from '../lib/tracegrid/runtime/network';
import { compileInputContract, digest, validateArguments } from '../lib/tracegrid/runtime/validation';
import { validDirectApiRequest } from '../lib/tracegrid/runtime/direct-provider-policy';
import { missionCapabilityConnection } from '../lib/tracegrid/mission-capabilities';
import { missionToolContainmentViolation } from '../lib/tracegrid/governance/mission-tool-containment';
import { planningCatalog } from '../lib/tracegrid/conductor/service';
import { validGrant } from '../lib/tracegrid/conductor/store';
import { renderableMcpTools } from '../lib/tracegrid/tool-map';
import { createProviderSetup } from '../lib/tracegrid/runtime/provider-setup';
import { sanitize } from '../lib/tracegrid/runtime/sanitize';
import type { Connection, ToolDefinition } from '../lib/tracegrid/runtime/contracts';
import { seedCommit } from './storage-fixtures';
import { administrator } from './runtime-fixtures';
import { planEnvironment, beginReview, toReview, acceptReview, ownerCaller } from './plan-review-fixtures';

const secret = 'controlled-business-key';
const connection = (id: string): Connection => {
  const p=providerDefinition(id)!;
  return {id:`test-${id}`,providerId:id,name:p.name,kind:p.kind,transport:p.kind==='api'?'https-json':'streamable-http',endpoint:p.endpoint,enabled:true,revision:1,health:'Connected',lastCheckedAt:new Date().toISOString(),error:null,credential:{kind:'worker',alias:`test-${id}`,audience:p.endpoint,provider:id}};
};
function tool(id:string,name:string):ToolDefinition {
  const declared=providerApiTools(id).find(item=>item.remoteName===name)!;assert.ok(declared,name);
  return {...declared,id:`test-${id}-${name}`,connectionId:connection(id).id,connectionRevision:1,available:true,source:'registered-api',schemaDigest:digest(declared.inputSchema)};
}
const permit=()=>({signal:AbortSignal.timeout(10000),beforeDispatch:async()=>{}});
const candidate=(remoteName:string): Pick<ToolDefinition,'remoteName'|'title'|'effect'|'approvedForHarmlessTest'|'available'>=>({remoteName,title:remoteName,effect:'unknown' as const,approvedForHarmlessTest:false,available:true});

test('separate API and MCP credentials, public access, hosted transports and LocalTry OAuth stay explicit',()=>{
  assert.equal(directProviderAuth('fuse-api')?.alias,'FUSE_AI_API_KEY');assert.equal(directProviderAuth('fuse-mcp'),undefined);
  assert.equal(directProviderAuth('connectsafely-api')?.alias,'CONNECT_SAFELY_API_KEY');assert.equal(directProviderAuth('connectsafely-mcp')?.alias,'CONNECT_SAFELY_MCP_API_KEY');
  assert.equal(keylessProvider('valueaddvc-mcp'),true);assert.equal(directProviderAuth('localtry-mcp'),undefined);
  assert.equal(providerDefinition('tavily-mcp')?.endpoint,'https://mcp.tavily.com/mcp');
  assert.deepEqual(providerDefinition('localtry-mcp')?.allowedRemoteNames,['run_social_research']);
});

test('all reviewed API schemas compile and distinguish stored reads, probes and mutations',()=>{
  assert.equal(providerApiTools('fuse-api').length,22);assert.equal(providerApiTools('connectsafely-api').length,12);
  for(const id of ['fuse-api','connectsafely-api'])for(const t of providerApiTools(id))compileInputContract(t.inputSchema);
  for(const name of ['startResearchRun','cancelResearchRun','enrichList','updateContact'])assert.equal(tool('fuse-api',name).effect,'write');
  assert.equal(tool('fuse-api','resolveContactByLinkedinUrl').effect,'read');
  assert.equal(tool('fuse-api','getMe').approvedForHarmlessTest,true);
  assert.equal(tool('connectsafely-api','list-linkedin-accounts').approvedForHarmlessTest,true);
  const update=tool('fuse-api','updateContact');assert.ok(missionToolContainmentViolation('worker',{providerId:'fuse-api',...update}));
  assert.equal(missionToolContainmentViolation('administrator',{providerId:'fuse-api',...update}),null);
});

test('FUSE search, contact and research arguments reject ambiguous scope, unknown fields and invalid bounds',()=>{
  const search=tool('fuse-api','searchProspects');validateArguments(search.inputSchema,{query:'Public company leadership',size:2});
  for(const args of [{},{query:'Leadership',filters:{full_name:'Name'}},{query:'Leadership',size:101},{query:'Leadership',api_key:secret}])assert.throws(()=>validateArguments(search.inputSchema,args));
  const update=tool('fuse-api','updateContact');assert.throws(()=>validateArguments(update.inputSchema,{contactId:'abc'}));
  validateArguments(update.inputSchema,{contactId:'abc',primaryEmail:'reader@example.org'});
  const enrich=tool('fuse-api','enrichList');for(const args of [{listId:'abc',mode:'email'},{listId:'abc',mode:'email',limit:101}])assert.throws(()=>validateArguments(enrich.inputSchema,args));
  validateArguments(enrich.inputSchema,{listId:'abc',mode:'email',contactIds:['def']});
});

test('current LinkedIn search filters are typed, bounded and cannot silently accept ignored filters',()=>{
  const people=tool('connectsafely-api','search-people');validateArguments(people.inputSchema,{keywords:'Public technology researcher',count:10,filters:{connectionDegree:['S'],openToVolunteer:true,locationId:'103644278'}});
  for(const filters of [{openToWork:true},{connectionDegree:['X']},{geoUrn:['103644278']}])assert.throws(()=>validateArguments(people.inputSchema,{keywords:'research',filters}));
  assert.throws(()=>validateArguments(tool('connectsafely-api','search-companies').inputSchema,{filters:{companyType:['PUBLIC_COMPANY']}}));
  assert.throws(()=>validateArguments(tool('connectsafely-api','search-groups').inputSchema,{filters:{memberCount:'large'}}));
  const posts=tool('connectsafely-api','search-posts-v2');validateArguments(posts.inputSchema,{keywords:'company news',count:10,filters:{datePosted:['past-24h'],sortBy:'date_posted'}});
  assert.throws(()=>validateArguments(posts.inputSchema,{keywords:'news',count:51}));
});

test('actual API adapter builds fixed FUSE paths, separates path IDs and preserves explicit failure without retry',async()=>{
  const calls:{url:string;init?:RequestInit}[]=[];
  const api=createAdapters({vault:{resolve:async()=>({headers:{Authorization:`Basic ${Buffer.from(`${secret}:`).toString('base64')}`},secretValues:[secret]}),assertManagedGrant:async()=>{}},allowedOrigins:[],providerCatalog:[],managedCall:async()=>({data:null,error:null}),transportFactory:(conn,headers)=>createDirectProviderTransport(conn,headers,[new URL(conn.endpoint).origin],()=>({close:async()=>{},fetch:async(url,init)=>{calls.push({url:String(url),init});return Response.json({data:{report:`Source ${secret}`}});}}))}).api;
  const result=await api.execute(connection('fuse-api'),tool('fuse-api','listResearchRunEvents'),{runId:'abc123',sinceSeq:3,limit:10},permit());
  assert.equal(calls[0].url,'https://api.tryfuse.ai/api/v1/business/research/runs/abc123/events?sinceSeq=3&limit=10');
  assert.equal(calls[0].init?.body,undefined);assert.doesNotMatch(JSON.stringify(sanitize(result.data,result.secretValues)),new RegExp(secret));
  await api.execute(connection('fuse-api'),tool('fuse-api','updateContact'),{contactId:'abc123',primaryPhone:'+1-202-555-0100'},permit());
  assert.deepEqual(JSON.parse(String(calls[1].init?.body)),{primaryPhone:'+1-202-555-0100'});
  await assert.rejects(()=>api.execute(connection('fuse-api'),tool('fuse-api','getResearchRun'),{runId:'../me'},permit()));
  await assert.rejects(()=>api.execute(connection('fuse-api'),tool('fuse-api','searchCompanies'),{query:secret},permit()));
  await assert.rejects(()=>api.execute(connection('fuse-api'),tool('fuse-api','searchCompanies'),{query:'research'},{...permit(),beforeDispatch:async()=>{throw Error('revoked');}}),/revoked/);
  assert.equal(calls.length,2);
  for(const status of [401,429,500]){let count=0;const failed=createAdapters({vault:{resolve:async()=>({headers:{Authorization:'Bearer controlled'},secretValues:[]}),assertManagedGrant:async()=>{}},allowedOrigins:[],providerCatalog:[],managedCall:async()=>({data:null,error:null}),transportFactory:()=>({close:async()=>{},fetch:async()=>{count++;return new Response(null,{status});}})}).api;await assert.rejects(()=>failed.execute(connection('connectsafely-api'),tool('connectsafely-api','search-people'),{keywords:'research'},permit()));assert.equal(count,1);}
});

test('query credentials are injected only at the exact reviewed MCP destination with fixed Bright Data groups',async()=>{
  for(const id of ['brightdata-mcp','connectsafely-mcp'] as const){const c=connection(id);let calls=0;
    const direct=createDirectProviderTransport(c,{Authorization:`Bearer ${secret}`},[new URL(c.endpoint).origin],(endpoint,_origins,headers,_ms,options)=>{
      assert.deepEqual(headers,{});assert.deepEqual(options?.mcpQueryAuth,{provider:id,key:secret});
      return {close:async()=>{},fetch:async(url,init)=>{calls++;assert.equal(String(url),endpoint);assert.equal(new Headers(init?.headers).get('authorization'),null);const outgoing=authenticatedMcpUrl(new URL(String(url)),init!.method!,options!.mcpQueryAuth!);assert.equal(outgoing.searchParams.get(id==='brightdata-mcp'?'token':'apiKey'),secret);if(id==='brightdata-mcp')assert.equal(outgoing.searchParams.get('groups'),BRIGHT_DATA_GROUPS);return Response.json({});}};
    });
    await direct.fetch(c.endpoint,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})});
    for(const url of [`${c.endpoint}?token=caller`,`${c.endpoint}?groups=browser`,`${c.endpoint}other`,'https://attacker.example/mcp'])await assert.rejects(()=>direct.fetch(url,{method:'POST',body:'{}'}));
    assert.equal(calls,1);assert.equal(JSON.stringify(c).includes(secret),false);
    for(const url of ['https://attacker.example/mcp',`${c.endpoint}?apiKey=caller`,`${c.endpoint}other`])assert.throws(()=>authenticatedMcpUrl(new URL(url),'POST',{provider:id,key:secret}));
    assert.throws(()=>createSafeTransport('https://attacker.example',['https://attacker.example'],{},1000,{mcpQueryAuth:{provider:id,key:secret}}));
  }
});

test('MCP selection excludes expansion, outbound and unrelated tools while keeping documented read capabilities',()=>{
  const bright=selectProviderTools('brightdata-mcp',['search_engine','web_data_linkedin_posts','web_data_yahoo_finance_business','web_data_github_repository_file','scraping_browser_click_ref','ask_brightdata_assistant','discover'].map(candidate));
  assert.equal(bright.length,4);assert.ok(bright.every(t=>t.effect==='read'&&!t.approvedForHarmlessTest));
  assert.equal(selectProviderTools('valueaddvc-mcp',['get_company','raise_radar','send_message'].map(candidate)).length,2);
  assert.equal(selectProviderTools('tavily-mcp',['tavily_search','tavily_research','send_email'].map(candidate)).length,2);
  for(const name of ['search_people','linkedin_search_posts_v2','get_company_details'])assert.equal(connectSafelySearchTool(name),true);
  for(const name of ['send_message','create_post','search_and_invite_people','delete_account','get_api_key'])assert.equal(connectSafelySearchTool(name),false);
  assert.deepEqual(selectProviderTools('connectsafely-mcp',['search_people','send_message'].map(candidate)).map(t=>t.remoteName),['search_people']);
  assert.equal(selectProviderTools('connectsafely-mcp',[candidate('search_posts_v2')])[0].effect,'read');
  assert.equal(sanitize('https://mcp.connectsafely.ai/?apiKey=encoded%2Bvalue'), 'https://mcp.connectsafely.ai/?apiKey=[redacted]');
});

test('wire policy rejects route changes, duplicate parameters and mutations outside reviewed contracts',()=>{
  assert.equal(validDirectApiRequest('fuse-api',new URL('https://api.tryfuse.ai/api/v1/business/research/runs/abc/events?limit=5'),'GET'),true);
  for(const [url,method,body]of [['https://api.tryfuse.ai/api/v1/business/campaigns','POST','{}'],['https://api.tryfuse.ai/api/v1/business/research/runs/abc/events?limit=5&limit=6','GET',undefined],['https://api.tryfuse.ai/api/v1/business/research/runs/abc?api_key=caller','GET',undefined]])assert.equal(validDirectApiRequest('fuse-api',new URL(url!),method!,body),false);
  assert.equal(validDirectApiRequest('connectsafely-api',new URL('https://api.connectsafely.ai/linkedin/messages'),'POST','{}'),false);
});

test('reviewed API operations join the mission map and catalog; unchecked, altered, revoked and probe tools do not',()=>{
  const state=seedCommit().state;state.connections=[connection('fuse-api'),connection('connectsafely-api')];state.tools=[tool('fuse-api','searchCompanies'),tool('fuse-api','getMe'),tool('connectsafely-api','search-people')];state.grants=[];
  state.agents=['a1','a2','a4','a5','a7'].map(id=>({id,name:id,role:'Research',enabled:true,missionIds:[],configuration:{}}));
  let map=renderableMcpTools(state);assert.equal(map.length,2);assert.ok(map.every(row=>row.agentIds.includes('a1')&&row.agentIds.includes('a2')));
  let catalog=planningCatalog(state,8,map);assert.equal(catalog.tools.length,2);assert.match(catalog.selectionRule,/reviewed API/);
  const search=state.tools[0];assert.equal(validGrant(state,'a2',search.id),true);
  state.grants.push({agentId:'a7',toolId:search.id,connectionId:search.connectionId,enabled:false,schemaDigest:search.schemaDigest,connectionRevision:1});assert.equal(validGrant(state,'a7',search.id),false);
  state.connections[0].health='Not configured';assert.equal(planningCatalog(state,8,renderableMcpTools(state)).tools.length,1);
  state.connections[0].health='Connected';const changed={...search,api:{...search.api!,path:'/api/v1/business/campaigns'}};assert.equal(missionCapabilityConnection(state.connections[0],changed),false);
  state.tools[0]=changed;map=renderableMcpTools(state);catalog=planningCatalog(state,8,map);assert.equal(catalog.tools.length,1);
});

test('API provider registration is explicit and idempotent, listing performs no setup or external operations',async()=>{
  const env=planEnvironment();const setup=createProviderSetup(env.store);const before=env.rows.length;
  await setup.list(administrator);assert.equal(env.rows.length,before);
  await assert.rejects(()=>setup.install('fuse-api',{...administrator,role:'user'}),{code:'permission_denied'});
  await setup.install('fuse-api',administrator);await setup.install('fuse-api',administrator);
  assert.equal(env.state.tools.filter(t=>t.connectionId==='provider_fuse-api').length,22);assert.equal(env.calls,0);
  assert.equal(env.state.connections.find(c=>c.providerId==='fuse-api')?.health,'Not configured');
});

test('reviewed API collection remains paused at owner acceptance and runs through normal mission grants afterwards',async()=>{
  const env=planEnvironment();const state=env.rows[0].state;const c=connection('fuse-api'),t=tool('fuse-api','searchProspects');state.connections=[c];state.tools=[t];state.grants=[];
  state.agents.push({id:'a7',name:'Entity Research',role:'Research',enabled:true,missionIds:[],configuration:{}});(env.learning.agentIds as string[]).push('a7');
  env.proposal.tasks=[{agentId:'a7',toolId:t.id,task:'Collect the public research report for assessment.',sources:['web']}];
  const id=await beginReview(env);const review=await toReview(env,id);assert.equal(review.execution,'plan-review');assert.equal(env.calls,0);assert.equal(env.state.conductorRuns?.find(r=>r.run.id===id)?.toolGrants?.length,0);
  await acceptReview(env,id);let view=await env.service.view(ownerCaller,id);for(let i=0;i<12&&view.execution==='ready'&&env.calls===0;i++)view=await env.service.advance(ownerCaller,id,randomUUID());
  assert.equal(env.calls,1,JSON.stringify(view.run.blockers));assert.ok(env.state.conductorRuns?.find(r=>r.run.id===id)?.toolGrants?.some(g=>g.toolId===t.id&&g.agentId==='a7'));
});
