import {accountedResult} from './context-fixtures';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { keywordInputSchema,enteredSearchTarget,searchTargetsSchema,currentSearchHintsSchema,proposedKeywords } from '../lib/tracegrid/search-hints';
import { emptyMission,missionDraftSchema } from '../lib/tracegrid/intelligence-types';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import { initialWorkspace,workspaceSchema,workspacePatchSchema,type Commit,type Journal } from '../lib/tracegrid/runtime/persistence-types';
import { humanDraftEdit,groundSourceReview,applySourcePrefill } from '../lib/tracegrid/intake/prefill';
import { applyChatPrefill } from '../lib/tracegrid/intake/chat-prefill';
import { prefillFields } from '../lib/tracegrid/intake/prefill-contracts';
import { intakeFingerprint,missionReadinessErrors } from '../lib/tracegrid/intake/draft';
import { missionRequestText } from '../lib/tracegrid/intake/qualification';
import { createDurableStore } from '../lib/tracegrid/runtime/durable-store';
import { createIntakeService } from '../lib/tracegrid/intake/service';
import { conductorClients } from '../lib/tracegrid/conductor/clients';
import type { CognitiveContext } from '../lib/tracegrid/conductor/service';
import { administrator } from './runtime-fixtures';
import { seedCommit } from './storage-fixtures';
const keywords=['Alpha','Bravo','Charlie','Delta','Echo'];
const mission=()=>missionDraftSchema.parse({...structuredClone(emptyMission),name:'Transit research',features:{evidence:true},sourceScope:{mode:'selected',sources:['web'],explicit:true},description:'Assess ferry maintenance for Seattle Transit in Seattle.',focus:['Government'],keywords});
const targets=[enteredSearchTarget('person','Alex Example'),enteredSearchTarget('place','Seattle'),enteredSearchTarget('organization','Seattle Transit'),enteredSearchTarget('thing','ferry maintenance'),enteredSearchTarget('social-url','instagram.com/controlled_profile/'),enteredSearchTarget('url','https://example.org/transit')];
function database(){const rows:Commit[]=[seedCommit()];const journal:Journal={async head(){return structuredClone(rows.at(-1)!);},async append(commit){rows.push(structuredClone(commit));},async completions(){return [];}};return {rows,store:createDurableStore(journal)};}

test('new keyword writes allow five phrases and reject excess, blanks and case-insensitive duplicates',()=>{
 assert.deepEqual(keywordInputSchema.parse([...keywords.slice(0,4),'public transit']),[...keywords.slice(0,4),'public transit']);
 for(const values of [[...keywords,'Foxtrot'],['Alpha','alpha'],[''],['x'.repeat(121)]])assert(!keywordInputSchema.safeParse(values).success);
 const legacy={...mission(),keywords:[...keywords,'Foxtrot']};assert(workspaceSchema.safeParse({...initialWorkspace,draft:legacy}).success);assert(!workspacePatchSchema.safeParse({draft:legacy}).success);assert.throws(()=>localMissionInput(legacy),/five keywords/);assert(missionReadinessErrors(legacy).some(issue=>issue.includes('five keywords')));assert.equal(legacy.keywords.length,6);
});

test('target validation supports labeled entities and URLs without accepting credentials or executable URLs',()=>{
 assert.equal(targets[4].value,'https://instagram.com/controlled_profile/');assert.deepEqual(searchTargetsSchema.parse(targets),targets);
 for(const value of ['javascript:alert(1)','https://user:password@example.org','https://example.org/?token=private','https://example.org/#fragment','https://example.org:8080/profile'])assert.throws(()=>enteredSearchTarget('social-url',value));
 assert(!searchTargetsSchema.safeParse([...targets,targets[0]]).success);assert(!searchTargetsSchema.safeParse(Array.from({length:21},(_,i)=>({kind:'person',value:`Person ${i}`}))).success);
});

test('targets reach the native mission scope without changing source categories, features or permissions',()=>{
 const draft={...mission(),searchTargets:targets,sourceScope:{mode:'selected' as const,sources:['us-government' as const],explicit:true}},input=localMissionInput(draft);
 assert.deepEqual(input.missionRequest.searchScope?.targets,targets);assert.deepEqual(input.missionRequest.searchScope?.keywords,keywords);assert.deepEqual(input.missionRequest.searchScope?.sources,['us-government']);assert.deepEqual(input.features,draft.features);assert(missionRequestText(draft).includes('Person: Alex Example'));assert(!('grants' in input));
 const saved=workspaceSchema.parse({...initialWorkspace,draft});assert.deepEqual(saved.draft.searchTargets,targets);assert.equal(localMissionInput({...mission(),searchTargets:undefined}).missionRequest.searchScope?.targets,undefined);
});

test('search-target changes and removals invalidate preparation while preserving other settings',()=>{
 const before={...mission(),searchTargets:targets,intake:{axiomEnabled:true,qualificationId:randomUUID(),prompt:{master:'A controlled master prompt.',task:'A controlled task prompt.',rubric:'A controlled quality rubric.',model:'controlled',generatedAt:new Date().toISOString()}}};
 const changed=humanDraftEdit(before,{...before,searchTargets:targets.slice(1)});assert.notEqual(intakeFingerprint(before),intakeFingerprint(changed));assert.equal(changed.intake?.qualificationId,undefined);assert.equal(changed.intake?.prompt,undefined);assert.deepEqual(changed.keywords,before.keywords);assert.deepEqual(changed.expectedDeliverable,before.expectedDeliverable);
 const cleared=humanDraftEdit(changed,{...changed,searchTargets:[]});assert.deepEqual(cleared.searchTargets,[]);assert(workspacePatchSchema.safeParse({draft:cleared}).success);
});

