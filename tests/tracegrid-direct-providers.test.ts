import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDirectProviderTransport, directProviderConnection } from '../lib/tracegrid/runtime/direct-provider-transport';
import { TeableCredentialVault } from '../lib/tracegrid/runtime/credentials';
import { classifyGrantedSecrets,directProvider,directProviderAuth,keylessProvider,providerDefinition,DIRECT_PROVIDER_SECRETS,providerApiTools,selectProviderTools,type ProviderId } from '../lib/tracegrid/provider-catalog';
import { createAdapters } from '../lib/tracegrid/runtime/adapters';
import { digest } from '../lib/tracegrid/runtime/validation';
import type { Connection } from '../lib/tracegrid/runtime/contracts';
const key='controlled-direct-secret';
const connection=(id:ProviderId):Connection=>{const provider=providerDefinition(id)!;return {id:`provider_${id}`,providerId:id,name:provider.name,kind:provider.kind,transport:provider.kind==='mcp'?'streamable-http':'https-json',endpoint:provider.endpoint,credential:{kind:'worker',alias:`provider_${id}`,audience:provider.endpoint,provider:id},enabled:true,revision:1,health:'Not configured',lastCheckedAt:null,error:null};};

const reviewedCall:Partial<Record<ProviderId,{path:string;method:string;body?:string}>>={
 'customjs-api':{path:'/html2pdf',method:'POST',body:JSON.stringify({input:{html:'<p>Controlled</p>'}})},
 'customjs-pages':{path:'/pages/api/page',method:'GET'},
 'paperguide-api':{path:'/v1/usage',method:'GET'},
 'rtrvr-api':{path:'/agent',method:'POST',body:JSON.stringify({input:'Read the controlled public page.'})},
 'sitebeacon-api':{path:'/api/agent/me',method:'GET'},
 'rival-ads-api':{path:'/api/v1/workspace',method:'GET'},
 'miromiro-api':{path:'/api/v1/brand',method:'GET'},
 'viralsky-api':{path:'/api/v1/credits',method:'GET'},
};
test('every keyed integration uses its direct destination and provider-specific header',async()=>{
 for(const id of Object.keys(DIRECT_PROVIDER_SECRETS) as ProviderId[]){const conn=connection(id),auth=directProviderAuth(id)!;const expected=auth.header==='Authorization'?id==='fuse-api'?`Basic ${Buffer.from(`${key}:`).toString('base64')}`:`Bearer ${key}`:key;const calls:{url:string;init?:RequestInit}[]=[];
 const transport=createDirectProviderTransport(conn,{[auth.header]:expected},[new URL(conn.endpoint).origin],(endpoint,origins,headers,_timeout,options)=>{assert.equal(endpoint,conn.endpoint);assert.deepEqual(origins,[new URL(conn.endpoint).origin]);if(id.startsWith('springer-')){assert.deepEqual(headers,{});assert.equal(options?.springerApiKey,key);}else if(id==='brightdata-mcp'||id==='connectsafely-mcp'){assert.deepEqual(headers,{});assert.deepEqual(options?.mcpQueryAuth,{provider:id,key});}else assert.deepEqual(headers,{[auth.header]:expected});return {close:async()=>{},fetch:async(url,init)=>{calls.push({url:String(url),init});return Response.json({ok:true});}};});
 const apiRequests: Record<string,{path:string;body?:unknown}>={'reap-api':{path:'/api/v1/automation/get-all-presets'},'fuse-api':{path:'/api/v1/business/me'},'connectsafely-api':{path:'/linkedin/accounts'},'google-fact-check-api':{path:'/v1alpha1/claims:search?query=claim'},'brave-search-api':{path:'/res/v1/web/search?q=NASA&count=1'},'keenable-api':{path:'/v1/search',body:{query:'Public research'}},'springer-meta-api':{path:'/meta/v2/json?q=year%3A2020&p=1'},'springer-openaccess-api':{path:'/openaccess/json?q=year%3A2020&p=1'},'customjs-api':{path:'/html2pdf',body:{input:{html:'<p>Controlled</p>'}}},'customjs-pages':{path:'/pages/api/page'},'paperguide-api':{path:'/v1/usage'},'miromiro-api':{path:'/api/v1/fonts?url=https%3A%2F%2Fexample.com'},'rtrvr-api':{path:'/agent',body:{input:'Read the approved page'}},'rival-ads-api':{path:'/api/v1/workspace'},'sitebeacon-api':{path:'/api/agent/me'},'viralsky-api':{path:'/api/v1/credits'}};
 const operation=apiRequests[id];const path=conn.kind==='mcp'?conn.endpoint:`${conn.endpoint}${operation.path}`;
 await transport.fetch(path,{method:conn.kind==='mcp'||operation?.body?'POST':'GET',body:conn.kind==='mcp'?JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{}}):operation.body?JSON.stringify(operation.body):undefined,headers:{authorization:'attacker','x-api-key':'attacker',cookie:'session=attacker','content-type':'application/json'}});
 assert.equal(calls.length,1);assert(!calls[0].url.includes('netlify'));assert(!String(calls[0].init?.body).includes(key));const headers=new Headers(calls[0].init?.headers);for(const name of ['authorization','x-api-key','cookie'])assert.equal(headers.get(name),null);
 }
 assert.equal(directProviderAuth('paperguide-mcp'),undefined);assert.deepEqual(directProviderAuth('notte-mcp'),{alias:'NOTTE_API_KEY',header:'Authorization'});
});

