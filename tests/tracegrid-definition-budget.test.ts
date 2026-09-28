import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { runOrganicAxiom } from '../lib/tracegrid/conductor/axiom-organic';
import { conductorClients } from '../lib/tracegrid/conductor/clients';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import { reviewMission } from './plan-review-fixtures';
import type { CognitiveContext } from '../lib/tracegrid/conductor/service';

const originalFetch=globalThis.fetch,base=process.env.TEABLE_AI_API_BASE_URL,key=process.env.TEABLE_AI_API_KEY;
afterEach(()=>{globalThis.fetch=originalFetch;if(base===undefined)delete process.env.TEABLE_AI_API_BASE_URL;else process.env.TEABLE_AI_API_BASE_URL=base;if(key===undefined)delete process.env.TEABLE_AI_API_KEY;else process.env.TEABLE_AI_API_KEY=key;});
function configure(){process.env.TEABLE_AI_API_BASE_URL='https://definition.test';process.env.TEABLE_AI_API_KEY='controlled-secret';}
const result={system:'Apply only the assigned mission.',doctrine:'Preserve uncertainty and scope.',spec:'Propose tasks; wait for human plan acceptance.'};

test('cancelling during model discovery prevents generation dispatch',async()=>{
 configure();let messages=0;const controller=new AbortController();let finish!:()=>void;
 globalThis.fetch=async(input,init)=>{
  if(String(input).endsWith('/models')){assert(init?.signal);return new Promise<Response>(resolve=>{finish=()=>resolve(Response.json({models:[{model:'credit',isInstance:true}]}));});}
  messages++;throw Error('Unexpected generation dispatch');
 };
 const pending=runOrganicAxiom('final','agent',{}, {signal:controller.signal,timeoutMs:1000});
 controller.abort();await assert.rejects(pending,error=>{assert.equal((error as {code:string}).code,'timeout');return true;});
 finish();await new Promise(resolve=>setImmediate(resolve));assert.equal(messages,0);
});

test('the real agent client passes its signal and bounded token budget without remote fallback',async()=>{
 configure();const controller=new AbortController();let messages=0;
 const context:CognitiveContext={agent:{id:'a2',name:'Planning Agent',task:'Propose the public research plan.',expertise:['Planning'],status:'Selected',toolIds:[]},input:localMissionInput(reviewMission),mission:reviewMission,configuration:{},review:{agentId:'a2',reviewedAt:new Date().toISOString(),successCount:0,failureCount:0,repositoryDigest:'controlled',methodKey:'controlled',reusedSuccessKey:null,matchedFailureKeys:[],relevantSuccesses:[],relevantFailures:[]},signal:controller.signal};
 globalThis.fetch=async(input,init)=>{
  const url=String(input);if(!url.startsWith('https://definition.test/'))throw Error('No data access in this controlled test');
  if(url.endsWith('/models'))return Response.json({models:[{model:'credit',isInstance:true}]});
  assert.equal(url,'https://definition.test/v1/messages');messages++;assert.equal(JSON.parse(String(init?.body)).max_tokens,3200);
  assert.equal(init?.signal?.aborted,false);controller.abort();assert.equal(init?.signal?.aborted,true);throw new DOMException('controlled-secret','AbortError');
 };
 await assert.rejects(conductorClients.artifacts(context),error=>{assert.equal((error as {code:string}).code,'timeout');assert.doesNotMatch((error as Error).message,/controlled-secret/);return true;});assert.equal(messages,1);
});

test('total generation timeout is uncertain and never retries',async()=>{
 configure();let messages=0;
 globalThis.fetch=async(input,init)=>{
  if(String(input).endsWith('/models'))return Response.json({models:[{model:'credit',isInstance:true}]});messages++;
  return new Promise<Response>((_resolve,reject)=>{const keepAlive=setTimeout(()=>reject(Error('deadline did not abort fetch')),2000);init!.signal!.addEventListener('abort',()=>{clearTimeout(keepAlive);reject(init!.signal!.reason);},{once:true});});
 };
 await assert.rejects(runOrganicAxiom('final','agent',{}, {timeoutMs:20}),error=>{assert.equal((error as {code:string}).code,'timeout');assert.match((error as Error).message,/unconfirmed/);return true;});assert.equal(messages,1);
});

test('token-limited artifacts are rejected even when their JSON parses',async()=>{
 configure();let messages=0;
 globalThis.fetch=async(input)=>{if(String(input).endsWith('/models'))return Response.json({models:[{model:'credit',isInstance:true}]});messages++;return Response.json({stop_reason:'max_tokens',content:[{type:'text',text:JSON.stringify(result)}]});};
 await assert.rejects(runOrganicAxiom('final','agent',{}),/incomplete result/);assert.equal(messages,1);
});

test('an already aborted request performs no discovery or generation',async()=>{
 configure();globalThis.fetch=async()=>{throw Error('No dispatch allowed');};
 await assert.rejects(runOrganicAxiom('final','agent',{}, {signal:AbortSignal.abort()}),error=>(error as {code:string}).code==='timeout');
});
