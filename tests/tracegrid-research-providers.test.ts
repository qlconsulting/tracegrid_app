import assert from 'node:assert/strict';
import {test} from 'node:test';
import {providerDefinition,providerApiTools,selectProviderTools,directProviderAuth,providerSecretAliases,type ProviderId} from '../lib/tracegrid/provider-catalog';
import {validDirectApiRequest} from '../lib/tracegrid/runtime/direct-provider-policy';
import {compileInputContract,digest} from '../lib/tracegrid/runtime/validation';
import {createDirectProviderTransport} from '../lib/tracegrid/runtime/direct-provider-transport';
import {authorizeDestination,createSafeTransport} from '../lib/tracegrid/runtime/network';
import {scholarlyXml} from '../lib/tracegrid/runtime/scholarly-response';
import {createAdapters} from '../lib/tracegrid/runtime/adapters';
import {createProviderSetup} from '../lib/tracegrid/runtime/provider-setup';
import {nativeIntakeFixture} from './native-intake-fixtures';
import {administrator} from './runtime-fixtures';
import type {Connection} from '../lib/tracegrid/runtime/contracts';
const key='controlled-research-secret';
function connection(id:ProviderId):Connection{const p=providerDefinition(id)!;return{id:`provider_${id}`,providerId:id,name:p.name,kind:p.kind,transport:p.kind==='mcp'?'streamable-http':'https-json',endpoint:p.endpoint,credential:{kind:'worker',provider:id,alias:`provider_${id}`,audience:p.endpoint},enabled:true,revision:1,health:'Not configured',lastCheckedAt:null,error:null};}
const atom='<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><opensearch:totalResults xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/">1</opensearch:totalResults><entry><id>http://arxiv.org/abs/0704.0001v1</id><title>A supplied research title</title><summary>The supplied abstract.</summary><author><name>A. Author</name></author><link href="http://arxiv.org/pdf/0704.0001v1" type="application/pdf"/></entry></feed>';
test('new catalog entries use exact provided hosts and separate app aliases',()=>{
 assert.deepEqual(directProviderAuth('keenable-mcp'),{alias:'KEENABLE_API_KEY',header:'X-API-Key'});
 assert.deepEqual(directProviderAuth('off-nadir-delta-mcp'),{alias:'OFF_NADIR_DELTA_API_KEY',header:'Authorization'});
 assert.deepEqual(providerSecretAliases('springer-meta-api'),['SPRING_NATURE_META_API_KEY']);assert.deepEqual(providerSecretAliases('springer-openaccess-api'),['SPRING_NATURE_OPEN_ACCESS_API_KEY']);
 assert.equal(providerDefinition('arxiv-api')!.credentialKey,null);assert.equal(providerDefinition('arxiv-api')!.endpoint,'https://export.arxiv.org');
 assert(!JSON.stringify(providerApiTools('springer-openaccess-api')).includes('xmldata'));assert(!JSON.stringify(providerApiTools('springer-meta-api')).includes('api_key'));
});
test('research operation schemas bound inputs, refuse raw credentials and distinguish full text',()=>{
 for(const[id,args]of[['keenable-api',{query:'public reports'}],['arxiv-api',{search_query:'all:electron',max_results:20}],['springer-meta-api',{q:'year:2020',p:1}],['springer-openaccess-api',{q:'doi:10.1/example',p:1}]] as const){const tool=providerApiTools(id)[0],validate=compileInputContract(tool.inputSchema);assert(validate(args),id);assert(!validate({...args,api_key:key}),id);assert(!tool.approvedForHarmlessTest);}
 const arxiv=compileInputContract(providerApiTools('arxiv-api')[0].inputSchema);assert(!arxiv({}));assert(!arxiv({search_query:'x',max_results:51}));
 const full=compileInputContract(providerApiTools('springer-openaccess-api')[1].inputSchema);assert(full({q:'doi:10.1/example',p:1}));assert(!full({q:'year:2020'}));assert(!full({q:'year:2020',p:2}));
 const fetch=compileInputContract(providerApiTools('keenable-api')[1].inputSchema);assert(fetch({url:'https://example.org',live:true}));assert(!validDirectApiRequest('keenable-api',new URL('https://api.keenable.ai/v1/fetch?url=http%3A%2F%2Fexample.org'),'GET'));assert(!validDirectApiRequest('keenable-api',new URL('https://api.keenable.ai/v1/fetch?url=https%3A%2F%2F127.0.0.1'),'GET'));assert(!fetch({url:'https://example.org',prompt:'Generate a new claim'}));
});
test('MCP catalog filtering excludes off-platform watch mutations and unreviewed additions',()=>{
 const tool=(remoteName:string)=>({remoteName,title:remoteName,effect:'unknown' as const,approvedForHarmlessTest:false});
 assert.deepEqual(selectProviderTools('keenable-mcp',['search_web_pages','fetch_page_content','delete_account'].map(tool)).map(t=>t.remoteName),['search_web_pages','fetch_page_content']);
 const kept=selectProviderTools('off-nadir-delta-mcp',['get_usage','query_signals','create_watch','delete_watch','update_watch','add_note'].map(tool));assert.deepEqual(kept.map(t=>t.remoteName),['get_usage','query_signals']);assert.equal(kept[0].approvedForHarmlessTest,true);assert.equal(kept[1].approvedForHarmlessTest,false);assert.equal(kept[1].effect,'unknown');
});
test('Springer credentials stay out of caller URLs and headers and are confined to the reviewed network option',async()=>{
 for(const id of ['springer-meta-api','springer-openaccess-api'] as const){const conn=connection(id);let calls=0;const transport=createDirectProviderTransport(conn,{'X-API-Key':key},['https://api.springernature.com'],(endpoint,_origins,headers,_timeout,options)=>{assert.equal(endpoint,'https://api.springernature.com');assert.deepEqual(headers,{});assert.equal(options?.springerApiKey,key);return{close:async()=>{},fetch:async(url,init)=>{calls++;assert(!String(url).includes(key));assert.equal(new Headers(init?.headers).get('x-api-key'),null);return Response.json({});}};});
  const path=providerApiTools(id)[0].api.path;await transport.fetch(`https://api.springernature.com${path}?q=year%3A2020&p=1`,{headers:{'x-api-key':'attacker',cookie:'session=attacker'}});assert.equal(calls,1);
  for(const target of [`https://api.springernature.com${path}?q=x&api_key=${key}`,'https://attacker.example/meta/v2/json?q=x','https://api.springernature.com/xmldata/jats?q=x'])await assert.rejects(()=>transport.fetch(target));assert.equal(calls,1);
 }
 assert.throws(()=>authorizeDestination('https://api.springernature.com/meta/v2/json?api_key=attacker',['https://api.springernature.com'],true),/Credentials/);
 assert.throws(()=>createSafeTransport('https://attacker.example',['https://attacker.example'],{},1000,{springerApiKey:key}),/restricted/);
 const network=createSafeTransport('https://api.springernature.com',['https://api.springernature.com'],{},1000,{springerApiKey:key});try{for(const path of ['/other','/xmldata/jats'])await assert.rejects(()=>network.fetch(`https://api.springernature.com${path}`),/cannot receive/);}finally{await network.close();}
});
test('scholarly responses preserve exact XML and readable metadata while refusing entity declarations and API errors',()=>{
 const data=scholarlyXml('arxiv-api',atom);assert.equal(data.rawXml,atom);assert.equal(data.results![0].title,'A supplied research title');assert.equal(data.results![0].summary,'The supplied abstract.');assert.equal(data.results![0].authors[0],'A. Author');
 assert.throws(()=>scholarlyXml('arxiv-api',atom.replace('http://arxiv.org/abs/0704.0001v1','http://arxiv.org/api/errors#bad_query')),/rejected/);
 assert.throws(()=>scholarlyXml('arxiv-api','<!DOCTYPE feed [<!ENTITY steal SYSTEM "file:///etc/passwd">]><feed>&steal;</feed>'),/bounded XML/);
 const mixed='<response><records><article><body><p>First <italic>published</italic> paragraph.</p><sec><p>Middle.</p></sec><p>Last.</p></body></article></records></response>';const reading=scholarlyXml('springer-openaccess-api',mixed).text!;assert.match(reading,/First published paragraph\./);assert(reading.indexOf('Middle.')<reading.indexOf('Last.'));assert.equal(data.results![0].sourceUrl,'https://arxiv.org/abs/0704.0001v1');
 const xml='<response><query>doi:example</query><records><article><body><p>Original published paragraph.</p></body></article></records></response>';const jats=scholarlyXml('springer-openaccess-api',xml);assert.equal(jats.rawXml,xml);assert.equal(jats.text,'Original published paragraph.');assert.throws(()=>scholarlyXml('springer-openaccess-api','<html>Login</html>'),/publication response/);
});
test('actual API adapter uses bounded explicit probes, parses Atom, redacts Springer echoes and respects dispatch revocation',async()=>{
 for(const id of ['arxiv-api','springer-meta-api'] as const){const conn=connection(id),declared=providerApiTools(id)[0],tool={...declared,id:'controlled',connectionId:conn.id,connectionRevision:1,available:true,source:'registered-api' as const,schemaDigest:digest(declared.inputSchema)};let calls=0;
  const adapter=createAdapters({vault:{resolve:async()=>({headers:{'X-API-Key':key},secretValues:[key]}),assertManagedGrant:async()=>{}},allowedOrigins:[],providerCatalog:[],managedCall:async()=>({data:null,error:null}),transportFactory:()=>({close:async()=>{},fetch:async(url)=>{calls++;assert(!String(url).includes(key));return id==='arxiv-api'?new Response(atom,{headers:{'content-type':'application/atom+xml'}}):Response.json({apiKey:key,nextPage:`/meta/v2/json?api_key=${key}`,records:[{title:'Scholarly publication',abstract:'Original abstract.'}]});}})}).api;
  await adapter.check(conn,[tool]);assert.equal(calls,1);
  const args=id==='arxiv-api'?{id_list:'0704.0001'}:{q:'year:2020'};await assert.rejects(()=>adapter.execute(conn,tool,args,{signal:AbortSignal.timeout(1000),beforeDispatch:async()=>{throw Error('Revoked');}}),/Revoked/);assert.equal(calls,1);
  const result=await adapter.execute(conn,tool,args,{signal:AbortSignal.timeout(1000),beforeDispatch:async()=>{}});assert(!JSON.stringify(result.data).includes(key));assert.match(JSON.stringify(result.data),/Original abstract|supplied abstract/);
 }
});
test('two publisher APIs sharing one host install separately and listing never installs or tests anything',async()=>{
 const env=nativeIntakeFixture(),setup=createProviderSetup(env.store),before=structuredClone(env.state.connections);await setup.list(administrator);assert.deepEqual(env.state.connections,before);
 const meta=await setup.install('springer-meta-api',administrator),oa=await setup.install('springer-openaccess-api',administrator);assert.notEqual(meta.id,oa.id);assert.equal(meta.revision,1);assert.equal(oa.revision,1);
 const current=await env.store.registry(administrator);assert(current.connections.some(c=>c.id===meta.id&&c.providerId==='springer-meta-api'));assert(current.connections.some(c=>c.id===oa.id&&c.providerId==='springer-openaccess-api'));assert.equal(current.grants.filter(grant=>[meta.id,oa.id].includes(grant.connectionId)&&grant.enabled).length,0);assert.equal(env.state.invocations.length,0);
 await assert.rejects(()=>setup.sync(['KEENABLE_API_KEY'],administrator),/Bulk connection setup is disabled/);
});
test('arXiv transport serializes requests with a three-second gap and preserves a bounded body',async()=>{
 const conn=connection('arxiv-api'),starts:number[]=[];let active=0,peak=0;
 const transport=createDirectProviderTransport(conn,{},['https://export.arxiv.org'],()=>({close:async()=>{},fetch:async()=>{starts.push(Date.now());active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,10));active--;return new Response(atom);}}));
 const responses=await Promise.all([1,2].map(()=>transport.fetch('https://export.arxiv.org/api/query?id_list=0704.0001&max_results=1')));assert.equal(peak,1);assert(starts[1]-starts[0]>=3000);assert.equal(await responses[0].text(),atom);
});