test('direct transport rejects endpoint changes, credential URLs and unreviewed CustomJS operations before dispatch',async()=>{
 let calls=0;const factory=()=>({close:async()=>{},fetch:async()=>{calls++;return Response.json({});}});const conn=connection('customjs-api');
 assert.throws(()=>createDirectProviderTransport({...conn,endpoint:'https://attacker.test'},{'x-api-key':key},[],factory),/registered endpoint/);
 const transport=createDirectProviderTransport(conn,{'x-api-key':key},[new URL(conn.endpoint).origin],factory);
 for(const url of ['https://attacker.test/html2pdf',`${conn.endpoint}/${key}`,`${conn.endpoint}/html2pdf?key=${key}`,`${conn.endpoint}/scraper`])await assert.rejects(()=>transport.fetch(url,{method:'POST',body:'{}'}));
 await assert.rejects(()=>transport.fetch(`${conn.endpoint}/ai-scraper`,{method:'POST',body:JSON.stringify({input:{goal:'test',credentials:{password:'invalid'}}})}),/reviewed provider operation/);
 const mcp=createDirectProviderTransport(connection('search1api-mcp'),{Authorization:`Bearer ${key}`},['https://mcp.search1api.com'],factory);
 await assert.rejects(()=>mcp.fetch('https://mcp.search1api.com/other',{method:'POST',body:'{}'}),/registered MCP/);assert.equal(calls,0);
});

