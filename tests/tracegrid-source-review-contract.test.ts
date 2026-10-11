import {accountedResult} from './context-fixtures';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import Ajv from 'ajv';
import { generateSourceReview, generateIntakeReview, type GenerationContext } from '../lib/tracegrid/ai';
import { emptyMission } from '../lib/tracegrid/intelligence-types';
import { groundSourceReview } from '../lib/tracegrid/intake/prefill';
import { sourceReviewModelSchema, sourceReviewSchema } from '../lib/tracegrid/intake/prefill-contracts';

const source='NASA launched Apollo 11 on July 16, 1969. Neil Armstrong commanded Apollo 11. The crew explored the Moon.';
const mission={...emptyMission,supportingMaterial:source};
const cue=(value:string)=>({value,quote:value,origin:'source' as const});
const output=()=>({summary:'NASA describes the Apollo 11 mission.',descriptors:{who:cue('NASA'),what:cue('Apollo 11'),when:cue('July 16, 1969'),where:cue('Moon'),why:null},suggestions:{name:null,description:null,startDate:null,endDate:null,focus:null,keywords:null,sourceScope:null,timeZone:null,features:null,expectedDeliverable:null,searchTargets:null,priority:null,confidence:null,outputLanguage:null},ingestion:{domain:'Apollo 11',domainQuote:'NASA launched Apollo 11 on July 16, 1969.',findings:{who:cue('NASA'),what:cue('Apollo 11'),when:null,where:null,why:null}}});
const context:GenerationContext={review:{agentId:'a1',reviewedAt:new Date().toISOString(),successCount:0,failureCount:0,repositoryDigest:'test',methodKey:'test',reusedSuccessKey:null,matchedFailureKeys:[],relevantSuccesses:[],relevantFailures:[]},configuration:{},agents:[],evidence:[]};
const originalFetch=globalThis.fetch,originalQolaba=process.env.QOLABA_API_KEY,originalBase=process.env.TEABLE_AI_API_BASE_URL,originalKey=process.env.TEABLE_AI_API_KEY;
afterEach(()=>{globalThis.fetch=originalFetch;if(originalQolaba===undefined)delete process.env.QOLABA_API_KEY;else process.env.QOLABA_API_KEY=originalQolaba;if(originalBase===undefined)delete process.env.TEABLE_AI_API_BASE_URL;else process.env.TEABLE_AI_API_BASE_URL=originalBase;if(originalKey===undefined)delete process.env.TEABLE_AI_API_KEY;else process.env.TEABLE_AI_API_KEY=originalKey;});
function wire(value:unknown,toolName='review_mission_intake'){const calls:Record<string,any>[]=[];process.env.QOLABA_API_KEY='controlled-key';globalThis.fetch=async(input,init)=>{const url=input instanceof Request?input.url:String(input);assert.equal(url,'https://api.platform.qolaba.ai/api/v1/chat/completions');const body=JSON.parse(String(init?.body));calls.push(body);const user=body.messages.find((message:{role:string})=>message.role==='user').content;return Response.json({id:'controlled-response',choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'controlled-tool',type:'function',function:{name:toolName,arguments:JSON.stringify(accountedResult({messages:[{content:user}]},value))}}]}}]});};return calls;}
function sourceWire(value:unknown){const calls:Record<string,any>[]=[];process.env.TEABLE_AI_API_BASE_URL='https://teable-ai.test';process.env.TEABLE_AI_API_KEY='teable-contract-key';process.env.QOLABA_API_KEY='controlled-key';globalThis.fetch=async(input,init)=>{const url=input instanceof Request?input.url:String(input);assert.equal(url.includes('qolaba'),false);if(url.endsWith('/models'))return Response.json({models:[{model:'test-system-model',label:'Teable system test model',isInstance:true}]});assert.equal(url,'https://teable-ai.test/v1/messages');const body=JSON.parse(String(init?.body));calls.push(body);return Response.json({id:'test-message',type:'message',role:'assistant',model:'test-system-model',content:[{type:'tool_use',id:'test-tool',name:'review_intake_source',input:accountedResult(body,value)}],stop_reason:'tool_use',stop_sequence:null,usage:{input_tokens:1,output_tokens:1}});};return calls;}

