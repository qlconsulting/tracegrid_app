import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import Ajv from 'ajv';
import {emptyMission,type Mission} from '../lib/tracegrid/intelligence-types';
import {deterministicReadiness,READINESS_METHOD} from '../lib/tracegrid/intake/readiness';
import {groundQualification,intakeInputDescriptors} from '../lib/tracegrid/intake/qualification';
import {applyChatPrefill} from '../lib/tracegrid/intake/chat-prefill';
import {progressiveIntake} from '../lib/tracegrid/intake/progressive';
import {humanDraftEdit,groundSourceReview} from '../lib/tracegrid/intake/prefill';
import {prefillFields} from '../lib/tracegrid/intake/prefill-contracts';
import {createIntakeService} from '../lib/tracegrid/intake/service';
import {intakeContext,contextReviewSchema,intakeContextIndex,assertContextReview,INTAKE_REFERENCE_RESPONSE_CONTRACT} from '../lib/tracegrid/governance/intake-context';
import {methodKey} from '../lib/tracegrid/runtime/learning';
import {nativeIntakeFixture} from './native-intake-fixtures';
import {administrator} from './runtime-fixtures';
import {readFileSync} from 'node:fs';
import {IntakeNotice,publicIntakeError} from '../lib/tracegrid/intake/public-status';

const question='What are the latest updates surrounding the war in ukraine as of today?';
const mission=():Mission=>({...structuredClone(emptyMission),description:question,intake:{axiomEnabled:true,humanFields:['description']}});
const prompt={master:'Report the latest updates surrounding the war in Ukraine as of today. Distinguish reported claims from independently supported findings.',task:'Review the current developments described in the mission.',rubric:'Respect the human scope and disclose uncertainty.',model:'controlled',generatedAt:new Date().toISOString()};
const none={who:null,what:null,when:null,where:null,why:null};

