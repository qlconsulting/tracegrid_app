import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {publicBrowserProvenance,publicSourceRecovery,customerSources} from '../lib/tracegrid/source-retrieval/presentation';
import {browserProvenanceSchema,browserSourceResponseSchema,type BrowserSourceResponse} from '../lib/tracegrid/source-retrieval/contracts';
import {sourceSchema} from '../lib/tracegrid/conductor/contracts';
import {createIntakeHandler} from '../lib/tracegrid/intake/handler';
import {administrator} from './runtime-fixtures';
import {localMissionInput} from '../lib/tracegrid/conductor/local-input';
import {planEnvironment,ownerCaller,reviewMission} from './plan-review-fixtures';
import type {StoredSourceRetrieval} from '../lib/tracegrid/source-retrieval/contracts';
const response:BrowserSourceResponse=browserSourceResponseSchema.parse({protocol:'stratsight-conductor-v1',requestId:randomUUID(),status:'retrieved',direct:{status:'unreadable',detail:'Internal provider information'},attempts:[{provider:'rtrvr',status:'succeeded',connectionId:'provider_rtrvr-mcp',toolId:'internal-cloud-scrape',agentId:'a3',taskId:randomUUID(),invocationId:randomUUID(),startedAt:'2026-09-27T00:00:00.000Z',finishedAt:'2026-09-27T00:00:01.000Z',detail:'Internal MCP metadata'}],blockers:[],source:{name:'Original source',url:'https://example.org/report',resolvedUrl:'https://example.org/report',retrievedAt:'2026-09-27T00:00:01.000Z',text:'The original public report describes the transport change and its evidence. '.repeat(4),coverage:{mode:'selected-passages',originalCharacters:2000,retainedCharacters:292,ranges:[{start:0,end:292}]}}});
function environment(){const env=planEnvironment();env.rows[0].state.sourceRetrievals=[{id:randomUUID(),caller:ownerCaller,bodyDigest:'saved',url:response.source!.url,token:'saved',createdAt:'2026-09-27T00:00:00.000Z',deadline:'2099-01-01T00:00:00.000Z',settled:true,response:structuredClone(response),taskIds:[],agentIds:['a3'],dispatchedTasks:[]} satisfies StoredSourceRetrieval];return env;}
function source(){return sourceSchema.parse({...response.source,kind:'url',extractionMethod:'tracegrid-browser',browserRetrieval:publicBrowserProvenance(response)});}

test('customer source receipts expose actual agents without provider identities or operation contracts',()=>{
 const visible={source:source(),recovery:publicSourceRecovery(response)};const text=JSON.stringify(visible);
 assert.doesNotMatch(text,/rtrvr|MCP|provider_rtrvr|internal-cloud|connectionId|toolId|Internal provider/);
 assert.equal(visible.recovery.attempts[0].agentId,'a3');assert.equal(visible.recovery.attempts[0].invocationId,response.attempts[0].invocationId);assert.equal(visible.source.text,response.source!.text);
 assert.equal(browserProvenanceSchema.safeParse({requestId:response.requestId,attempts:[]}).success,false);
 const legacy={draft:{contentSource:{...source(),browserRetrieval:{requestId:response.requestId,attempts:response.attempts}}}};
 const publicDraft=customerSources(legacy);assert.doesNotMatch(JSON.stringify(publicDraft),/rtrvr|internal-cloud/);assert.deepEqual(publicDraft.draft.contentSource.browserRetrieval,source().browserRetrieval);assert.equal(legacy.draft.contentSource.browserRetrieval.attempts.length,1);
});

test('opaque retrieval receipts preserve ownership, exact source content, coverage and participation checks',async()=>{
 for(const change of ['none','receipt','text','participant','owner'] as const){const env=environment(),mission={...reviewMission,contentSource:source()},input=localMissionInput(mission);let caller=ownerCaller;
  if(change==='receipt')input.contentSource.browserRetrieval!.receipt='0'.repeat(64);
  if(change==='text')input.contentSource.text+=' Modified.';
  if(change==='participant')input.contentSource.browserRetrieval!.participants![0].agentId='a8';
  if(change==='owner')caller={...ownerCaller,subject:'tracegrid-user:different-owner'};
  const work=()=>env.store.conductorBegin(caller,randomUUID(),randomUUID(),input,mission);
  if(change==='none'){const accepted=await work();assert.equal(accepted.acquired,true);assert.equal(accepted.record.input.contentSource.text,response.source!.text);}else await assert.rejects(work,{code:'permission_denied'});
  assert.equal(env.calls,0);
 }
});

test('the customer intake endpoint returns the opaque receipt and actual participation without provider details',async()=>{
 const env=environment();let calls=0;
 const handler=createIntakeHandler({authenticate:async()=>({...administrator,role:'user',email:'customer@example.com'}),store:env.store,service:{} as never,retrieval:{retrievePublic:async()=>{calls++;return response;}} as never});
 const result=await handler(new Request('https://tracegrid.example.org/api/intake',{method:'POST',headers:{'Content-Type':'application/json','sec-fetch-site':'same-origin'},body:JSON.stringify({operation:'source-url',requestId:response.requestId,url:response.source!.url})}));
 assert.equal(result.status,200);const data=await result.json();assert.doesNotMatch(JSON.stringify(data),/rtrvr|MCP|connectionId|toolId|Internal provider/);assert.equal(sourceSchema.safeParse(data.source).success,true);assert.equal(data.recovery.attempts[0].agentId,'a3');assert.equal(calls,1);
 writeFileSync('/tmp/tracegrid-public-source-client.json',JSON.stringify({mission:{...reviewMission,contentSource:data.source},status:data.recovery}),{mode:0o600});
});

test('previous complete provenance remains valid without rewriting saved retrieval records',async()=>{
 const env=environment(),legacy=sourceSchema.parse({...response.source,kind:'url',extractionMethod:'tracegrid-browser',browserRetrieval:{requestId:response.requestId,attempts:response.attempts}}),before=JSON.stringify(env.state.sourceRetrievals);
 await env.store.conductorBegin(ownerCaller,randomUUID(),randomUUID(),localMissionInput({...reviewMission,contentSource:legacy}));
 assert.equal(JSON.stringify(env.state.sourceRetrievals),before);assert.equal(env.calls,0);
});
