import {accountedResult} from './context-fixtures';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deliverableFormats,deliverableProfiles,formattedReportSchema,reportCitationIds,type DeliverableFormat } from '../lib/tracegrid/deliverables';
import { emptyMission,missionDraftSchema,briefingSchema,type Mission } from '../lib/tracegrid/intelligence-types';
import { workspaceSchema,initialWorkspace } from '../lib/tracegrid/runtime/persistence-types';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import { verifyConsolidation,type CognitiveContext } from '../lib/tracegrid/conductor/service';
import { conductorClients } from '../lib/tracegrid/conductor/clients';
import { hasReviewedMissionResult } from '../lib/tracegrid/conductor/outcome';
import { runSchema } from '../lib/tracegrid/conductor/contracts';
import { humanDraftEdit } from '../lib/tracegrid/intake/prefill';
import { intakeFingerprint } from '../lib/tracegrid/intake/draft';
import { missionRequestText } from '../lib/tracegrid/intake/qualification';
import { generateBriefing,type GenerationContext } from '../lib/tracegrid/ai';
const date='2026-09-24T17:00:00.000Z';
const mission=(format:DeliverableFormat='Decision Paper'):Mission=>missionDraftSchema.parse({...structuredClone(emptyMission),name:'Ferry assessment',sourceScope:{mode:'selected',sources:['web'],explicit:true},description:'Assess ferry maintenance for Seattle Transit in Seattle.',focus:['Government'],features:{evidence:true},expectedDeliverable:{format,specifics:'Keep it concise for the operations director.'}});
const formatted=(format:DeliverableFormat)=>({format,sections:deliverableProfiles[format].headings.map(title=>({title,content:'The collected notice reports planned ferry maintenance. Remaining impacts need verification.',evidenceIds:['e1']}))});
const consolidation={summary:'Recorded ferry maintenance notice.',sections:[{feature:'evidence' as const,title:'Decision evidence',content:'The notice records maintenance.',evidenceIds:['e1']}],gaps:['Impact has not been independently quantified.']};
const report=(format:DeliverableFormat)=>({...consolidation,formattedReport:formatted(format)});
const briefing={title:'Ferry maintenance',summary:'A supplied notice describes maintenance.',findings:[{claim:'A notice describes maintenance.',evidenceIds:['e1'],assessment:'Supported' as const}],riskAssessment:'Impacts remain uncertain.',recommendedActions:['Review service impacts.'],gaps:['Unverified impact.']};
const context:GenerationContext={review:{agentId:'a1',reviewedAt:date,successCount:0,failureCount:0,repositoryDigest:'controlled',methodKey:'controlled',reusedSuccessKey:null,matchedFailureKeys:[],relevantSuccesses:[],relevantFailures:[]},configuration:{runArtifacts:{system:'Controlled system',doctrine:'Controlled doctrine',spec:'Controlled specification'}},agents:[{id:'a1',name:'Mission Conductor',role:'Orchestration'}],evidence:[{id:'e1',invocationId:'i1',taskId:'t1',agentId:'a3',missionId:'m1',connectionId:'c1',toolId:'tool1',collectedAt:date,digest:'controlled',data:{text:'A notice describes maintenance.'},validation:'pending'}]};

test('deliverables survive draft persistence and native conversion without changing analytical outputs or legacy records',()=>{
 const current=mission(),input=localMissionInput(current);assert.deepEqual(input.missionRequest.expectedDeliverable,current.expectedDeliverable);assert.deepEqual(input.features,{evidence:true});
 const workspace=workspaceSchema.parse({...initialWorkspace,draft:current});assert.deepEqual(JSON.parse(JSON.stringify(workspace)).draft.expectedDeliverable,current.expectedDeliverable);
 const legacy=missionDraftSchema.parse({...current,expectedDeliverable:undefined});assert.equal(localMissionInput(legacy).missionRequest.expectedDeliverable,undefined);assert.equal(briefingSchema.parse(briefing).formattedReport,undefined);
 assert(!missionDraftSchema.safeParse({...current,expectedDeliverable:{format:'Invented format',specifics:''}}).success);assert(!missionDraftSchema.safeParse({...current,expectedDeliverable:{format:'Briefing',specifics:'x'.repeat(2001)}}).success);
 assert.equal(emptyMission.expectedDeliverable,undefined);
});