test('the country in a conflict request supplies a quoted subject and location without inventing combatants, motives or dates',()=>{
 const input=mission(),result=deterministicReadiness(input);
 assert.equal(result.ready,true);assert.equal(result.count,4);assert.equal(result.objective,question);
 assert.deepEqual(result.descriptors,{who:{value:'ukraine',quote:'ukraine',origin:'request'},what:{value:'war in ukraine',quote:'war in ukraine',origin:'request'},where:{value:'ukraine / Global',quote:'ukraine',origin:'request'},when:{value:'today',quote:'today',origin:'request'},why:null});
 assert.deepEqual(intakeInputDescriptors(input),result.descriptors);assert.equal(input.startDate,'');assert.equal(input.endDate,'');
 assert.equal(READINESS_METHOD,'grounded-intake/5');
});
test('a labeled mission-cues line fills Who, What, Where and When and leaves an unsupplied Why empty',()=>{
 const description='Produce an executive briefing on the latest news about the war in Ukraine from social media and traditional media, clearly distinguishing sourced reporting from unverified claims as of the execution date.\n\nMission cues: Who—Ukraine; What—latest news about the war in Ukraine; When—latest, as of today at execution; Where—Ukraine / Global; Why—unknown, not supplied. Do not infer an additional purpose.';
 const input=mission();input.description=description;
 const cues=intakeInputDescriptors(input);
 assert.equal(cues.who?.value,'Ukraine');
 assert.equal(cues.what?.value,'latest news about the war in Ukraine');
 assert.equal(cues.where?.value,'Ukraine / Global');
 assert.equal(cues.when?.value,'today');
 assert.equal(cues.why,null);
 assert.equal(Object.values(cues).filter(Boolean).length,4);
});
test('same-day timing and the Iran subject are inferred across authored descriptions and request chat',()=>{
 for(const time of ['same-day','same day','same‑day','same–day']){
  const description=`Provide ${time} updates on the war in Iran from mainstream media and publicly accessible social media.`;
  for(const input of [{...mission(),description},{...mission(),description:'',intake:{axiomEnabled:false,messages:[{role:'user' as const,content:description}]}}]){
   const result=deterministicReadiness(input);assert.equal(result.ready,true,description);assert.equal(result.count,4);
   assert.deepEqual(result.descriptors.who,{value:'Iran',quote:'Iran',origin:'request'});
   assert.equal(result.descriptors.where?.value,'Iran / Global');assert.equal(result.descriptors.where?.quote,'Iran');assert.equal(result.descriptors.when?.quote,time);assert.equal(result.descriptors.why,null);
   assert.equal(input.startDate,'');assert.equal(input.endDate,'');
  }
 }
});
test('a time phrase before the topic stays timing, and paired media wording selects both public groups',()=>{
 const cases=[
  ['I want to know any new updates as of today on the war in Iran from all social and traditional media outlets.','Iran','war in Iran','today',true],
  ['What are the latest updates as of today on the war in Iran?','Iran','war in Iran','today',false],
  ['I need news of this week about the conflict in Ukraine.','Ukraine','conflict in Ukraine','this week',false],
  ['Please show me any new reports during this month regarding the war in France.','France','war in France','this month',false],
  ['We would like to hear updates as of yesterday surrounding the conflict in Canada from social and traditional media outlets.','Canada','conflict in Canada','yesterday',true],
 ] as const;
 for(const [description,who,what,when,media] of cases){
  const input:Mission={...structuredClone(emptyMission),intake:{axiomEnabled:false,draft:description}};
  const result=deterministicReadiness(input);
  assert.equal(result.ready,true,description+JSON.stringify(result.descriptors));
  assert.equal(result.descriptors.who?.value,who,description);
  assert.equal(result.descriptors.what?.value,what,description);
  assert.equal(result.descriptors.where?.value,`${who} / Global`,description);
  assert.equal(result.descriptors.when?.value,when,description);
  assert.equal(result.descriptors.why,null,description);
  if(!media)continue;
  const filled=applyChatPrefill(input,groundQualification({descriptors:{who:null,what:null,when:null,where:null,why:null},objective:description,objectiveQuote:description,answer:'',chatUpdates:{suggestions:{}}},input).chatUpdates);
  const sources=filled.sourceScope?.sources??[];
  for(const id of ['facebook','x','tiktok','us-media','foreign-media','media-journals'])assert.ok(sources.includes(id),`${description} ${id}`);
  for(const id of ['whatsapp','signal','discord','telegram','wechat'])assert.equal(sources.includes(id),false,`${description} ${id}`);
  assert.ok(filled.focus?.includes('News')&&filled.focus?.includes('Social Media'),description);
 }
});
test('country subjects remain requested context and human cue clears remain final',()=>{
 const input={...mission(),description:'Prepare same-day updates on the war in Iran.'};
 const cleared=humanDraftEdit(input,{...input,intake:{...input.intake!,details:{who:'',when:''}}});
 const result=deterministicReadiness(cleared);assert.equal(result.descriptors.who,null);assert.equal(result.descriptors.when,null);assert.equal(result.ready,false);
 for(const description of ['Provide same-day updates on weather in Iran.','Prepare a briefing on tourism in France today.']){
  assert.equal(deterministicReadiness({...mission(),description}).descriptors.who,null);
 }
 assert.equal(deterministicReadiness({...input,intake:{axiomEnabled:false,autoFields:['description']}}).ready,false);
 assert.equal(deterministicReadiness({...input,description:'',supportingMaterial:input.description}).ready,false);
});
test('question extraction recognizes explicit country names without promoting arbitrary phrases to locations',()=>{
 for(const country of ['ukraine','france','Japan','Canada']){
  const input={...mission(),description:`What are the latest updates regarding war in ${country} today?`};
  const result=deterministicReadiness(input);assert.equal(result.ready,true,JSON.stringify(result));assert.equal(result.descriptors.where?.quote,country);
 }
 for(const description of ['What are the latest updates today?','What are the latest updates surrounding war in the Cloud today?','What are the required inputs for this mission today?','war in ukraine today']){
  const result=deterministicReadiness({...mission(),description});assert.equal(result.ready,false,description);
  if(description.includes('Cloud'))assert.equal(result.descriptors.where,null);
 }
});
test('source-only questions, generated questions, withdrawal and deliberate clears cannot acquire readiness',()=>{
 const input=mission();assert.equal(deterministicReadiness({...input,description:'',supportingMaterial:question}).ready,false);
 assert.equal(deterministicReadiness({...input,intake:{axiomEnabled:true,autoFields:['description']}}).ready,false);
 const cleared=humanDraftEdit(input,{...input,intake:{...input.intake!,details:{where:''}}});const result=deterministicReadiness(cleared);assert.equal(result.ready,true);assert.equal(result.count,3);assert.equal(result.descriptors.where,null);
 assert.equal(deterministicReadiness({...input,intake:{...input.intake!,messages:[{role:'user',content:'Cancel this mission.'}]}}).ready,false);
});
test('progressive question suggestions retain the human question, edits and empty relative-date fields without fabricating a receipt',()=>{
 const first=progressiveIntake(mission());assert.equal(first.description,question);assert.equal(first.name,'war in ukraine');assert.deepEqual(first.searchTargets,[{kind:'thing',value:'war in ukraine'},{kind:'place',value:'ukraine'}]);assert.equal(first.startDate,'');assert.equal(first.endDate,'');assert.equal(first.intake?.qualificationId,undefined);assert.equal(first.intake?.qualification,undefined);
 const edited=humanDraftEdit(first,{...first,name:'My chosen title',searchTargets:[],keywords:[]}),last=progressiveIntake(edited);assert.equal(last.name,'My chosen title');assert.deepEqual(last.searchTargets,[]);assert.deepEqual(last.keywords,[]);assert.equal(last.description,question);
});
test('sufficient human prompt input skips intake AI, defers learning to mission planning and preserves an owner-bound receipt',async()=>{
 const env=nativeIntakeFixture();let reviews=0,prompts=0;
 const service=createIntakeService(env.store,{review:async()=>{reviews++;throw Error('Redundant intake review');},prompt:async(input,qualified,context)=>{prompts++;assert.equal(input.description,question);assert.equal(qualified.count,4);assert.equal(context.review?.agentId,'a1');assert.equal(context.review?.scope,'agent');assert.equal(context.review?.deferred,'mission-execution');assert(context.signal);return prompt;}});
 const input=mission();input.intake!.qualification={...deterministicReadiness(input),objective:'Forged objective',count:5};
 const id=randomUUID(),result=await service.prepare(administrator,id,'prompt',input);assert.equal(result.status,'completed',result.error);assert.equal(result.readinessMethod,READINESS_METHOD);assert.equal(result.qualification?.count,4);assert.equal(result.qualification?.objective,question);assert.equal(reviews,0);assert.equal(prompts,1);assert.deepEqual(env.state.cognitiveRuns?.map(run=>run.method.family),['intake:prompt']);assert.equal(env.learning.reads.length,0);
 assert.equal((await service.prepare(administrator,id,'prompt',input)).id,id);assert.equal(prompts,1);assert.equal(env.state.invocations.length,0);assert.equal(env.state.conductorRuns?.length??0,0);
 await assert.rejects(()=>env.store.intakeRead({...administrator,subject:'foreign-owner'},id));
});
test('insufficient or generated input retains interpretation rather than using forged client readiness',async()=>{
 const env=nativeIntakeFixture();let reviews=0,prompts=0;const input={...mission(),supportingMaterial:question,intake:{axiomEnabled:true,autoFields:['description'] as ['description']}};
 const service=createIntakeService(env.store,{review:async value=>{reviews++;return deterministicReadiness(value);},prompt:async()=>{prompts++;return prompt;}});
 const result=await service.prepare(administrator,randomUUID(),'prompt',input);assert.equal(result.status,'completed',result.error);assert.equal(result.qualification?.ready,false);assert.equal(reviews,1);assert.equal(prompts,0);assert.equal(result.readinessMethod,READINESS_METHOD);
});
test('completed old incomplete prompts can be requalified while original IDs, valid prompts and uncertain operations stay intact',async()=>{
 const env=nativeIntakeFixture();let calls=0;const input=mission(),oldId=randomUUID();
 const old=await env.store.intakeBegin(administrator,oldId,'prompt',input);await env.store.intakeFinish(administrator,{...old.record,status:'completed',readinessMethod:'grounded-intake/2',qualification:{...deterministicReadiness(input),count:1,ready:false,descriptors:{...none,when:{value:'latest',quote:'latest',origin:'request'}},missing:['who','what','where','why']}});
 const service=createIntakeService(env.store,{review:async()=>{throw Error('No redundant review');},prompt:async()=>{calls++;return prompt;}});
 assert.equal((await service.prepare(administrator,oldId,'prompt',input)).qualification?.ready,false);
 const result=await service.prepare(administrator,randomUUID(),'prompt',input);assert.equal(result.status,'completed',result.error);assert.equal(result.qualification?.count,4);assert.notEqual(result.id,oldId);assert.equal(calls,1);
 env.state.intakeOperations!.find(record=>record.id===result.id)!.readinessMethod='grounded-intake/2';assert.equal((await service.prepare(administrator,randomUUID(),'prompt',input)).id,result.id);assert.equal(calls,1);assert.equal((await env.store.intakeRead(administrator,oldId)).qualification?.ready,false);
});