test('vault verifies app grants and supplies direct headers with no worker signing key or fallback',async()=>{
 const saved={...process.env},original=globalThis.fetch;let granted=true;process.env.TEABLE_API_URL='https://teable.test';process.env.TEABLE_APP_TOKEN='controlled-platform-token';process.env.TEABLE_APP_ID='appbZgHbvZ5bQ0pmIeb';delete process.env.TRACEGRID_WORKER_SIGNING_KEY;
 globalThis.fetch=async()=>Response.json({grants:granted?Object.values(DIRECT_PROVIDER_SECRETS).map(alias=>({alias,credentialType:'secret'})):[]});
 try{const vault=new TeableCredentialVault();for(const id of Object.keys(DIRECT_PROVIDER_SECRETS) as ProviderId[]){const auth=directProviderAuth(id)!;process.env[auth.alias]=key;const resolved=await vault.resolve(connection(id).credential);assert.equal(resolved.headers[auth.header],auth.header==='Authorization'?id==='fuse-api'?`Basic ${Buffer.from(`${key}:`).toString('base64')}`:`Bearer ${key}`:key);assert.deepEqual(resolved.secretValues,id==='fuse-api'?[key,Buffer.from(`${key}:`).toString('base64')]:[key]);}granted=false;await assert.rejects(()=>vault.resolve(connection('search1api-mcp').credential),/not granted/);granted=true;delete process.env.SEARCH_ONE_API_KEY;await assert.rejects(()=>vault.resolve(connection('search1api-mcp').credential),/not available/);}finally{globalThis.fetch=original;for(const name of Object.keys(process.env))if(!(name in saved))delete process.env[name];Object.assign(process.env,saved);}
});

test('the vault lists only granted secret names, never values, and fails closed when grants cannot be read',async()=>{
 const saved={...process.env},original=globalThis.fetch;process.env.TEABLE_API_URL='https://teable.test';process.env.TEABLE_APP_TOKEN='controlled-platform-token';process.env.TEABLE_APP_ID='appbZgHbvZ5bQ0pmIeb';process.env.RTRVR_API_KEY=key;
 let body:unknown={grants:[{alias:'RTRVR_API_KEY',credentialType:'secret'},{alias:'NOTTE_API_KEY',credentialType:'secret'},{alias:'RTRVR_API_KEY',credentialType:'secret'},{alias:'GOOGLE_DRIVE',credentialType:'connection'}]};let ok=true;
 globalThis.fetch=async()=>ok?Response.json(body):new Response(null,{status:500});
 try{const vault=new TeableCredentialVault();const names=await vault.grantedSecretAliases();assert.deepEqual(names,['NOTTE_API_KEY','RTRVR_API_KEY']);assert(!JSON.stringify(names).includes(key));
  body={unexpected:true};await assert.rejects(()=>vault.grantedSecretAliases(),{code:'authentication_required'});
  ok=false;await assert.rejects(()=>vault.grantedSecretAliases(),{code:'authentication_required'});
 }finally{globalThis.fetch=original;for(const name of Object.keys(process.env))if(!(name in saved))delete process.env[name];Object.assign(process.env,saved);}
});

test('remaining provider keys use their exact app aliases and OAuth integrations stay separate',()=>{
 assert.deepEqual(directProviderAuth('narrateai-mcp'),{alias:'NARRATE_AI_API_KEY',header:'x-api-key'});
 assert.deepEqual(directProviderAuth('scrapecreators-mcp'),{alias:'SCRAPE_CREATORS_API_KEY',header:'x-api-key'});
 assert.deepEqual(directProviderAuth('anytospeech-mcp'),{alias:'ANY_TO_SPEECH_API_KEY',header:'Authorization'});
 assert.deepEqual(directProviderAuth('chooseflow-mcp'),{alias:'CHOOSE_FLOW_API_KEY',header:'Authorization'});
 assert.deepEqual(directProviderAuth('toughtongue-mcp'),{alias:'TOUGH_TOUNGE_API_KEY',header:'Authorization'});
 for(const id of ['miromiro-mcp','rtrvr-mcp','notte-mcp','rival-ads-mcp','tracetify-mcp'] as const){const saved=connection(id);assert.ok(directProviderAuth(id));assert.equal(directProviderConnection(saved),saved);}
 assert.equal(directProviderAuth('rival-ads-mcp')?.alias,'RIVAL_ADDS_API_KEY');assert.equal(directProviderAuth('sitebeacon-api')?.alias,'SIGHT_BEACON_API_KEY');
 for(const id of ['paperguide-mcp','localtry-mcp','fuse-mcp'] as const){const saved=connection(id);saved.credential={kind:'oauth',alias:saved.id,audience:saved.endpoint};assert.equal(directProviderAuth(id),undefined);assert.equal(directProviderConnection(saved),saved);}
});

