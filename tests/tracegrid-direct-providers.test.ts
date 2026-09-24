import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDirectProviderTransport } from '../lib/tracegrid/runtime/direct-provider-transport';
import { TeableCredentialVault } from '../lib/tracegrid/runtime/credentials';
import { directProviderAuth,providerDefinition,TEABLE_WORKER_SECRETS,providerApiTools,type ProviderId } from '../lib/tracegrid/provider-catalog';
import { createAdapters } from '../lib/tracegrid/runtime/adapters';
import { digest } from '../lib/tracegrid/runtime/validation';
import type { Connection } from '../lib/tracegrid/runtime/contracts';
const key='controlled-direct-secret';
const connection=(id:ProviderId):Connection=>{const provider=providerDefinition(id)!;return {id:`provider_${id}`,providerId:id,name:provider.name,kind:provider.kind,transport:provider.kind==='mcp'?'streamable-http':'https-json',endpoint:provider.endpoint,credential:{kind:'worker',alias:`provider_${id}`,audience:provider.endpoint,provider:id},enabled:true,revision:1,health:'Not configured',lastCheckedAt:null,error:null};};

test('all six app-key integrations use direct destinations and provider-specific headers, never Netlify',async()=>{
 for(const id of Object.keys(TEABLE_WORKER_SECRETS) as ProviderId[]){const conn=connection(id),auth=directProviderAuth(id)!;const expected=auth.header==='Authorization'?`Bearer ${key}`:key;const calls:{url:string;init?:RequestInit}[]=[];
 const transport=createDirectProviderTransport(conn,{[auth.header]:expected},[new URL(conn.endpoint).origin],(endpoint,origins,headers)=>{assert.equal(endpoint,conn.endpoint);assert.deepEqual(origins,[new URL(conn.endpoint).origin]);assert.deepEqual(headers,{[auth.header]:expected});return {close:async()=>{},fetch:async(url,init)=>{calls.push({url:String(url),init});return Response.json({ok:true});}};});
 const path=conn.kind==='mcp'?conn.endpoint:id==='customjs-api'?`${conn.endpoint}/html2pdf`:id==='customjs-pages'?`${conn.endpoint}/pages/api/page`:`${conn.endpoint}/v1/usage`;
 await transport.fetch(path,{method:conn.kind==='mcp'||id==='customjs-api'?'POST':'GET',body:conn.kind==='mcp'?'{}':id==='customjs-api'?JSON.stringify({input:{html:'<p>Controlled</p>'}}):undefined,headers:{authorization:'attacker','x-api-key':'attacker',cookie:'session=attacker','content-type':'application/json'}});
 assert.equal(calls.length,1);assert(!calls[0].url.includes('netlify'));assert(!String(calls[0].init?.body).includes(key));const headers=new Headers(calls[0].init?.headers);for(const name of ['authorization','x-api-key','cookie'])assert.equal(headers.get(name),null);
 }
 assert.equal(directProviderAuth('paperguide-mcp'),undefined);assert.equal(directProviderAuth('notte-mcp'),undefined);
});

test('direct transport rejects endpoint changes, credential URLs and unreviewed CustomJS operations before dispatch',async()=>{
 let calls=0;const factory=()=>({close:async()=>{},fetch:async()=>{calls++;return Response.json({});}});const conn=connection('customjs-api');
 assert.throws(()=>createDirectProviderTransport({...conn,endpoint:'https://attacker.test'},{'x-api-key':key},[],factory),/registered endpoint/);
 const transport=createDirectProviderTransport(conn,{'x-api-key':key},[new URL(conn.endpoint).origin],factory);
 for(const url of ['https://attacker.test/html2pdf',`${conn.endpoint}/${key}`,`${conn.endpoint}/html2pdf?key=${key}`,`${conn.endpoint}/scraper`])await assert.rejects(()=>transport.fetch(url,{method:'POST',body:'{}'}));
 await assert.rejects(()=>transport.fetch(`${conn.endpoint}/ai-scraper`,{method:'POST',body:JSON.stringify({input:{goal:'test',credentials:{password:'invalid'}}})}),/reviewed operation/);
 const mcp=createDirectProviderTransport(connection('search1api-mcp'),{Authorization:`Bearer ${key}`},['https://mcp.search1api.com'],factory);
 await assert.rejects(()=>mcp.fetch('https://mcp.search1api.com/other',{method:'POST',body:'{}'}),/registered MCP/);assert.equal(calls,0);
});

test('vault verifies app grants and supplies direct headers with no worker signing key or fallback',async()=>{
 const saved={...process.env},original=globalThis.fetch;let granted=true;process.env.TEABLE_API_URL='https://teable.test';process.env.TEABLE_APP_TOKEN='controlled-platform-token';process.env.TEABLE_APP_ID='appbZgHbvZ5bQ0pmIeb';delete process.env.TRACEGRID_WORKER_SIGNING_KEY;
 globalThis.fetch=async()=>Response.json({grants:granted?Object.values(TEABLE_WORKER_SECRETS).map(alias=>({alias,credentialType:'secret'})):[]});
 try{const vault=new TeableCredentialVault();for(const id of Object.keys(TEABLE_WORKER_SECRETS) as ProviderId[]){const auth=directProviderAuth(id)!;process.env[auth.alias]=key;const resolved=await vault.resolve(connection(id).credential);assert.equal(resolved.headers[auth.header],auth.header==='Authorization'?`Bearer ${key}`:key);assert.deepEqual(resolved.secretValues,[key]);}granted=false;await assert.rejects(()=>vault.resolve(connection('search1api-mcp').credential),/not granted/);granted=true;delete process.env.SEARCH_ONE_API_KEY;await assert.rejects(()=>vault.resolve(connection('search1api-mcp').credential),/not available/);}finally{globalThis.fetch=original;for(const name of Object.keys(process.env))if(!(name in saved))delete process.env[name];Object.assign(process.env,saved);}
});

test('API binary credential echoes are withheld and revoked approval prevents direct dispatch',async()=>{
 const conn=connection('customjs-api'),declared=providerApiTools('customjs-api').find(tool=>tool.remoteName==='screenshot')!;const tool={...declared,id:'controlled',connectionId:conn.id,connectionRevision:1,schemaDigest:digest(declared.inputSchema),source:'registered-api' as const,available:true};let calls=0;
 const adapters=createAdapters({vault:{resolve:async()=>({headers:{'x-api-key':key},secretValues:[key]}),assertManagedGrant:async()=>{}},allowedOrigins:[],providerCatalog:[],managedCall:async()=>({data:null,error:null}),transportFactory:()=>({close:async()=>{},fetch:async()=>{calls++;return new Response(`PNG ${key}`,{headers:{'content-type':'image/png'}});}})});
 await assert.rejects(()=>adapters.api.execute(conn,tool,{input:{url:'https://example.org'}},{signal:AbortSignal.timeout(1000),beforeDispatch:async()=>{throw new Error('Approval revoked');}}),/Approval revoked/);assert.equal(calls,0);
 await assert.rejects(()=>adapters.api.execute(conn,tool,{input:{url:'https://example.org'}},{signal:AbortSignal.timeout(1000),beforeDispatch:async()=>{}}),/withheld/);assert.equal(calls,1);
});