test('prompt uncertainty keeps the original operation; only an explicit new attempt regenerates',async()=>{
 const env=nativeIntakeFixture();let calls=0;const service=createIntakeService(env.store,{review:async()=>{throw Error('No redundant review');},prompt:async()=>{calls++;throw Error('Controlled connection loss');}});
 const id=randomUUID(),input=mission(),first=await service.prepare(administrator,id,'prompt',input);assert.equal(first.status,'indeterminate');assert.equal(first.prompt,undefined);const history=structuredClone(env.learning.entries);
 const again=await service.prepare(administrator,id,'prompt',input);assert.equal(again.id,id);assert.equal(again.status,'indeterminate');assert.equal(calls,1);assert.deepEqual(env.learning.entries,history);assert.equal(env.state.invocations.length,0);
 const retry=randomUUID();assert.equal((await service.prepare(administrator,retry,'prompt',input)).id,retry);assert.equal(calls,2);assert.equal(env.state.intakeOperations!.find(item=>item.id===id)!.status,'indeterminate');assert.equal(env.state.invocations.length,0);
});
test('unreadable learning no longer blocks intake preparation; it is read at mission planning',async()=>{
 const env=nativeIntakeFixture();let calls=0;env.learning.read=async()=>{throw Error('Controlled unavailable learning');};
 const service=createIntakeService(env.store,{review:async()=>{throw Error('No redundant review');},prompt:async()=>{calls++;return prompt;}});
 const result=await service.prepare(administrator,randomUUID(),'prompt',mission());assert.equal(result.status,'completed',result.error);assert.equal(calls,1);assert.equal(env.state.cognitiveRuns?.length,1);
});