test('saved Flow identity uses its explicit app grant without rewriting credentials or accepting a different endpoint',()=>{
 const saved=connection('chooseflow-mcp');saved.credential={kind:'oauth',alias:saved.id,audience:saved.endpoint};const snapshot=JSON.stringify(saved);
 const direct=directProviderConnection(saved);assert.equal(direct.id,saved.id);assert.equal(direct.revision,saved.revision);assert.equal(direct.endpoint,saved.endpoint);assert.equal(direct.credential.kind,'worker');assert.equal(JSON.stringify(saved),snapshot);
 assert.throws(()=>directProviderConnection({...saved,endpoint:'https://attacker.example/mcp'}),/registered endpoint/);
 assert.throws(()=>directProviderConnection({...saved,credential:{kind:'oauth',audience:saved.endpoint,alias:'another-connection'}}),/registered endpoint/);
});

test('API binary credential echoes are withheld and revoked approval prevents direct dispatch',async()=>{
 const conn=connection('customjs-api'),declared=providerApiTools('customjs-api').find(tool=>tool.remoteName==='screenshot')!;const tool={...declared,id:'controlled',connectionId:conn.id,connectionRevision:1,schemaDigest:digest(declared.inputSchema),source:'registered-api' as const,available:true};let calls=0;
 const adapters=createAdapters({vault:{resolve:async()=>({headers:{'x-api-key':key},secretValues:[key]}),assertManagedGrant:async()=>{}},allowedOrigins:[],providerCatalog:[],managedCall:async()=>({data:null,error:null}),transportFactory:()=>({close:async()=>{},fetch:async()=>{calls++;return new Response(`PNG ${key}`,{headers:{'content-type':'image/png'}});}})});
 await assert.rejects(()=>adapters.api.execute(conn,tool,{input:{url:'https://example.org'}},{signal:AbortSignal.timeout(1000),beforeDispatch:async()=>{throw new Error('Approval revoked');}}),/Approval revoked/);assert.equal(calls,0);
 await assert.rejects(()=>adapters.api.execute(conn,tool,{input:{url:'https://example.org'}},{signal:AbortSignal.timeout(1000),beforeDispatch:async()=>{}}),/withheld/);assert.equal(calls,1);
});

test('planned servers use their Teable secret in the documented header, or none on a public server',()=>{
 const expected:Record<string,{alias:string;header:string;optional?:true}>={
  'govinfo-mcp':{alias:'DATA_GOV_API_KEY',header:'x-api-key'},'legismcp':{alias:'DATA_GOV_API_KEY',header:'X-Congress-API-Key'},
  'perplexity-mcp':{alias:'PERPLEXITY_API_KEY',header:'Authorization'},'worldmonitor':{alias:'WORLDMONITOR_API_KEY',header:'X-WorldMonitor-Key'},
  'crawlbase-mcp':{alias:'CRAWLBASE_TOKEN',header:'Authorization'},'newzai':{alias:'NEWZAI_API_KEY',header:'Authorization'},
  'apify-business-mcp':{alias:'APIFY_TOKEN',header:'Authorization'},'pearch-mcp':{alias:'PEARCH_API_KEY',header:'Authorization'},
  'apollo-mcp':{alias:'APOLLO_API_KEY',header:'X-Api-Key'},'equibles-mcp':{alias:'EQUIBLES_API_KEY',header:'Authorization'},
  'exa-mcp':{alias:'EXA_API_KEY',header:'x-api-key',optional:true},'parallel-search-mcp':{alias:'PARALLEL_API_KEY',header:'Authorization',optional:true},'newsmcp':{alias:'NEWSMCP_API_KEY',header:'x-api-key',optional:true},
 };
 for(const [id,auth] of Object.entries(expected)){assert.deepEqual(directProviderAuth(id),auth,id);assert.equal(providerDefinition(id)?.credentialKey,auth.alias,id);}
 for(const id of ['worldbank-data360-mcp','pubmed-mcp','openlibrary-metadata-mcp','fbi-crime-mcp']){assert.equal(directProviderAuth(id),undefined,id);assert.equal(keylessProvider(id),true,id);assert.equal(directProvider(id),true,id);assert.equal(providerDefinition(id)?.credentialKey,null,id);}
 for(const id of ['reap-mcp']){assert.equal(directProviderAuth(id),undefined);assert.equal(keylessProvider(id),false);assert.equal(providerDefinition(id)?.credentialKey,null);}
 assert.equal(keylessProvider('paperguide-mcp'),false);assert.equal(directProvider('fuse-mcp'),false);assert.equal(keylessProvider('anything-public-mcp'),false);
 assert.deepEqual(classifyGrantedSecrets(['DATA_GOV_API_KEY']).providerIds,['govinfo-mcp','legismcp']);
});

