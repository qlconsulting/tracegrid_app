import {accountedResult} from './context-fixtures';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { conductorClients, phaseContracts } from '../lib/tracegrid/conductor/clients';
import { planSchema } from '../lib/tracegrid/conductor/contracts';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import { reviewedPlanningRevision } from '../lib/tracegrid/conductor/planning-recovery';
import type { CognitiveContext } from '../lib/tracegrid/conductor/service';
import type { LearningEntry } from '../lib/tracegrid/runtime/learning';
import { validateArguments } from '../lib/tracegrid/runtime/validation';
import { reviewMission } from './plan-review-fixtures';
const proposal={tasks:[{agentId:'a7',toolId:'reviewed-tool',task:'Read the specified original public research document.',sources:['us-government']}],gaps:[],blockers:[]};
const context=():CognitiveContext=>({agent:{id:'a1',name:'Conductor',task:'Review the public research proposal.',expertise:['Research'],status:'Planning',toolIds:[]},input:localMissionInput(reviewMission),mission:reviewMission,configuration:{runArtifacts:{system:'Controlled definition',doctrine:'Preserve provenance',spec:'Review the proposal'}},review:{agentId:'a1',reviewedAt:new Date().toISOString(),successCount:0,failureCount:0,repositoryDigest:'controlled',methodKey:'controlled',reusedSuccessKey:null,matchedFailureKeys:[],relevantSuccesses:[],relevantFailures:[]},signal:AbortSignal.timeout(10000)});
const originalFetch=globalThis.fetch,originalBase=process.env.TEABLE_AI_API_BASE_URL,originalKey=process.env.TEABLE_AI_API_KEY,originalAgents=process.env.TEABLE_AGENTS_API_KEY;
afterEach(()=>{globalThis.fetch=originalFetch;if(originalBase===undefined)delete process.env.TEABLE_AI_API_BASE_URL;else process.env.TEABLE_AI_API_BASE_URL=originalBase;if(originalKey===undefined)delete process.env.TEABLE_AI_API_KEY;else process.env.TEABLE_AI_API_KEY=originalKey;if(originalAgents===undefined)delete process.env.TEABLE_AGENTS_API_KEY;else process.env.TEABLE_AGENTS_API_KEY=originalAgents;});
function wire(result:unknown,status=200){const calls:any[]=[];process.env.TEABLE_AI_API_BASE_URL='https://planning.test';process.env.TEABLE_AI_API_KEY='controlled-private-key';process.env.TEABLE_AGENTS_API_KEY='controlled-agents-key';globalThis.fetch=async(input,init)=>{const url=input instanceof Request?input.url:String(input);if(url.endsWith('/models'))return Response.json({models:[{model:'controlled',label:'Controlled',isInstance:true}]});assert.equal(url,'https://planning.test/v1/messages');calls.push(JSON.parse(String(init?.body)));if(status!==200)return Response.json({error:{type:'invalid_request_error',message:'input_schema rejected controlled-private-key provider body'}},{status});return Response.json({id:'controlled',type:'message',role:'assistant',model:'controlled',content:[{type:'tool_use',id:'stage',name:'record_stage',input:accountedResult(calls.at(-1),result)}],stop_reason:'tool_use',stop_sequence:null,usage:{input_tokens:1,output_tokens:1}});};return calls;}

test('planning wire enforces runtime source counts, task lengths and bounded caveats',()=>{
 validateArguments(phaseContracts.plan,proposal);assert(planSchema.safeParse(proposal).success);
 for(const value of [{...proposal,tasks:[{...proposal.tasks[0],sources:[]}]},{...proposal,tasks:[{...proposal.tasks[0],task:'short'}]},{...proposal,tasks:[{...proposal.tasks[0],task:'x'.repeat(3001)}]},{...proposal,gaps:['x'.repeat(2001)]},{...proposal,blockers:['A blocker cannot accompany a proposed task']}]){
  assert.throws(()=>validateArguments(phaseContracts.plan,value));assert.equal(planSchema.safeParse(value).success,false);
 }
 assert.throws(()=>validateArguments(phaseContracts.plan,{...proposal,tasks:[{...proposal.tasks[0],sourceRef:'invented-execution-record'}]}));
});

test('the actual planning client validates the returned stage and does not retry malformed output',async()=>{
 const calls=wire({...proposal,tasks:[{...proposal.tasks[0],sources:[]}]});await assert.rejects(()=>conductorClients.generate('plan',{},context()),/plan response failed its stage schema \(tasks.0.sources\)/);assert.equal(calls.length,1);validateArguments(calls[0].tools[0].input_schema.properties.result,proposal);
});

test('planning API failures retain safe categories and exclude provider bodies and credentials',async()=>{
 const calls=wire(null,400);await assert.rejects(()=>conductorClients.generate('plan',{},context()),error=>{assert(error instanceof Error);assert.match(error.message,/plan output-tool contract failed \(HTTP 400\)/);assert(!error.message.includes('controlled-private-key'));assert(!error.message.includes('provider body'));return true;});assert.equal(calls.length,1);
});

test('the reviewed planning revision acknowledges only the identified historical failure',()=>{
 const failure:LearningEntry={key:'aa4f80e39e05dda60534cb1311d46dc36f5e703bf112cbb080697a042b6e779d',agentId:'a1',sourceAgentId:'a1',outcome:'failure',method:{family:'conductor:plan',approach:'Historical checkpointed plan',steps:[],validation:[],contract:{phase:'plan',version:5},configurationDigest:'historical',parameterShape:{},revisionReason:'',addressesFailures:[]},runId:'historical',taskId:'historical',missionId:'historical',recordedAt:'2026-09-25T17:45:07.038Z',result:'The provider operation failed. Check the connection, authorization, and tool contract.',lesson:'Review the failure.',status:'failed'};
 const revised=reviewedPlanningRevision([failure]);assert.deepEqual(revised?.addressesFailures,[failure.key]);assert.match(revised!.revisionReason,/did not identify its cause/);
 assert.equal(reviewedPlanningRevision([{...failure,key:'f'.repeat(64)}]),undefined);assert.equal(reviewedPlanningRevision([failure,{...failure,key:'f'.repeat(64)}]),undefined);assert.equal(reviewedPlanningRevision([{...failure,result:'The model request timed out after dispatch.'}]),undefined);
});
