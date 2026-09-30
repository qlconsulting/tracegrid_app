import assert from 'node:assert/strict';
import { test } from 'node:test';
import catalog from './fixtures/newzai-mcp-tools.json';
import registry from '../lib/tracegrid/mcp-registry.json';
import { providerDefinition, directProviderAuth, selectProviderTools } from '../lib/tracegrid/provider-catalog';
import { providerCredentialStatus } from '../lib/tracegrid/provider-credential-status';
import { directProviderConnection } from '../lib/tracegrid/runtime/direct-provider-transport';
import { TeableCredentialVault } from '../lib/tracegrid/runtime/credentials';
import { createAdapters } from '../lib/tracegrid/runtime/adapters';
import { constrainMediaTool, mediaEvidenceReady, assertMediaOperation } from '../lib/tracegrid/media-mcp-policy';
import { compileInputContract, digest, toolIdentity } from '../lib/tracegrid/runtime/validation';
import type { Connection, ToolDefinition, JsonObject } from '../lib/tracegrid/runtime/contracts';
import { taskContext } from './runtime-fixtures';
const p=providerDefinition('newzai')!;
const c:Connection={...taskContext().connection,id:'provider_newzai',providerId:p.id,name:p.name,endpoint:p.endpoint,credential:{kind:'worker',provider:p.id,alias:'provider_newzai',audience:p.endpoint}};
function fixture(){const f={tools:structuredClone(catalog.tools),denied:false,calls:[] as {name:string;arguments:JsonObject}[],resolutions:0};const adapters=createAdapters({vault:{resolve:async()=>{f.resolutions++;return {headers:{Authorization:'Bearer controlled-key'},secretValues:['controlled-key']};},assertManagedGrant:async()=>{}},allowedOrigins:[],providerCatalog:[],managedCall:async()=>{throw Error('No managed provider');},transportFactory:()=>({close:async()=>{},fetch:async(_url,init)=>{if(init?.method!=='POST')return new Response(null,{status:405});if(f.denied)return Response.json({error:'Unauthorized'},{status:401});const q=JSON.parse(String(init.body));if(q.method.startsWith('notifications/'))return new Response(null,{status:202});if(q.method==='tools/call')f.calls.push(q.params);const result=q.method==='initialize'?{protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'Controlled NewzAI',version:'1'}}:q.method==='tools/list'?{tools:f.tools}:{content:[{type:'text',text:'{"result":[]}'}],structuredContent:{result:[]}};return Response.json({jsonrpc:'2.0',id:q.id,result});}})});return {f,adapters};}
const permit=()=>({signal:AbortSignal.timeout(15000),beforeDispatch:async()=>{}});

test('dedicated NewzAI key is mapped while a saved OAuth account keeps precedence',()=>{
 assert.deepEqual(directProviderAuth(p.id),{alias:'NEWZAI_API_KEY',header:'Authorization'});
 const inventory={grantedSecrets:['NEWZAI_API_KEY'],availableSecrets:['NEWZAI_API_KEY']};
 assert.equal(providerCredentialStatus(p,c,inventory).state,'supplied');assert.equal(providerCredentialStatus(p,c,inventory).canTest,true);
 assert.equal(providerCredentialStatus(p,c,{...inventory,availableSecrets:[]}).state,'runtime-unavailable');
 const saved:Connection={...c,credential:{kind:'oauth',alias:c.id,audience:c.endpoint,encryptedToken:'saved-encrypted-token',hasAccessToken:true}};
 assert.equal(directProviderConnection(saved),saved);assert.equal(providerCredentialStatus(p,saved,inventory).state,'token-saved');
 const row=registry.servers.find(x=>x.id===p.id)!;assert.equal(row.intake,false);assert.deepEqual(row.allowedTools,p.allowedRemoteNames);assert.deepEqual(row.auth.env,['NEWZAI_API_KEY']);assert.equal(row.auth.oauth,true);
});

test('grant validation and optional Bearer prefix normalization keep the key server-side',async()=>{
 const saved={...process.env},original=globalThis.fetch;Object.assign(process.env,{TEABLE_API_URL:'https://teable.test',TEABLE_APP_TOKEN:'controlled-platform-token',TEABLE_APP_ID:'appbZgHbvZ5bQ0pmIeb',NEWZAI_API_KEY:'Bearer controlled-newzai-key'});let granted=true;
 globalThis.fetch=async()=>Response.json({grants:granted?[{alias:'NEWZAI_API_KEY',credentialType:'secret'}]:[]});
 try{const vault=new TeableCredentialVault(),value=await vault.resolve(c.credential);assert.equal(value.headers.Authorization,'Bearer controlled-newzai-key');assert(value.secretValues.includes('controlled-newzai-key'));granted=false;await assert.rejects(()=>vault.resolve(c.credential),{code:'authentication_required'});}finally{globalThis.fetch=original;for(const name of Object.keys(process.env))if(!(name in saved))delete process.env[name];Object.assign(process.env,saved);}
});