test('all 22 formats require the selected structure and actual citations while preserving exact feature coverage',()=>{
 assert.equal(deliverableFormats.length,22);
 for(const format of deliverableFormats){const input=localMissionInput(mission(format));const value=verifyConsolidation(input,[{id:'e1'}],report(format));assert.equal(value.formattedReport?.format,format);assert.deepEqual(value.sections,consolidation.sections);
  assert.throws(()=>verifyConsolidation(input,[{id:'e1'}],consolidation),/selected deliverable/);
  const missing=report(format);missing.formattedReport.sections.pop();assert.throws(()=>verifyConsolidation(input,[{id:'e1'}],missing),/selected deliverable/);
 }
 const input=localMissionInput(mission());const forged=report('Decision Paper');forged.formattedReport.sections[0].evidenceIds=['not-collected'];assert.throws(()=>verifyConsolidation(input,[{id:'e1'}],forged),/supplied evidence/);
 assert.throws(()=>verifyConsolidation(input,[{id:'e1'}],report('Briefing')),/selected deliverable/);
 assert.throws(()=>verifyConsolidation(input,[{id:'e1'}],{...report('Decision Paper'),sections:[...consolidation.sections,{...consolidation.sections[0],feature:'risk'}]}),/exactly the selected features/);
 const legacy=localMissionInput({...mission(),expectedDeliverable:undefined});assert.deepEqual(verifyConsolidation(legacy,[{id:'e1'}],consolidation),consolidation);assert.throws(()=>verifyConsolidation(legacy,[{id:'e1'}],report('Decision Paper')),/without an explicit/);
});

test('a single-record report must affirm the named subject',()=>{
 const narrow=localMissionInput(missionDraftSchema.parse({...structuredClone(emptyMission),name:'Seattle Transit',sourceScope:{mode:'selected',sources:['web'],explicit:true},description:'Identify the public company record for Seattle Transit. Return only that company record.',focus:['Corporate'],features:{evidence:true},expectedDeliverable:{format:'Research Summary',specifics:'Keep the summary about Seattle Transit.'}}));
 const headings=deliverableProfiles['Research Summary'].headings;
 const pack=(content:string)=>({summary:content,sections:[{feature:'evidence' as const,title:'Evidence',content,evidenceIds:['e1']}],gaps:[],formattedReport:{format:'Research Summary' as const,sections:headings.map(title=>({title,content,evidenceIds:['e1']}))}});
 const evidence=[{id:'e1',text:'The source reports Seattle Transit.'}];
 verifyConsolidation(narrow,evidence,pack('The supplied page covers only Seattle Transit.'));
 assert.throws(()=>verifyConsolidation(narrow,evidence,pack('This summary is about Reykjavik harbor payroll, not Seattle Transit.')),/subject named in the mission/);
 verifyConsolidation(localMissionInput(mission('Research Summary')),[{id:'e1'}],report('Research Summary'));
});