test('automatic keyword proposals stay within five while manual keywords and supplemental targets remain authoritative',()=>{
 const terms=[...keywords,'Foxtrot','Golf'],quote=`Assess the public report for ${terms.join(' ')}.`,base={...mission(),keywords:[],searchTargets:targets,supportingMaterial:quote,intake:{axiomEnabled:false,draft:`Search for ${quote}`}};
 const review=groundSourceReview({summary:'Controlled terms only.',descriptors:{who:null,what:null,when:null,where:null,why:null},suggestions:{...Object.fromEntries(prefillFields.map(field=>[field,null])),keywords:{value:terms,quote}}},base);
 assert.equal(review.suggestions.keywords?.value.length,5);assert.equal(applySourcePrefill(base,review,randomUUID()).keywords?.length,5);assert.deepEqual(proposedKeywords(['Alpha','alpha',...terms]),keywords);
 const chat=applyChatPrefill(base,{suggestions:{keywords:{value:terms,quote}}});assert.equal(chat.keywords?.length,5);assert.deepEqual(chat.searchTargets,targets);
 const manual=humanDraftEdit(chat,{...chat,keywords:[]});assert.deepEqual(applyChatPrefill(manual,{suggestions:{keywords:{value:terms,quote}}}).keywords,[]);
});

test('excess keywords fail before a preparation reservation, cognitive call or durable draft write',async()=>{
 const db=database();let calls=0;const invalid={...mission(),keywords:[...keywords,'Foxtrot'],intake:{axiomEnabled:true}};const client=async()=>{calls++;throw new Error('Unexpected model call');};
 const service=createIntakeService(db.store,{review:client,prompt:client});await assert.rejects(()=>service.prepare(administrator,randomUUID(),'prompt',invalid),/five keywords/);await assert.rejects(()=>db.store.saveWorkspace({draft:invalid},administrator,0),/five keywords/);assert.equal(calls,0);assert.equal(db.rows.length,1);
 const valid={...mission(),searchTargets:targets};assert(currentSearchHintsSchema.safeParse(valid).success);const saved=await db.store.saveWorkspace({draft:valid},administrator,0);assert.deepEqual(saved.draft.searchTargets,targets);assert.deepEqual(saved.draft.keywords,keywords);
});

test('Conductor receives exact search hints through the credit-powered agent request without receiving new grants',async()=>{
 const original=globalThis.fetch,base=process.env.TEABLE_AI_API_BASE_URL,key=process.env.TEABLE_AI_API_KEY,agents=process.env.TEABLE_AGENTS_API_KEY;process.env.TEABLE_AI_API_BASE_URL='https://controlled-credit.test';process.env.TEABLE_AI_API_KEY='controlled-key';process.env.TEABLE_AGENTS_API_KEY='controlled-agents-key';const calls:any[]=[];
 globalThis.fetch=async(input,init)=>{const url=input instanceof Request?input.url:String(input);if(url.endsWith('/models'))return Response.json({models:[{model:'controlled',label:'Controlled credit model',isInstance:true}]});assert.equal(url,'https://controlled-credit.test/v1/messages');calls.push(JSON.parse(String(init?.body)));return Response.json({id:'controlled',type:'message',role:'assistant',model:'controlled',content:[{type:'tool_use',id:'controlled-tool',name:'record_stage',input:accountedResult(calls.at(-1),{tasks:[],gaps:[],blockers:['No controlled tool was selected.']})}],stop_reason:'tool_use',stop_sequence:null,usage:{input_tokens:1,output_tokens:1}});};
 try{const draft={...mission(),searchTargets:targets};const context:CognitiveContext={agent:{id:'a1',name:'Mission Conductor',task:'Plan a search.',expertise:[],status:'ready',toolIds:[]},input:localMissionInput(draft),mission:draft,configuration:{runArtifacts:{system:'Controlled system',doctrine:'Controlled doctrine',spec:'Controlled spec'}},review:{agentId:'a1',reviewedAt:new Date().toISOString(),successCount:0,failureCount:0,repositoryDigest:'controlled',methodKey:'controlled',reusedSuccessKey:null,matchedFailureKeys:[],relevantSuccesses:[],relevantFailures:[]},signal:AbortSignal.timeout(15000)};await conductorClients.generate('plan',{tools:[]},context);assert.equal(calls.length,1);const payload=JSON.parse(calls[0].messages[0].content.split('\nINTAKE ACCOUNTING INDEX:')[0]);assert.deepEqual(payload.input.missionRequest.searchScope.targets,targets);assert.deepEqual(payload.input.missionRequest.searchScope.keywords,keywords);assert.deepEqual(payload.agent.toolIds,[]);assert.match(calls[0].system,/not establish identity/);assert.match(calls[0].system,/Do not start tracking/);assert(!calls[0].system.includes('Alex Example'));}finally{globalThis.fetch=original;if(base===undefined)delete process.env.TEABLE_AI_API_BASE_URL;else process.env.TEABLE_AI_API_BASE_URL=base;if(key===undefined)delete process.env.TEABLE_AI_API_KEY;else process.env.TEABLE_AI_API_KEY=key;if(agents===undefined)delete process.env.TEABLE_AGENTS_API_KEY;else process.env.TEABLE_AGENTS_API_KEY=agents;}
});