test('connection checks expose only four reviewed reads and make no news calls',async()=>{
 const {f,adapters}=fixture(),checked=await adapters.mcp.check(c,[]);assert.equal(catalog.tools.length,5);assert.equal(checked.tools.length,4);assert(checked.tools.every(t=>t.available&&t.effect==='read'&&!t.approvedForHarmlessTest));assert.deepEqual(new Set(checked.tools.map(t=>t.remoteName)),new Set(p.allowedRemoteNames));assert.equal(f.calls.length,0);assert.equal(f.resolutions,1);assert.doesNotMatch(JSON.stringify(checked),/controlled-key/);
 f.denied=true;await assert.rejects(()=>adapters.mcp.check(c,[]),{code:'authentication_required'});assert.equal(f.calls.length,0);
});

test('live contracts require a region, explicit limits, supported categories and meaningful related-news selectors',async()=>{
 const {adapters}=fixture(),tools=(await adapters.mcp.check(c,[])).tools,valid=(name:string,args:JsonObject)=>compileInputContract(tools.find(t=>t.remoteName===name)!.inputSchema)(args);
 assert(valid('search_news',{search_string:'public transit',region:'international',top_k:5,search_type:'auto',language:'en',last_n_hours:null,enable_decay:true}));
 for(const args of [{search_string:'x',top_k:5},{search_string:'x',region:'canada',top_k:5},{search_string:'x',region:'india',top_k:26},{search_string:'x',region:'india',top_k:5,last_n_hours:0},{search_string:'x',region:'india',top_k:5,api_key:'override'}])assert(!valid('search_news',args));
 assert(valid('get_news_headlines',{region:'canada'}));assert(!valid('get_news_headlines',{region:'unknown'}));
 assert(valid('get_news_by_category',{predefined_category:'World',region:'international',top_k:10}));assert(!valid('get_news_by_category',{predefined_category:'WORLD',region:'international',top_k:10}));
 assert(valid('get_related_news',{region:'japan',by_id:null,by_category:'public transit',top_k:5}));assert(!valid('get_related_news',{region:'japan',by_id:null,by_category:null,top_k:5}));assert(!valid('get_related_news',{region:'japan',top_k:5}));
});

test('personal tools, mutations and the unreviewed full-article operation remain unavailable before dispatch',async()=>{
 const {f,adapters}=fixture();for(const name of ['get_full_article','get_user_preferences','get_news_by_preference','set_user_preferences','set_user_settings']){
  const schema={type:'object',properties:{},additionalProperties:false};const raw:ToolDefinition={id:toolIdentity(c.id,name),connectionId:c.id,connectionRevision:c.revision,remoteName:name,title:name,inputSchema:schema,schemaDigest:digest(schema),source:'mcp-discovery',effect:'read',available:true,approvedForHarmlessTest:true};
  assert.equal(constrainMediaTool(c,raw).available,false);assert.equal(selectProviderTools(p.id,[raw]).length,0);await assert.rejects(()=>adapters.mcp.execute(c,raw,{},permit()));
 }assert.equal(f.resolutions,0);assert.equal(f.calls.length,0);
});

test('fresh schema and annotation changes prevent dispatch under an earlier grant',async()=>{
 const {f,adapters}=fixture(),tool=(await adapters.mcp.check(c,[])).tools.find(t=>t.remoteName==='search_news')!,args={search_string:'public transit',region:'international',top_k:5};
 const remote=f.tools.find(t=>t.name==='search_news')!;remote.annotations.readOnlyHint=false;
 await assert.rejects(()=>adapters.mcp.execute(c,tool,args,permit()),{code:'tool_unavailable'});assert.equal(f.calls.length,0);
 remote.annotations.readOnlyHint=true;(remote.inputSchema as any).required.push('search_type');
 await assert.rejects(()=>adapters.mcp.execute(c,tool,args,permit()));assert.equal(f.calls.length,0);
});

test('headline and summary results remain discovery output even with publisher links',async()=>{
 const {adapters}=fixture(),tools=(await adapters.mcp.check(c,[])).tools;
 for(const tool of tools)assert.equal(mediaEvidenceReady(c,tool,{}, {result:[{title:'A headline',summary:'A derived summary',source_url:'https://publisher.example/article',age:'2 hours',card_url:'https://app.newzai.ai/?newsgraphID=controlled'}]}),false);
 await assert.rejects(()=>assertMediaOperation(c,tools.find(t=>t.remoteName==='search_news')!,{search_string:'x',top_k:5}),{code:'invalid_arguments'});
});
