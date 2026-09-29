import assert from 'node:assert/strict';
import {test} from 'node:test';
import {braveApiTools,validBraveArguments} from '../lib/tracegrid/brave-contracts';
import {providerDefinition,providerSecretAlias,directProviderAuth} from '../lib/tracegrid/provider-catalog';
import {createAdapters} from '../lib/tracegrid/runtime/adapters';
import {createDirectProviderTransport} from '../lib/tracegrid/runtime/direct-provider-transport';
import {compileInputContract,digest} from '../lib/tracegrid/runtime/validation';
import {createProviderSetup} from '../lib/tracegrid/runtime/provider-setup';
import {nativeIntakeFixture} from './native-intake-fixtures';
import {administrator} from './runtime-fixtures';
import type {Connection} from '../lib/tracegrid/runtime/contracts';
const secret='controlled-brave-search-key';
const conn:Connection={id:'provider_brave-search-api',providerId:'brave-search-api',name:'Brave Search API',kind:'api',transport:'https-json',endpoint:'https://api.search.brave.com',enabled:true,revision:1,health:'Not configured',lastCheckedAt:null,error:null,credential:{kind:'worker',provider:'brave-search-api',alias:'provider_brave-search-api',audience:'https://api.search.brave.com'}};
const tools=braveApiTools().map(tool=>({...tool,id:tool.remoteName,connectionId:conn.id,connectionRevision:1,schemaDigest:digest(tool.inputSchema),source:'registered-api' as const,available:true}));
function fixture(status=200,body:unknown={query:{original:'NASA'},web:{results:[{title:'NASA',description:'A supplied search excerpt.',url:'https://www.nasa.gov/'}]}}){
 const calls:{url:URL;init:RequestInit;headers:Record<string,string>}[]=[];
 const adapters=createAdapters({vault:{resolve:async()=>({headers:{'X-Subscription-Token':secret},secretValues:[secret]}),assertManagedGrant:async()=>{}},allowedOrigins:['https://api.search.brave.com'],providerCatalog:[],managedCall:async()=>({data:{},error:null}),transportFactory:(connection,headers)=>createDirectProviderTransport(connection,headers,['https://api.search.brave.com'],(_endpoint,_origins,credentials)=>({close:async()=>{},fetch:async(url,init)=>{calls.push({url:new URL(String(url)),init:init??{},headers:credentials});return Response.json(body,{status});}}))});
 return{calls,adapter:adapters.api};
}
const permit=()=>({signal:AbortSignal.timeout(10000),beforeDispatch:async()=>{}});
test('Brave is an explicit REST connection using only the Search key',()=>{
 assert.equal(providerDefinition('brave-search-api')?.kind,'api');assert.equal(providerDefinition('brave-search-mcp'),undefined);
 assert.deepEqual(directProviderAuth('brave-search-api'),{alias:'BRAVE_SEARCH_API_KEY',header:'X-Subscription-Token'});assert.equal(providerSecretAlias('brave-search-api',['BRAVE_ANSWER_API_KEY']),undefined);
 assert.deepEqual(tools.map(tool=>tool.remoteName),['web-search','news-search','video-search','image-search','place-search']);assert(tools.every(tool=>!tool.approvedForHarmlessTest));
});
test('contracts enforce endpoint-specific limits and geographic coordinate pairs',()=>{
 for(const [name,max]of [['web-search',20],['news-search',50],['video-search',50],['image-search',200],['place-search',100]] as const){const validate=compileInputContract(tools.find(t=>t.remoteName===name)!.inputSchema);assert(validate({q:'NASA',count:max}));assert(!validate({q:'NASA',count:max+1}));assert(!validate({q:'NASA',api_key:secret}));}
 const image=compileInputContract(tools[3].inputSchema);assert(!image({q:'NASA',offset:1}));assert(!image({q:'NASA',safesearch:'moderate'}));
 const place=compileInputContract(tools[4].inputSchema);assert(place({latitude:48.85,longitude:2.35}));assert(!place({latitude:48.85}));assert(!place({latitude:91,longitude:2}));
 assert(!validBraveArguments({q:'word '.repeat(51)}));assert(!validBraveArguments({q:'   '}));assert(!validBraveArguments({freshness:'2026-02-30to2026-03-01'}));assert(validBraveArguments({freshness:'2026-02-28to2026-03-01'}));
});
test('actual adapter maps all five routes and exposes readable snippets without fetching source pages',async()=>{
 const f=fixture();for(const tool of tools){const result=await f.adapter.execute(conn,tool,{q:'NASA',count:1},permit());assert.match(JSON.stringify(result.data),/full source content has not been retrieved/);assert.match(JSON.stringify(result.data),/supplied search excerpt/);}
 assert.equal(f.calls.length,5);assert.deepEqual(f.calls.map(c=>c.url.pathname),tools.map(t=>t.api.path));for(const call of f.calls){assert.equal(call.url.origin,'https://api.search.brave.com');assert.equal(call.headers['X-Subscription-Token'],secret);assert(!call.url.href.includes(secret));assert.equal(call.init.method,'GET');}
});
test('connection checking performs exactly one small web query and never invokes Answers',async()=>{
 const f=fixture();await f.adapter.check(conn,tools);assert.equal(f.calls.length,1);assert.equal(f.calls[0].url.pathname,'/res/v1/web/search');assert.equal(f.calls[0].url.searchParams.get('count'),'1');assert.equal(f.calls[0].url.searchParams.get('q'),'Brave Search');
});
test('goggles repeat safely; other duplicate parameters, foreign hosts and invalid arguments never dispatch',async()=>{
 const f=fixture();await f.adapter.execute(conn,tools[0],{q:'climate',result_filter:['web','news'],goggles:['https://example.org/a.goggle','$boost=1,site=example.org']},permit());assert.deepEqual(f.calls[0].url.searchParams.getAll('goggles'),['https://example.org/a.goggle','$boost=1,site=example.org']);assert.equal(f.calls[0].url.searchParams.get('result_filter'),'web,news');
 for(const args of [{q:'word '.repeat(51)},{q:'NASA',freshness:'bad'},{q:'NASA',goggles:['http://127.0.0.1/a']},{q:secret}])await assert.rejects(()=>f.adapter.execute(conn,tools[0],args,permit()));assert.equal(f.calls.length,1);
 let dispatched=false;const direct=createDirectProviderTransport(conn,{'X-Subscription-Token':secret},['https://api.search.brave.com'],()=>({close:async()=>{},fetch:async()=>{dispatched=true;return Response.json({});}}));
 for(const target of ['https://api.search.brave.com/res/v1/web/search?q=a&q=b','https://api.search.brave.com/res/v1/web/search?q=a&api_key=x','https://evil.example/res/v1/web/search?q=a','https://api.search.brave.com/res/v1/chat/completions?q=a'])await assert.rejects(()=>direct.fetch(target));assert.equal(dispatched,false);
});
test('rate limits, denied keys, provider errors and revoked dispatch never become successful results or retries',async()=>{
 for(const status of [401,403,429,500]){const f=fixture(status);await assert.rejects(()=>f.adapter.check(conn,tools));assert.equal(f.calls.length,1);}
 const invalid=fixture(200,{error:{message:'secret response'}});await assert.rejects(()=>invalid.adapter.check(conn,tools));assert.equal(invalid.calls.length,1);
 const revoked=fixture();await assert.rejects(()=>revoked.adapter.execute(conn,tools[0],{q:'NASA'},{...permit(),beforeDispatch:async()=>{throw Error('revoked');}}),/revoked/);assert.equal(revoked.calls.length,0);
});
test('catalog listing has no side effects and explicit installation grants no agent tools',async()=>{
 const env=nativeIntakeFixture(),setup=createProviderSetup(env.store),before=structuredClone(env.state);await setup.list(administrator);assert.deepEqual(env.state,before);await setup.install('brave-search-api',administrator);const registry=await env.store.registry(administrator);assert.equal(registry.tools.filter(t=>t.connectionId===conn.id).length,5);assert.equal(registry.grants.filter(g=>g.connectionId===conn.id).length,0);assert.equal(env.state.invocations.length,0);
});
