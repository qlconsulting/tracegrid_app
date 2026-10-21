import assert from 'node:assert/strict';
import { test } from 'node:test';
import { missionDraftSchema,missionSchema } from '../lib/tracegrid/intelligence-types';
import { initialWorkspace } from '../lib/tracegrid/runtime/persistence-types';
import { missionWindow,missionDateBoundary } from '../lib/tracegrid/intake/window';
import { submittedDraft,missionReadinessErrors,intakeFingerprint } from '../lib/tracegrid/intake/draft';
import { missionRequestText,sourceText } from '../lib/tracegrid/intake/qualification';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
const mission=()=>missionDraftSchema.parse({...structuredClone(initialWorkspace.draft),name:'Ferry assessment',description:'Assess ferry disruptions for Seattle commuters.',focus:['Government']});
test('deliberately empty source and feature selections can be saved but never launched',()=>{
 const draft=missionDraftSchema.parse({...mission(),features:{evidence:false,export:true},sourceScope:{mode:'selected',sources:[],explicit:true}});
 assert.equal(missionSchema.safeParse(draft).success,false);
 const errors=missionReadinessErrors(draft);assert(errors.some(error=>error.includes('analytical output')));assert(errors.some(error=>error.includes('source category')));
 assert.throws(()=>localMissionInput(draft));
});
test('direct mission direction is included once and remains separate from reference evidence',()=>{
 const request='Determine ferry maintenance consequences for Seattle next week.';
 const draft=missionDraftSchema.parse({...mission(),description:request,intake:{axiomEnabled:false,sourceDrafts:{tab:'text',purpose:'mission-request',text:'Preserved independent source notes.',url:'https://example.org/notice',request}}});
 assert.equal(missionRequestText(draft),request);assert.equal(sourceText(draft),'');
 assert.notEqual(intakeFingerprint(draft),intakeFingerprint({...draft,intake:{...draft.intake!,sourceDrafts:{...draft.intake!.sourceDrafts!,request:request+' Narrow the analysis to passengers.'}}}));
 assert.equal(draft.intake?.sourceDrafts?.text,'Preserved independent source notes.');
});
test('review preparation retains every user message and appending the assistant keeps its receipt stable',()=>{
 const messages=Array.from({length:30},(_,index)=>({role:index%2?'assistant' as const:'user' as const,content:`Retained instruction ${index}`}));
 const draft=missionDraftSchema.parse({...mission(),intake:{axiomEnabled:false,messages,draft:'New human direction for this assessment.'}});
 const prepared=submittedDraft(draft);assert.equal(prepared.intake?.messages?.length,29);
 assert.deepEqual(prepared.intake?.messages?.filter(message=>message.role==='user').slice(0,-1),messages.filter(message=>message.role==='user'));
 const answered={...prepared,intake:{...prepared.intake!,messages:[...prepared.intake!.messages!,{role:'assistant' as const,content:'The current request is grounded.'}]}};
 assert.equal(intakeFingerprint(prepared),intakeFingerprint(answered));assert.equal(missionDraftSchema.safeParse(answered).success,true);
});
test('specific local times and legacy whole days preserve timezone boundaries while unpaired suggestions stay inactive',()=>{
 assert.equal(missionDateBoundary('2026-09-24','America/Los_Angeles',false,'09:30'),'2026-09-24T16:30:00.000Z');
 assert.equal(missionDateBoundary('2026-09-24','America/Los_Angeles',true,'17:45'),'2026-09-25T00:45:00.000Z');
 assert.equal(missionDateBoundary('2026-09-24','America/Los_Angeles',true),'2026-09-25T06:59:59.999Z');
 assert.throws(()=>missionDateBoundary('2026-03-08','America/Los_Angeles',false,'02:30'));
 const draft=missionDraftSchema.parse({...mission(),startDate:'2026-09-24',endDate:'',intake:{axiomEnabled:false,autoFields:['startDate','endDate']}});
 assert.deepEqual(missionWindow(draft),{start:'',end:'',timeZone:'America/Los_Angeles'});
 const paired={...draft,endDate:'2026-09-25'};assert.deepEqual(missionWindow(paired),{start:'2026-09-24T07:00:00.000Z',end:'2026-09-26T06:59:59.999Z',timeZone:'America/Los_Angeles'});
 const adopted={...paired,features:{evidence:true},sourceScope:{mode:'selected' as const,sources:['us-government' as const],explicit:true},intake:{...draft.intake!,humanFields:['startDate' as const,'endDate' as const],windowTimes:{start:'09:30',end:'17:45'}}};
 assert.deepEqual(localMissionInput(adopted).missionRequest.searchScope?.start,'2026-09-24T16:30:00.000Z');
 assert.equal(localMissionInput(adopted).missionRequest.axiomEnabled,false);
});
test('the composer accepts up to the composed request limit and rejects overflow with actionable readiness',()=>{
 const draft=missionDraftSchema.parse({...mission(),intake:{axiomEnabled:false,draft:'a'.repeat(15000)}});
 assert.equal(draft.intake?.draft?.length,15000);assert(!missionReadinessErrors(draft).some(message=>message.includes('16,000')));
 const tooLong={...draft,intake:{...draft.intake!,draft:'a'.repeat(16000)}};assert(missionReadinessErrors(tooLong).some(message=>message.includes('16,000')));
});