test('the actual model wire accepts grounded output and null dates using the runtime contract',async()=>{
 const raw=output(),calls=sourceWire(raw);const result=await generateSourceReview(mission,context);assert.equal(result.count,4);assert(sourceReviewSchema.safeParse(result).success);assert.equal(calls.length,1);
 const tool=calls[0].tools.find((item:{name:string})=>item.name==='review_intake_source'),validate=new Ajv({strict:false}).compile(tool.input_schema.properties.result);assert(validate(raw),JSON.stringify(validate.errors));assert(sourceReviewModelSchema.safeParse(raw).success);assert.equal(calls[0].model,'test-system-model');assert.equal(calls[0].tools.every((item:{name:string})=>item.name==='review_intake_source'),true);
 assert(!validate({...raw,reviewedAt:'model-invented'}));assert(!validate({...raw,suggestions:{...raw.suggestions,startDate:{value:'July 16, 1969',quote:'July 16, 1969'}}}));
 assert(!validate({...raw,suggestions:{...raw.suggestions,timeZone:{value:null,quote:null}}}));
 assert(!JSON.stringify(result).includes('controlled-key'));assert(!JSON.stringify(result).includes('teable-contract-key'));
});

test('the intake model receives the expanded shared controls contract and returns request-grounded values',async()=>{
 const request='Assess Apollo 11 for NASA. Prepare a Research Summary with evidence and temporal outputs. Set High priority and a confidence threshold of 90%.';
 const quote=<T,>(value:T)=>({value,quote:request});
 const raw={descriptors:{who:{value:'NASA',quote:'NASA',origin:'request'},what:{value:'Apollo 11',quote:'Apollo 11',origin:'request'},where:null,when:null,why:null},objective:request,objectiveQuote:request,answer:'Review the proposed controls.',chatUpdates:{suggestions:{features:quote({evidence:true,temporal:true,export:true}),expectedDeliverable:quote({format:'Research Summary',specifics:''}),priority:quote('High'),confidence:quote(90)}}};
 const calls=wire(raw);const result=await generateIntakeReview({...emptyMission,intake:{axiomEnabled:false,draft:request}},context);
 assert.equal(calls.length,1);const validate=new Ajv({strict:false}).compile(calls[0].tools[0].function.parameters.properties.result);assert(validate(raw),JSON.stringify(validate.errors));assert.equal(calls[0].built_in_tools,'none');assert.equal(result.chatUpdates?.suggestions.features?.value.temporal,true);assert.equal(result.chatUpdates?.suggestions.priority?.value,'High');assert.equal(result.chatUpdates?.suggestions.confidence?.value,90);
 assert(!validate({...raw,chatUpdates:{suggestions:{features:quote({made_up_feature:true})}}}));
});

test('malformed optional date and zone envelopes are withheld without another model call',async()=>{
 for(const invalid of ['null',{value:null,quote:null},{value:'',quote:''},undefined]){
  const raw={...output(),suggestions:{...output().suggestions,startDate:invalid,endDate:invalid,timeZone:invalid}};
  const calls=sourceWire(raw),result=await generateSourceReview(mission,context);assert.equal(calls.length,1);assert.equal(result.count,4);
  for(const field of ['startDate','endDate','timeZone'] as const)assert.equal(result.suggestions[field],null);
  assert(sourceReviewSchema.safeParse(result).success);assert.equal(raw.suggestions.startDate,invalid);
 }
});

test('withheld candidates cannot smuggle unsupported dates or time zones into a source review',()=>{
 const raw={...output(),suggestions:{...output().suggestions,startDate:{value:'1969-07-16',quote:'July 16, 1969'},endDate:{value:'1969-02-30',quote:source},timeZone:{value:'Europe/London',quote:source}}};
 const result=groundSourceReview(raw,mission);assert.equal(result.suggestions.startDate,null);assert.equal(result.suggestions.endDate,null);assert.equal(result.suggestions.timeZone,null);
});

test('unexpected root fields and malformed required source content remain terminal schema errors',async()=>{
 for(const raw of [{...output(),ready:true},{...output(),descriptors:null},{...output(),suggestions:[]},{...output(),summary:''}]){
  const calls=sourceWire(raw);await assert.rejects(()=>generateSourceReview(mission,context),/invalid response schema/);assert.equal(calls.length,1);
 }
});
