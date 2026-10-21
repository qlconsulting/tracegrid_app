import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { conductorClients } from '../lib/tracegrid/conductor/clients';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import type { CognitiveContext } from '../lib/tracegrid/conductor/service';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import { reviewMission } from './plan-review-fixtures';

const context=(signal:AbortSignal):CognitiveContext=>({agent:{id:'a1',name:'Conductor',task:'Review the public research proposal.',expertise:['Research'],status:'Planning',toolIds:[]},input:localMissionInput(reviewMission),mission:reviewMission,configuration:{runArtifacts:{system:'Controlled definition',doctrine:'Preserve provenance',spec:'Review the proposal'}},review:{agentId:'a1',reviewedAt:new Date().toISOString(),successCount:0,failureCount:0,repositoryDigest:'controlled',methodKey:'controlled',reusedSuccessKey:null,matchedFailureKeys:[],relevantSuccesses:[],relevantFailures:[]},signal});
const originalFetch=globalThis.fetch,originalBase=process.env.TEABLE_AI_API_BASE_URL,originalKey=process.env.TEABLE_AI_API_KEY,originalAgents=process.env.TEABLE_AGENTS_API_KEY;
afterEach(()=>{globalThis.fetch=originalFetch;if(originalBase===undefined)delete process.env.TEABLE_AI_API_BASE_URL;else process.env.TEABLE_AI_API_BASE_URL=originalBase;if(originalKey===undefined)delete process.env.TEABLE_AI_API_KEY;else process.env.TEABLE_AI_API_KEY=originalKey;if(originalAgents===undefined)delete process.env.TEABLE_AGENTS_API_KEY;else process.env.TEABLE_AGENTS_API_KEY=originalAgents;});
function wire(messages:(init?:RequestInit)=>Promise<Response>){let calls=0;process.env.TEABLE_AI_API_BASE_URL='https://planning.test';process.env.TEABLE_AI_API_KEY='controlled-private-key';process.env.TEABLE_AGENTS_API_KEY='controlled-agents-key';globalThis.fetch=async(input,init)=>{const url=input instanceof Request?input.url:String(input);if(url.endsWith('/models'))return Response.json({models:[{model:'controlled',label:'Controlled',isInstance:true}]});assert.equal(url,'https://planning.test/v1/messages');calls++;return messages(init);};return ()=>calls;}
const unanswered=(init?:RequestInit)=>new Promise<Response>((_,reject)=>{const signal=init?.signal;if(signal?.aborted)return reject(signal.reason);signal?.addEventListener('abort',()=>reject(signal?.reason),{once:true});});

test('a model call cut off by its time limit reports a timeout instead of HTTP 502 and is not retried',async()=>{
 const calls=wire(unanswered);
 await assert.rejects(()=>conductorClients.generate('plan',{},context(AbortSignal.timeout(1500))),error=>{assert(error instanceof RuntimeFailure);assert.match(error.message,/^The plan model did not answer within \d+ seconds\. No retry was made\.$/);assert.equal(error.code,'provider_error');assert.equal(error.status,502);return true;});
 assert.equal(calls(),1);
});

test('a model call that cannot reach the provider says so instead of reporting HTTP 502',async()=>{
 const calls=wire(async()=>{throw new TypeError('fetch failed');});
 await assert.rejects(()=>conductorClients.generate('plan',{},context(AbortSignal.timeout(10000))),error=>{assert(error instanceof RuntimeFailure);assert.equal(error.message,'The plan model could not be reached. No retry was made.');assert.equal(error.code,'provider_error');assert.equal(error.status,502);return true;});
 assert.equal(calls(),1);
});

test('a real HTTP failure from the model still reports its status',async()=>{
 const calls=wire(async()=>Response.json({error:{type:'api_error',message:'upstream unavailable'}},{status:502}));
 await assert.rejects(()=>conductorClients.generate('plan',{},context(AbortSignal.timeout(10000))),error=>{assert(error instanceof RuntimeFailure);assert.equal(error.message,'The plan model request failed (HTTP 502). No retry was made.');return true;});
 assert.equal(calls(),1);
});

test('the shared model client gives a call 100 seconds instead of cutting it off at 60',async()=>{
 const delays:number[]=[],original=globalThis.setTimeout;
 globalThis.setTimeout=((...args:Parameters<typeof setTimeout>)=>{delays.push(Number(args[1]));return original(...args);}) as unknown as typeof setTimeout;
 try{const calls=wire(unanswered);await assert.rejects(()=>conductorClients.generate('plan',{},context(AbortSignal.timeout(1500))));assert.equal(calls(),1);}finally{globalThis.setTimeout=original;}
 assert(delays.includes(100000),`model request timers: ${delays.join(', ')}`);assert(!delays.includes(60000));
});

test('every Conductor model-call limit stays 10 seconds inside its unchanged 110-second command deadline',()=>{
 const read=(path:string)=>readFileSync(path,'utf8'),interactive=read('lib/tracegrid/conductor/interactive.ts');
 assert.match(read('lib/tracegrid/agents/provider-clients.ts'),/intelligenceClient\(process\.env\.TEABLE_AI_API_BASE_URL,agentsKey,100000\)/);
 assert.doesNotMatch(read('lib/tracegrid/agents/provider-clients.ts'),/TEABLE_API_KEY/);
 assert.match(interactive,/if\(remaining\(\)<10000\)throw[\s\S]{0,300}return AbortSignal\.timeout\(Math\.min\(100000,remaining\(\)-8000\)\);/);
 assert.match(interactive,/clients\.generate\('plan-review',[\s\S]*signal:AbortSignal\.timeout\(100000\)\}\)\);/);
 assert.doesNotMatch(interactive,/AbortSignal\.timeout\((Math\.min\()?60000/);
 for(const path of ['lib/tracegrid/conductor/store.ts','lib/tracegrid/conductor/specification-store.ts','lib/tracegrid/conductor/plan-review-store.ts'])assert.match(read(path),/record\.deadline=new Date\(Date\.now\(\)\+110000\)/,path);
});