const referenceMission=():Mission=>({...mission(),description:'Review Seattle ferry maintenance on commuter routes.',contentSource:{name:'Ferry reference',kind:'text',inputPurpose:'source-material',text:'Seattle ferry maintenance continues on commuter routes. Transit officials describe the work and service schedule.'},supportingMaterial:'Madrid hospital staff describe new surgical equipment and patient research.'});
const receipt=(context:ReturnType<typeof intakeContext>)=>({consideredFields:context.fields.filter(field=>field.state!=='inactive').map(field=>field.id),references:context.references.map(ref=>({id:ref.id,use:'retain-reference',reason:'Retain as unverified material without expanding scope.',quotes:[] as string[]}))});
test('the actual model schema only permits current reference IDs, eligible uses and required application quotes',()=>{
 const context=intakeContext(referenceMission()),schema=contextReviewSchema(context),validate=new Ajv({strict:false}).compile(schema),valid=receipt(context);
 assert(validate(valid));assert.deepEqual(intakeContextIndex(context).references[1].allowedUses,['validate-only','retain-reference']);
 const unknown=structuredClone(valid);unknown.references[0].id='invented-reference';assert.equal(validate(unknown),false);
 const ineligible=structuredClone(valid);ineligible.references[1].use='apply-context';ineligible.references[1].quotes=['Madrid hospital staff'];assert.equal(validate(ineligible),false);
 const missingQuote=structuredClone(valid);missingQuote.references[0].use='apply-context';assert.equal(validate(missingQuote),false);
 const applied=structuredClone(missingQuote);applied.references[0].quotes=['Seattle ferry maintenance continues on commuter routes.'];assert(validate(applied));assert.doesNotThrow(()=>assertContextReview(context,applied));
 const noReferences=intakeContext(mission());assert(new Ajv({strict:false}).compile(contextReviewSchema(noReferences))(receipt(noReferences)));
});
test('reference diagnostics distinguish rejection categories without returning source text or weakening scope checks',()=>{
 const context=intakeContext(referenceMission()),valid=receipt(context);
 const change=(mutate:(value:ReturnType<typeof receipt>)=>void,code:string)=>{const value=structuredClone(valid);mutate(value);assert.throws(()=>assertContextReview(context,value),error=>error instanceof Error&&error.message.includes(code)&&!error.message.includes('Madrid hospital'));};
 change(value=>{value.references[0].id='secret-reference-identifier';},'unknown-reference-id');
 change(value=>{value.references[1]=structuredClone(value.references[0]);},'duplicate-reference-id');
 change(value=>{value.references[0].reason='short';},'invalid-reference-reason');
 change(value=>{value.references[0].use='eligible-context';},'invalid-reference-use');
 change(value=>{value.references[1].use='apply-context';},'reference-not-eligible');
 change(value=>{value.references[0].use='apply-context';},'reference-quote-required');
 change(value=>{value.references[0].use='apply-context';value.references[0].quotes=['Fabricated quote with private-looking content'];},'reference-quote-not-found');
 const contextWithSecondSubject=intakeContext({...referenceMission(),contentSource:{...referenceMission().contentSource!,text:referenceMission().contentSource!.text+' Madrid Hospital reports surgical equipment.'}}),outOfScope=receipt(contextWithSecondSubject);outOfScope.references[0].use='apply-context';outOfScope.references[0].quotes=['Madrid Hospital reports surgical equipment.'];assert.throws(()=>assertContextReview(contextWithSecondSubject,outOfScope),/reference-quote-out-of-scope/);
 assert.throws(()=>assertContextReview(context,{...valid,ignored:true}),/unknown accounting fields/);assert.throws(()=>assertContextReview(context,{...valid,consideredFields:[]}),/every provided intake/);
});
test('revised cue and source methods explicitly address the two observed failures without reusing their procedures',async()=>{
 for(const [phase,key] of [['cues','d103d955cfb57f234a3fb5b26d75b39b0e8241085c10b8e43946780ec58e0eb1'],['source-review','8a6c8950d86673b76d65b7d2569db836f2bae59368c687c4a9bb13f76a671698']] as const){
  const env=nativeIntakeFixture(),input=referenceMission();
  const service=createIntakeService(env.store,{review:async value=>deterministicReadiness(value),prompt:async()=>prompt,sourceReview:async value=>groundSourceReview({summary:'The supplied ferry reference remains unverified.',descriptors:none,suggestions:Object.fromEntries(prefillFields.map(field=>[field,null]))},value)});
  const result=await service.prepare(administrator,randomUUID(),phase,input);assert.equal(result.status,'completed',result.error);const method=env.state.cognitiveRuns![0].method;assert(method.addressesFailures.includes(key));assert.notEqual(methodKey(method),key);assert.equal((method.contract as Record<string,unknown>).referenceAccounting,INTAKE_REFERENCE_RESPONSE_CONTRACT);assert.match(method.revisionReason,/historic payload was not retained/);assert.equal(env.state.invocations.length,0);
 }
});
test('quantified information requests are the human objective and keep their quoted cues',()=>{
 // Quintin's run on 2026-10-14 used the first wording. "all" before "recent updates" hid the request, so the attached
 // article set the mission and the run stopped as nonsense.
 const cases=[
  ['I want all recent updates surrounding the war in iran from traditional and social media news outlets as of today','war in Iran','Iran / Global','today'],
  ['I want all the latest news about the war in Iran.','war in Iran','Iran / Global','latest'],
  ['Give me all updates on the war in Iran today.','war in Iran','Iran / Global','today'],
  ['I need every update about the conflict in Ukraine this week.','conflict in Ukraine','Ukraine / Global','this week'],
  ['Show me the most recent updates regarding the war in Iran.','war in Iran','Iran / Global','recent'],
  ['I want all of the latest developments related to the war in Israel.','war in Israel','Israel / Global','latest'],
  ['We need all coverage pertaining to the conflict in Canada this week.','conflict in Canada','Canada / Global','this week'],
  ['Tell me the latest headlines about the war in Sudan.','war in Sudan','Sudan / Global','latest'],
 ] as const;
 for(const [request,what,where,when] of cases){
  const inputs:Mission[]=[{...structuredClone(emptyMission),intake:{axiomEnabled:false,draft:request}},{...structuredClone(emptyMission),intake:{axiomEnabled:false,messages:[{role:'user',content:request}]}}];
  for(const input of inputs){
   const result=deterministicReadiness(input);
   assert.equal(result.ready,true,request+JSON.stringify(result.clarifications));
   assert.equal(result.objective,request);
   assert.equal(result.descriptors.what?.value,what,request);
   assert.equal(result.descriptors.where?.value,where,request);
   assert.equal(result.descriptors.when?.value,when,request);
   assert.ok(result.descriptors.who,request);
   assert.equal(result.descriptors.why,null,request);
  }
 }
});
test('a coherent human request is not called nonsense because of how the model worded its objective',()=>{
 const request='I want all recent updates surrounding the war in iran from traditional and social media news outlets as of today';
 const conversation=(...turns:string[]):Mission=>({...structuredClone(emptyMission),intake:{axiomEnabled:false,messages:turns.flatMap(content=>[{role:'user' as const,content},{role:'assistant' as const,content:'Noted.'}])}});
 const terse=(input:Mission,objective:string,objectiveQuote:string)=>groundQualification({descriptors:none,objective,objectiveQuote,answer:'',chatUpdates:{suggestions:{}}},input);
 const nonsense=(result:ReturnType<typeof terse>)=>result.clarifications.some(item=>/Nonsense cannot start a run/.test(item));
 const kept=terse(conversation(request),'Iran war updates','iran');
 assert.equal(kept.objective,request);assert.equal(kept.objectiveQuote,request);assert.equal(kept.ready,true,JSON.stringify(kept.clarifications));assert.equal(nonsense(kept),false);
 // Only a recognized request that holds the model's quotation replaces it. A statement, a greeting, a question about the
 // intake and an older request that does not hold the quotation never become the objective this way.
 for(const [input,objective,quote] of [
  [conversation('Our team needs a current picture of Houthi attacks against Saudi infrastructure.'),'Track Houthi attacks against Saudi infrastructure','Houthi attacks against Saudi infrastructure'],
  [conversation('Hello there, how are you doing today?'),'Hello there','Hello there'],
  [conversation('I want all updates on the war in Iran today.','Actually, our team needs a current picture of Houthi attacks against Saudi infrastructure instead.'),'Track Houthi attacks against Saudi infrastructure','Houthi attacks against Saudi infrastructure'],
  [conversation('zorblat quexing frimble daxot'),'zorblat quexing','zorblat quexing'],
 ] as const){const result=terse(input,objective,quote);assert.notEqual(result.objective?.startsWith('I want all updates'),true);assert.equal(result.ready,false,JSON.stringify(result.objective));assert.ok(nonsense(result),JSON.stringify(result.clarifications));}
 // The new request words withdraw a request as the old ones do, and a question about the intake is still not an objective.
 for(const withdrawal of ['Stop the headlines on the war in Iran.',"Don't send any more coverage of the war in Iran."]){
  const input=conversation('I want all headlines on the war in Iran today.',withdrawal);const result=deterministicReadiness(input);
  assert.equal(result.ready,false,withdrawal);assert.equal(result.objective,null,withdrawal);
 }
 for(const question of ['Tell me the details of the mission settings.','I need more information about how this app works.','Help me understand the required inputs.'])assert.equal(deterministicReadiness(conversation(question)).objective,null,question);
});
test("a stated request's own cues outrank cues quoted from an attached article",()=>{
 const article='Live updates: Iran-backed Houthi rebels in Yemen launched a new drone and missile attack on Saudi Arabia on Tuesday, Saudi officials said. The Houthi movement warned that attacks on Saudi airports and oil infrastructure would continue as the Mideast war spreads. Saudi air defenses intercepted several drones over Riyadh, the Saudi Press Agency reported. Houthi spokesman Yahya Saree described the attacks as a response to Saudi aggression.';
 const cue=(value:string)=>({value,quote:value,origin:'source' as const});
 const sourced:Mission={...structuredClone(emptyMission),supportingMaterial:article};
 const review=groundSourceReview({summary:'Houthi attacks on Saudi Arabia.',descriptors:{who:cue('Houthi movement'),what:cue('drone and missile attack on Saudi Arabia'),when:cue('Tuesday'),where:cue('Saudi Arabia'),why:cue('a response to Saudi aggression')},suggestions:Object.fromEntries(prefillFields.map(field=>[field,null]))} as never,sourced);
 const request='I want all recent updates surrounding the war in iran from traditional and social media news outlets as of today';
 const input:Mission={...sourced,intake:{axiomEnabled:false,sourceReview:review,messages:[{role:'user',content:request}]}};
 const result=groundQualification({descriptors:{who:cue('Houthi movement'),what:cue('drone and missile attack on Saudi Arabia'),when:cue('Tuesday'),where:cue('Saudi Arabia'),why:null},objective:request,objectiveQuote:request,answer:'',chatUpdates:{suggestions:{}}},input);
 assert.equal(result.ready,true);assert.equal(result.objective,request);
 assert.equal(result.descriptors.what?.value,'war in Iran');assert.equal(result.descriptors.what?.origin,'request');
 assert.equal(result.descriptors.where?.value,'Iran / Global');assert.equal(result.descriptors.when?.value,'today');
 assert.equal(result.descriptors.who?.origin,'request');
 // Without the request, the article's grounded cues stay. A typed mission name is a label, not the request, so it does not
 // replace them either.
 const named=groundQualification({descriptors:{who:null,what:null,when:cue('Tuesday'),where:cue('Saudi Arabia'),why:null},objective:null,objectiveQuote:null,answer:'',chatUpdates:{suggestions:{}}},{...sourced,name:'Monitor the war in Iran today',intake:{axiomEnabled:false,humanFields:['name']}});
 assert.equal(named.descriptors.where?.value,'Saudi Arabia');assert.equal(named.descriptors.when?.value,'Tuesday');
 // A cue the request leaves empty may still come from the article, and a person's own cue edit stays final.
 const locked:Mission={...input,intake:{...input.intake!,details:{where:'Riyadh'},humanCues:['where']}};
 const lockedResult=groundQualification({descriptors:none,objective:request,objectiveQuote:request,answer:'',chatUpdates:{suggestions:{}}},locked);
 assert.equal(lockedResult.descriptors.where?.value,'Riyadh');
});
test('the request workspace shows TraceGrid readiness wording instead of a source preparation error',()=>{
 const clarification='Rewrite the objective as a meaningful request. Nonsense cannot start a run.';
 assert.equal(publicIntakeError(new IntakeNotice(clarification)),clarification);
 assert.equal(publicIntakeError(new IntakeNotice('This review ended without a confirmed result. Your inputs are retained. Retry the request to start a new review.')),'This review ended without a confirmed result. Your inputs are retained. Retry the request to start a new review.');
 // Upstream text is still never shown.
 assert.equal(publicIntakeError(new Error('debug-provider-marker: upstream body'),'fallback'),'fallback');
 assert.equal(publicIntakeError(Object.assign(new Error('debug-provider-marker: upstream body'),{name:'IntakeNotice'}),'fallback'),'fallback');
 const component=readFileSync('components/tracegrid/GroundedRequest.tsx','utf8');
 assert.match(component,/throw new IntakeNotice\(result\.qualification\.clarifications\.join/);
 assert.match(component,/setRequestError\(requestFailure\(error\)\)/);
 assert.doesNotMatch(component,/throw new Error\(/);
});