test('a formatted report cites every validated source',()=>{
 const input=localMissionInput(mission('Research Summary'));
 const headings=deliverableProfiles['Research Summary'].headings;
 const pack=(ids:string[],gaps:string[])=>({summary:'Harbor Ledger sources.',sections:[{feature:'evidence' as const,title:'Evidence',content:'Harbor Ledger.',evidenceIds:ids.slice(0,200)}],gaps,formattedReport:{format:'Research Summary' as const,sections:headings.map(title=>({title,content:'Harbor Ledger.',evidenceIds:ids.slice(0,200)}))}});
 const two=[{id:'e1'},{id:'e2'}];
 verifyConsolidation(input,two,pack(['e1','e2'],[]));
 assert.throws(()=>verifyConsolidation(input,two,pack(['e1'],[])),/cite every validated source/);
 const many=Array.from({length:201},(_,index)=>({id:`e${index}`}));
 const cited=many.slice(0,200).map(item=>item.id);
 assert.throws(()=>verifyConsolidation(input,many,pack(cited,[])),/does not cite/);
 verifyConsolidation(input,many,pack(cited,['1 validated source is not cited.']));
 const legacy=localMissionInput({...mission(),expectedDeliverable:undefined});
 verifyConsolidation(legacy,two,{summary:'Recorded.',sections:[{feature:'evidence' as const,title:'Evidence',content:'Recorded.',evidenceIds:['e1']}],gaps:[]});
});

test('format and specifics edits invalidate preparation without becoming user objective or grounded descriptors',()=>{
 const before={...mission(),intake:{axiomEnabled:true,prompt:{master:'Controlled master prompt.',task:'Controlled task prompt.',rubric:'Controlled quality rubric.',model:'controlled',generatedAt:date},qualificationId:'saved-receipt'}};
 const changed=humanDraftEdit(before,{...before,expectedDeliverable:{format:'Talking Points',specifics:'Five concise points.'}});assert.notEqual(intakeFingerprint(before),intakeFingerprint(changed));assert.equal(changed.intake?.prompt,undefined);assert.equal(changed.intake?.qualificationId,undefined);assert.equal(missionRequestText(before),missionRequestText(changed));
 const cleared=humanDraftEdit(changed,{...changed,expectedDeliverable:{...changed.expectedDeliverable!,specifics:''}});assert.equal(cleared.expectedDeliverable?.specifics,'');assert.notEqual(intakeFingerprint(changed),intakeFingerprint(cleared));
});

test('saved result format survives parsing and completion never accepts missing or invented report citations',()=>{
 const result={...report('Decision Paper'),evidence:[{id:'e1',text:'Ferry maintenance.',invocationId:'i1',agentId:'a3',taskId:'t1'}],qa:{status:'passed' as const,reviewedAt:date},generatedAt:date};
 const run=runSchema.parse({id:'m1',requestId:'00000000-0000-4000-8000-000000000001',status:'completed',createdAt:date,updatedAt:date,stages:[],agents:[],blockers:[],result});assert(hasReviewedMissionResult(run));assert.equal(run.result?.formattedReport?.format,'Decision Paper');
 const additional={...report('Decision Paper'),formattedReport:{...formatted('Decision Paper'),sections:formatted('Decision Paper').sections.map(section=>({...section,evidenceIds:['e2']}))}};assert.deepEqual([...reportCitationIds(additional)],['e1','e2']);
 run.result!.formattedReport!.sections[0].evidenceIds=['invented'];assert.equal(hasReviewedMissionResult(run),false);
 const malformed=formatted('Decision Paper');malformed.sections[0].evidenceIds=[];assert.equal(formattedReportSchema.safeParse(malformed).success,false);
 const saved=workspaceSchema.parse({...initialWorkspace,briefing:{result:{...briefing,formattedReport:formatted('Talking Points')},generatedAt:date,modelLabel:'controlled',billing:'tracegrid-axiomforge',missionName:'Earlier mission',evidenceMode:'runtime-evidence'}});assert.equal(saved.briefing?.result.formattedReport?.format,'Talking Points');assert.equal(saved.draft.expectedDeliverable,undefined);
});

