import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createDirectProviderTransport} from '../lib/tracegrid/runtime/direct-provider-transport';
import {createAdapters} from '../lib/tracegrid/runtime/adapters';
import {providerDefinition} from '../lib/tracegrid/provider-catalog';
import type {Connection} from '../lib/tracegrid/runtime/contracts';
const key='controlled-key-no-production';
function connection(providerId:string):Connection{const provider=providerDefinition(providerId)!;return {id:`provider_${providerId}`,providerId,name:provider.name,kind:provider.kind,transport:provider.kind==='api'?'https-json':'streamable-http',endpoint:provider.endpoint,enabled:true,credential:{kind:'worker',provider:providerId,alias:`provider_${providerId}`,audience:provider.endpoint},revision:1,health:'Connected',lastCheckedAt:null,error:null};}

test('direct browser-agent execution keeps account tooling and cookie reuse disabled',async()=>{
 const conn=connection('rtrvr-api');const calls:RequestInit[]=[];
 const transport=createDirectProviderTransport(conn,{Authorization:`Bearer ${key}`},[],()=>({close:async()=>{},fetch:async(_url,init)=>{calls.push(init!);return Response.json({success:true});}}));
 for(const field of ['tools','settings','continuePlanning','reuseArtifacts'])await assert.rejects(()=>transport.fetch(`${conn.endpoint}/agent`,{method:'POST',body:JSON.stringify({input:'Inspect the selected source',[field]:{enabled:true}})}));
 assert.equal(calls.length,0);
 await transport.fetch(`${conn.endpoint}/agent`,{method:'POST',body:JSON.stringify({input:'Inspect the selected source',urls:['https://example.org/report']})});
 const request=JSON.parse(String(calls[0].body));assert.deepEqual(request.tools,{mode:'none'});assert.deepEqual(request.reuseArtifacts,{mode:'off'});assert.equal(request.settings.cookieSync.enabled,false);assert.equal(request.continuePlanning,false);assert.equal(request.options.limits.creditCeiling.credits,5);assert.equal(calls.length,1);
});

test('direct connection test reads credits once at the reviewed MCP endpoint without running an agent',async()=>{
 let resolves=0;const calls:{url:string;body:unknown}[]=[];
 const adapters=createAdapters({vault:{resolve:async()=>{resolves++;return {headers:{Authorization:`Bearer ${key}`},secretValues:[key]};},assertManagedGrant:async()=>{}},allowedOrigins:[],providerCatalog:[],managedCall:async()=>{throw Error('No managed request expected');},transportFactory:(conn,headers)=>{assert.equal(conn.endpoint,'https://mcp.rtrvr.ai/');assert.equal(headers.Authorization,`Bearer ${key}`);return {close:async()=>{},fetch:async(url,init)=>{calls.push({url:String(url),body:JSON.parse(String(init?.body))});return Response.json({success:true,data:{credits:100}});}};}});
 await adapters.api.check(connection('rtrvr-api'),[]);assert.equal(resolves,1);assert.deepEqual(calls,[{url:'https://mcp.rtrvr.ai/',body:{tool:'get_current_credits',params:{}}}]);
});

test('a lost direct response is indeterminate and never replays or falls back',async()=>{
 let calls=0;const conn=connection('rtrvr-mcp');const transport=createDirectProviderTransport(conn,{Authorization:`Bearer ${key}`},[],()=>({close:async()=>{},fetch:async()=>{calls++;throw new DOMException('controlled interrupted connection','AbortError');}}));
 await assert.rejects(()=>transport.fetch(conn.endpoint,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'cloud_scrape',arguments:{}}})}),{code:'timeout',status:504});assert.equal(calls,1);
});

test('active app dispatch and catalog routes do not import the retired worker or Netlify sync',()=>{
 for(const path of ['lib/tracegrid/runtime/adapters.ts','lib/tracegrid/runtime/credentials.ts','lib/tracegrid/runtime/direct-provider-transport.ts','app/api/provider-integrations/route.ts'])assert.doesNotMatch(readFileSync(path,'utf8'),/createWorkerTransport|workerSignature|netlifyClient|collectNetlifyProviderKeys|worker\/stratsight/);
});