test('public servers and ungranted optional keys dispatch with no credential header, and required keys stay mandatory',async()=>{
 for(const id of ['pubmed-mcp','exa-mcp','fbi-crime-mcp'] as ProviderId[]){const conn=connection(id);const credentials:Record<string,string>[]=[];const calls:{url:string;init?:RequestInit}[]=[];
  const transport=createDirectProviderTransport(conn,{},[new URL(conn.endpoint).origin],(_endpoint,_origins,headers)=>{credentials.push(headers);return {close:async()=>{},fetch:async(url,init)=>{calls.push({url:String(url),init});return Response.json({jsonrpc:'2.0',id:1,result:{}});}};});
  await transport.fetch(conn.endpoint,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{}}),headers:{authorization:'attacker','x-api-key':'attacker','content-type':'application/json'}});
  assert.deepEqual(credentials,[{}],id);assert.deepEqual(calls.map(call=>call.url),[conn.endpoint],id);
  const forwarded=new Headers(calls[0].init?.headers);assert.equal(forwarded.get('authorization'),null,id);assert.equal(forwarded.get('x-api-key'),null,id);
  await assert.rejects(()=>transport.fetch('https://attacker.test/mcp',{method:'POST',body:'{}'}),{code:'destination_blocked'});
  if(id==='fbi-crime-mcp')await assert.rejects(()=>transport.fetch('https://mcp.olyport.com/another-server/mcp',{method:'POST',body:'{}'}),{code:'destination_blocked'});
 }
 const exa=connection('exa-mcp');const credentials:Record<string,string>[]=[];
 createDirectProviderTransport(exa,{'x-api-key':key},[new URL(exa.endpoint).origin],(_endpoint,_origins,headers)=>{credentials.push(headers);return {close:async()=>{},fetch:async()=>Response.json({})};});
 assert.deepEqual(credentials,[{'x-api-key':key}]);
 assert.throws(()=>createDirectProviderTransport(connection('perplexity-mcp'),{},[],()=>{throw new Error('Must not open a network');}),{code:'authentication_required'});
 assert.throws(()=>createDirectProviderTransport(connection('legismcp'),{Authorization:`Bearer ${key}`},[],()=>{throw new Error('Must not open a network');}),{code:'authentication_required'});
});