async function mockCreditCalls(run:(calls:any[],setOutput:(value:unknown,name?:string)=>void)=>Promise<void>){
 const original=globalThis.fetch,base=process.env.TEABLE_AI_API_BASE_URL,key=process.env.TEABLE_AI_API_KEY;const calls:any[]=[];let output:unknown={...briefing,formattedReport:formatted('Decision Paper')},toolName='submit_executive_briefing';process.env.TEABLE_AI_API_BASE_URL='https://controlled-credit.test';process.env.TEABLE_AI_API_KEY='controlled-key';
 globalThis.fetch=async(input,init)=>{const url=input instanceof Request?input.url:String(input);if(url.endsWith('/models'))return Response.json({models:[{model:'controlled-credit',label:'Controlled credit model',isInstance:true}]});assert.equal(url,'https://controlled-credit.test/v1/messages');calls.push(JSON.parse(String(init?.body)));return Response.json({id:'controlled',type:'message',role:'assistant',model:'controlled-credit',content:[{type:'tool_use',id:'controlled-tool',name:toolName,input:accountedResult(calls.at(-1),output)}],stop_reason:'tool_use',stop_sequence:null,usage:{input_tokens:10,output_tokens:10}});};
 try{await run(calls,(value,name)=>{output=value;if(name)toolName=name;});}finally{globalThis.fetch=original;if(base===undefined)delete process.env.TEABLE_AI_API_BASE_URL;else process.env.TEABLE_AI_API_BASE_URL=base;if(key===undefined)delete process.env.TEABLE_AI_API_KEY;else process.env.TEABLE_AI_API_KEY=key;}
}

test('credit-powered report generation receives the format and specifics and rejects a missing or wrong report without retry',async()=>{
 await mockCreditCalls(async(calls,setOutput)=>{const saved=await generateBriefing(mission(),context);assert.equal(saved.result.formattedReport?.format,'Decision Paper');assert.equal(saved.billing,'tracegrid-axiomforge');assert.equal(calls.length,1);assert.match(JSON.stringify(calls[0].messages),/operations director/);assert.match(JSON.stringify(calls[0].messages),/Decision Required/);assert(calls[0].tools[0].input_schema.properties.result.required.includes('formattedReport'));
  setOutput(briefing);await assert.rejects(()=>generateBriefing(mission(),context),/selected deliverable/);assert.equal(calls.length,2);
  setOutput({...briefing,formattedReport:formatted('Talking Points')});await assert.rejects(()=>generateBriefing(mission(),context),/selected deliverable/);assert.equal(calls.length,3);
 });
});

test('Conductor consolidation and QA receive format guidance, original scope and governed run context',async()=>{
 await mockCreditCalls(async(calls,setOutput)=>{const current=mission();const cognitive:CognitiveContext={agent:{id:'a1',name:'Mission Conductor',task:'Consolidate the requested intelligence.',expertise:['Analysis'],status:'ready',toolIds:[]},input:localMissionInput(current),mission:current,review:context.review,configuration:context.configuration,signal:AbortSignal.timeout(20000)};
  setOutput(report('Decision Paper'),'record_stage');const result=await conductorClients.generate('consolidate',{evidence:context.evidence},cognitive);verifyConsolidation(cognitive.input,[{id:'e1'}],result);assert(calls[0].tools[0].input_schema.properties.result.required.includes('formattedReport'));assert.match(calls[0].system,/Decision Required/);assert.match(calls[0].system,/Independent QA must review both/);assert.match(JSON.stringify(calls[0].messages),/mandatoryLearning/);assert(!calls[0].system.includes(current.expectedDeliverable!.specifics));assert.equal(JSON.parse(calls[0].messages[0].content.split('\nINTAKE ACCOUNTING INDEX:')[0]).input.missionRequest.expectedDeliverable.specifics,current.expectedDeliverable!.specifics);
  setOutput({passed:true,issues:[],evidenceIds:['e1']});await conductorClients.generate('qa',{result},cognitive);assert(!calls[1].tools[0].input_schema.properties.result.required.includes('formattedReport'));assert.match(calls[1].system,/Decision Paper/);assert.deepEqual(JSON.parse(calls[1].messages[0].content.split('\nINTAKE ACCOUNTING INDEX:')[0]).input.features,{evidence:true});
 });
});