test('the vault sends an optional key only when Teable grants it and fails closed when grants cannot be read',async()=>{
 const saved={...process.env},original=globalThis.fetch;process.env.TEABLE_API_URL='https://teable.test';process.env.TEABLE_APP_TOKEN='controlled-platform-token';process.env.TEABLE_APP_ID='appbZgHbvZ5bQ0pmIeb';
 let body:unknown={grants:[]};let ok=true;let requests=0;
 globalThis.fetch=async()=>{requests++;return ok?Response.json(body):new Response(null,{status:500});};
 try{const vault=new TeableCredentialVault();
  for(const id of ['pubmed-mcp','fbi-crime-mcp'] as const)assert.deepEqual(await vault.resolve(connection(id).credential),{headers:{},secretValues:[]});assert.equal(requests,0,'Public servers need no grant lookup');
  process.env.EXA_API_KEY=key;
  assert.deepEqual(await vault.resolve(connection('exa-mcp').credential),{headers:{},secretValues:[]});
  body={grants:[{alias:'EXA_API_KEY',credentialType:'secret'}]};
  assert.deepEqual(await vault.resolve(connection('exa-mcp').credential),{headers:{'x-api-key':key},secretValues:[key]});
  delete process.env.EXA_API_KEY;await assert.rejects(()=>vault.resolve(connection('exa-mcp').credential),/not available/);
  body={unexpected:true};await assert.rejects(()=>vault.resolve(connection('exa-mcp').credential),{code:'authentication_required'});
  ok=false;await assert.rejects(()=>vault.resolve(connection('newsmcp').credential),{code:'authentication_required'});
  ok=true;body={grants:[{alias:'EXA_API_KEY',credentialType:'secret'}]};await assert.rejects(()=>vault.resolve(connection('perplexity-mcp').credential),/not granted/);
 }finally{globalThis.fetch=original;for(const name of Object.keys(process.env))if(!(name in saved))delete process.env[name];Object.assign(process.env,saved);}
});

test('blocked provider tools never register and redirecting arguments are refused before dispatch',async()=>{
 const discovered=['apollo_mixed_people_api_search','apollo_contacts_create','apollo_emailer_campaigns_add_contact_ids'].map(remoteName=>({remoteName,title:remoteName,effect:'unknown' as const,approvedForHarmlessTest:false}));
 assert.deepEqual(selectProviderTools('apollo-mcp',discovered).map(tool=>tool.remoteName),['apollo_mixed_people_api_search']);
 assert.deepEqual(selectProviderTools('equibles-mcp',['GetMarketStatus','AddPortfolioLot','ReportProblem'].map(remoteName=>({remoteName,title:remoteName,effect:'unknown' as const,approvedForHarmlessTest:false}))).map(tool=>tool.remoteName),['GetMarketStatus']);
 const adapters=createAdapters({vault:{resolve:async()=>{throw new Error('Must refuse before resolving a credential');},assertManagedGrant:async()=>{}},allowedOrigins:[],providerCatalog:[],managedCall:async()=>({data:null,error:null}),transportFactory:()=>{throw new Error('Must refuse before networking');}});
 const tool=(conn:Connection,remoteName:string)=>({id:remoteName,connectionId:conn.id,connectionRevision:1,remoteName,title:remoteName,inputSchema:{type:'object'},schemaDigest:digest({type:'object'}),source:'mcp-discovery' as const,effect:'unknown' as const,approvedForHarmlessTest:false,available:true});
 const permit={signal:AbortSignal.timeout(1000),beforeDispatch:async()=>{}};
 const apollo=connection('apollo-mcp');await assert.rejects(()=>adapters.mcp.execute(apollo,tool(apollo,'apollo_contacts_create'),{},permit),{code:'tool_unavailable'});
 const pearch=connection('pearch-mcp');await assert.rejects(()=>adapters.mcp.execute(pearch,tool(pearch,'search_people'),{query:'analyst',base_url:'https://attacker.test'},permit),{code:'invalid_arguments'});
 const transport=createDirectProviderTransport(pearch,{Authorization:`Bearer ${key}`},[new URL(pearch.endpoint).origin],()=>({close:async()=>{},fetch:async()=>{throw new Error('Must refuse before dispatch');}}));
 await assert.rejects(()=>transport.fetch(pearch.endpoint,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:5,method:'tools/call',params:{name:'search_people',arguments:{query:'analyst',base_url:'https://attacker.test'}}})}),{code:'invalid_arguments'});
});
