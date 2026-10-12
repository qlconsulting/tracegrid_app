import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {emptyMission,missionDraftSchema,type Mission} from '../lib/tracegrid/intelligence-types';
import {deterministicReadiness} from '../lib/tracegrid/intake/readiness';
import {groundQualification} from '../lib/tracegrid/intake/qualification';
import {normalizeIntakeReviewResponse} from '../lib/tracegrid/intake/generation-response';
import {applyChatPrefill} from '../lib/tracegrid/intake/chat-prefill';
import {humanDraftEdit} from '../lib/tracegrid/intake/prefill';
import {missionReadinessErrors,parseMissionForRun,unreadableSourceNotice} from '../lib/tracegrid/intake/draft';
import {createIntakeService} from '../lib/tracegrid/intake/service';
import {localMissionInput} from '../lib/tracegrid/conductor/local-input';
import {planEnvironment,owner,ownerCaller,browserCommand,toReview,acceptReview} from './plan-review-fixtures';
import {createNativeSourceRetrievalService} from '../lib/tracegrid/source-retrieval/native-service';
import {NativeScrapeRejected} from '../lib/tracegrid/source-retrieval/native-scraper';
import {publicSourceRecovery} from '../lib/tracegrid/source-retrieval/presentation';
import {nativeIntakeFixture} from './native-intake-fixtures';
const goal='I want updates from mainstream media for today surrounding the war in Iran';
const url='https://www.reuters.com/world/middle-east/us-forces-exit-iraq-after-two-decades-leaving-opening-iran-2026-09-29/';
const none={who:null,what:null,when:null,where:null,why:null};
const input=(text=goal):Mission=>missionDraftSchema.parse({...structuredClone(emptyMission),intake:{axiomEnabled:false,messages:[{role:'user',content:text}]}});
const noPrompt=async()=>{throw Error('No prompt generation requested');};
function conversational(mission:Mission){return groundQualification(normalizeIntakeReviewResponse({answer:'Your request concerns current mainstream-media reporting. No collection has started.',chatUpdates:{suggestions:{description:{value:'Summarize same-day mainstream-media updates concerning the war in Iran.',quote:goal}}}},true),mission);}
test('the exact chat request has intent and four quoted cues in chat, direct entry, manual description and generated-description states',()=>{
 const variants=[input(),{...input(),description:'Summarize same-day mainstream-media updates concerning the war in Iran.',intake:{...input().intake!,chatFields:['description' as const]}},missionDraftSchema.parse({...emptyMission,description:goal}),missionDraftSchema.parse({...emptyMission,intake:{axiomEnabled:false,sourceDrafts:{tab:'text',purpose:'mission-request',request:goal,text:'',url:''}}})];
 for(const mission of variants){const q=deterministicReadiness(mission);assert.equal(q.ready,true,JSON.stringify(q));assert.equal(q.count,4);assert.equal(q.descriptors.who?.value,'Iran');assert.equal(q.objective,goal);assert.equal(q.descriptors.what?.value,'war in Iran');assert.equal(q.descriptors.where?.value,'Iran / Global');assert.equal(q.descriptors.where?.quote,'Iran');assert.equal(q.descriptors.when?.value,'today');assert.equal(mission.startDate,'');assert.equal(mission.endDate,'');}
});
test('common information requests recognize the named country without inventing combatants, dates or Why',()=>{
 for(const text of ['I need current news about the war in Ukraine today.','Please show me updates about the conflict in Iran today.','We would like a briefing on war in France this week.','Summarize news about the war in Canada today.']){const q=deterministicReadiness(input(text));assert.equal(q.ready,true,text+JSON.stringify(q));assert.equal(q.count,4);assert.equal(q.descriptors.where?.value,`${q.descriptors.who?.value} / Global`);assert.equal(q.descriptors.why,null);}
 for(const text of ['I want updates.','I want news about blorflap zxqzz today.','I do not want updates about the war in Iran today.','How do I fill the intake form?'])assert.equal(deterministicReadiness(input(text)).ready,false,text);
 const stated='I want an update on the current War in Iran as of today from traditional and social media sources.';
 const statedMission=input(stated),statedReadiness=deterministicReadiness(statedMission);
 assert.equal(statedReadiness.ready,true,JSON.stringify(statedReadiness));assert.equal(statedReadiness.count,4);assert.equal(statedReadiness.descriptors.who?.value,'Iran');assert.equal(statedReadiness.descriptors.what?.value,'current War in Iran');assert.equal(statedReadiness.descriptors.where?.value,'Iran / Global');assert.equal(statedReadiness.descriptors.where?.quote,'Iran');assert.equal(statedReadiness.descriptors.when?.value,'today');assert.equal(statedReadiness.descriptors.why,null);
 const onlyWhen=groundQualification({descriptors:{who:null,what:null,when:{value:'as of today',quote:'as of today',origin:'request'},where:null,why:null},objective:stated,objectiveQuote:stated,answer:'The request names the conflict and the sources.',chatUpdates:{suggestions:{}}},statedMission);
 assert.equal(onlyWhen.descriptors.when?.value,'as of today');assert.equal(onlyWhen.descriptors.who?.value,'Iran');assert.equal(onlyWhen.descriptors.what?.value,'current War in Iran');assert.equal(onlyWhen.descriptors.where?.value,'Iran / Global');assert.equal(onlyWhen.descriptors.why,null);
 const filled=applyChatPrefill(statedMission,onlyWhen.chatUpdates);assert.deepEqual(filled.focus,['Social Media','News']);
 const sources=filled.sourceScope?.sources??[];
 for(const id of ['facebook','instagram','x','threads','bluesky','tiktok','youtube','linkedin','reddit','snapchat','pinterest','twitch','mastodon','weibo','vk','line','us-media','foreign-media','us-local','foreign-local','media-journals'])assert.ok(sources.includes(id),id);
 for(const id of ['whatsapp','signal','discord','telegram','wechat'])assert.equal(sources.includes(id as typeof sources[number]),false,id);
 const tiktok='I want updates on the war in Iran today from TikTok.';
 const named=applyChatPrefill(input(tiktok),groundQualification({descriptors:none,objective:tiktok,objectiveQuote:tiktok,answer:'',chatUpdates:{suggestions:{}}},input(tiktok)).chatUpdates);
 assert.deepEqual(named.sourceScope?.sources,['tiktok']);assert.deepEqual(named.focus,[]);
 const weather=deterministicReadiness(input('Provide same-day updates on weather in Iran.'));assert.equal(weather.descriptors.who,null);assert.equal(weather.descriptors.where?.value,'Iran');assert.equal(weather.descriptors.why,null);
 const described='Provide a current update on the conflict involving Iran using traditional news reporting and public social-media sources, separating corroborated reporting from unverified claims.';
 const describedReadiness=deterministicReadiness(missionDraftSchema.parse({...emptyMission,description:described}));
 assert.equal(describedReadiness.descriptors.who?.value,'Iran');assert.equal(describedReadiness.descriptors.what?.value,'conflict involving Iran');assert.equal(describedReadiness.descriptors.where?.value,'Iran / Global');assert.equal(describedReadiness.descriptors.why,null);
});
test('a conversational answer that omits optional cues still fills supported fields and returns truthful readiness',()=>{
 const mission=input(),q=conversational(mission);assert.equal(q.ready,true);assert.equal(q.count,4);assert.equal(q.objective,goal);const next=applyChatPrefill(mission,q.chatUpdates);assert(next.name);assert(next.description);assert(next.keywords?.includes('war in Iran'));assert(next.searchTargets?.some(target=>target.kind==='place'&&target.value==='Iran'));assert.deepEqual(next.focus,['News']);assert.equal(next.confidence,null);assert.equal(next.priority,null);assert.equal(next.timeZone,undefined);assert.equal(next.outputLanguage,undefined);assert.equal(next.startDate,'');
 const edited=humanDraftEdit(next,{...next,name:'My chosen title',focus:[],intake:{...next.intake!,details:{where:''}}});const updated=applyChatPrefill(edited,q.chatUpdates);assert.equal(updated.name,'My chosen title');assert.deepEqual(updated.focus,[]);const ready=deterministicReadiness(updated);assert.equal(ready.descriptors.where,null);assert.equal(ready.count,3);assert.equal(ready.ready,true);
});
test('generated source intent cannot become human authority through conversational normalization',()=>{
 const mission=missionDraftSchema.parse({...emptyMission,description:goal,supportingMaterial:'The public report describes war coverage in Iran today.',intake:{axiomEnabled:false,autoFields:['description']}});const q=groundQualification({descriptors:none,objective:null,objectiveQuote:null,answer:'This source can inform a proposed mission.',chatUpdates:{suggestions:{}}},mission);assert.equal(q.ready,false);assert.equal(q.objective,null);
 const cancelled=input();cancelled.intake!.messages!.push({role:'user',content:'Cancel this mission.'});assert.equal(groundQualification({descriptors:deterministicReadiness(input()).descriptors,objective:goal,objectiveQuote:goal,answer:'',chatUpdates:{suggestions:{}}},cancelled).ready,false);
});
test('chat-derived readiness reaches an approval plan with optional labels and outputs deliberately blank, then executes only after approval',async()=>{
 const report='The public report describes current media coverage of the war in Iran.';
 const env=planEnvironment((phase,payload)=>phase==='validate'?{passed:true,findings:payload.evidence.map((item:{id:string})=>({evidenceId:item.id,relevant:true,quote:report,sourceUrl:'https://evidence.example.org/report',sourceCategory:'web',publishedAt:null,publishedAtQuote:null,governance:{claim:report,sourceWeight:'Moderate',weightingRationale:'The original source describes its own reporting.',evidenceStatus:'Validated',independenceStatus:'Unknown',validationStatus:'Validated',confidenceContribution:'Slightly Increases'}})),issues:[]}:phase==='consolidate'?{summary:report,sections:[],gaps:[]}:undefined),mission=input();
 const execute=env.adapters.api.execute.bind(env.adapters.api);env.adapters.api.execute=async(...args)=>({...await execute(...args),data:{url:'https://evidence.example.org/report',text:report}});
 mission.intake!.humanFields=['name','description','features','focus'];
 const service=createIntakeService(env.store,{review:async()=>{throw Error('No redundant review');},prompt:noPrompt});const receipt=await service.prepare(owner,randomUUID(),'qualify',mission);assert.equal(receipt.qualification?.ready,true,receipt.error);const qualified={...mission,intake:{...mission.intake!,qualification:receipt.qualification,qualificationId:receipt.id}};
 assert.deepEqual(missionReadinessErrors(qualified),[]);assert.equal(parseMissionForRun(qualified).description,'');const serialized=localMissionInput(qualified);assert.equal(serialized.missionRequest.objective,goal);assert(serialized.contentSource.text.includes(goal));assert.equal(serialized.contentSource.inputPurpose,'mission-request');assert.equal(serialized.missionRequest.searchScope?.mode,'all');assert.deepEqual(qualified.sourceScope,{mode:'selected',sources:[],explicit:false});
 for(const locked of [{mode:'selected',sources:[],explicit:true},{mode:'selected',sources:['web'],explicit:true}] as const){const constrained=localMissionInput({...qualified,sourceScope:{...locked,sources:[...locked.sources]}});assert.equal(constrained.missionRequest.searchScope?.mode,'selected');assert.deepEqual(constrained.missionRequest.searchScope?.sources,locked.sources);}
 const response=await env.handlers.POST(browserCommand({action:'start',requestId:randomUUID(),mission:qualified}));assert.equal(response.status,200,await response.clone().text());const started=await response.json();assert.equal((await toReview(env,started.run.id)).execution,'plan-review');assert.equal(env.calls,0);await acceptReview(env,started.run.id);
 let view=await env.service.view(ownerCaller,started.run.id);for(let n=0;n<35&&view.execution!=='done';n++){if(view.execution==='approval'){const record=env.state.conductorRuns!.find(run=>run.run.id===started.run.id)!;await env.store.approveTask(owner,record.workflow!.taskId!);}view=await env.service.advance(ownerCaller,started.run.id,randomUUID());}
 assert.equal(env.calls,1);assert.equal(view.run.status,'completed',JSON.stringify(view.run.blockers));
});
test('an unread public link does not stop a grounded mission and is not used as source text',()=>{
 const mission=input();mission.intake!.qualification=deterministicReadiness(mission);mission.intake!.sourceDrafts={tab:'url',url,text:'',request:'',purpose:'source-material'};
 assert.equal(missionReadinessErrors(mission).some(error=>error.includes('Retrieve the current URL')),false);
 const notice=unreadableSourceNotice(url);assert.match(notice,/was not accessible/);assert.match(notice,/was not used to construct the mission package/);assert.equal(notice.includes(url),true);
 const serialized=localMissionInput(mission);assert.equal(serialized.contentSource.text.includes(url),false);assert.equal(serialized.contentSource.inputPurpose,'mission-request');assert.equal(serialized.missionRequest.text.includes(url),false);
 const unqualified=input();unqualified.intake!.sourceDrafts={tab:'url',url,text:'',request:'',purpose:'source-material'};assert(missionReadinessErrors(unqualified).some(error=>error.includes('Retrieve the current URL')));
 mission.intake!.sourceDrafts.tab='text';mission.intake!.sourceDrafts.purpose='mission-request';assert.equal(mission.intake!.sourceDrafts.url,url);assert.deepEqual(missionReadinessErrors(mission),[]);
});
const source={name:'Readable supplied page',text:'Harbor Transit reports ferry maintenance in Vancouver today to improve passenger safety. The public report describes the current ferry service and alternative passenger routes.',url,resolvedUrl:url,retrievedAt:new Date().toISOString()};
const resolve=async()=>({address:'93.184.216.34',family:4});
test('confirmed native website block falls back once to the same bounded direct URL without exposing provider bodies',async()=>{
 const env=nativeIntakeFixture();let starts=0,reads=0;const native={dataset:async()=>'reuter_news',start:async()=>{starts++;return 'sd_confirmed';},poll:async()=>({status:'ready' as const,data:[{input:{url},error:'Target reuters.com is blocked by PRIVATE_PROVIDER. token=secret',error_code:'proxy'}]})};
 const service=createNativeSourceRetrievalService({store:env.store,native,resolve,direct:async actual=>{reads++;assert.equal(actual,url);return source;}}),id=randomUUID();const result=await service.retrievePublic(ownerCaller,id,'body',url);assert.equal(result.status,'retrieved');assert.equal(result.native?.status,'error');assert.equal(result.source?.text,source.text);assert.equal(reads,1);assert.equal(starts,1);assert(!JSON.stringify(result).includes('PRIVATE_PROVIDER'));assert(!JSON.stringify(result).includes('token='));assert.equal((await service.retrievePublic(ownerCaller,id,'body',url)).status,'retrieved');assert.equal(reads,1);assert.equal(starts,1);assert(env.state.sourceRetrievals![0].directFallback);
});
test('pending or uncertain native requests do not invoke a fallback or retrigger a scrape',async()=>{
 for(const status of ['pending','unknown'] as const){const env=nativeIntakeFixture();let starts=0,reads=0;const service=createNativeSourceRetrievalService({store:env.store,resolve,native:{dataset:async()=>'reuter_news',start:async()=>{starts++;if(status==='unknown')throw Error('Transport lost');return 'sd_pending';},poll:async()=>({status:'pending'})},direct:async()=>{reads++;return source;}});const id=randomUUID();assert.equal((await service.retrievePublic(ownerCaller,id,'body',url)).status,'indeterminate');await service.retrievePublic(ownerCaller,id,'body',url);assert.equal(starts,1);assert.equal(reads,0);}
});
test('concurrent polls reserve a single fallback and interruption remains non-replayable across service instances',async()=>{
 const env=nativeIntakeFixture();let reads=0,release!:()=>void;const wait=new Promise<void>(r=>{release=r;});let ready=false;
 const deps={store:env.store,resolve,native:{dataset:async()=>'reuter_news',start:async()=>'sd_parallel',poll:async()=>ready?{status:'error' as const,error:'blocked'}:{status:'pending' as const}},direct:async()=>{reads++;await wait;return source;}};
 const service=createNativeSourceRetrievalService(deps),id=randomUUID();await service.retrievePublic(ownerCaller,id,'body',url);ready=true;const pending=service.retrievePublic(ownerCaller,id,'body',url);for(let n=0;n<20&&!env.state.sourceRetrievals![0].directFallback;n++)await new Promise(r=>setTimeout(r,5));assert(env.state.sourceRetrievals![0].directFallback);assert.equal((await createNativeSourceRetrievalService(deps).retrievePublic(ownerCaller,id,'body',url)).status,'indeterminate');assert.equal(reads,1);const fallbackResponse=structuredClone(env.state.sourceRetrievals![0].response);const late=await env.store.sourceNativeCheckpoint(ownerCaller,env.state.sourceRetrievals![0].id,'sd_parallel',{...fallbackResponse,status:'blocked',native:{status:'error'},blockers:['Delayed native failure']},true);assert.deepEqual(late,fallbackResponse);assert.equal(env.state.sourceRetrievals![0].settled,false);release();assert.equal((await pending).status,'retrieved');
});
test('catalog outage and explicit trigger rejection can use the bounded reader; failed fallback explains source unavailability',async()=>{
 for(const mode of ['catalog','rejected','blocked'] as const){const env=nativeIntakeFixture();let starts=0,reads=0;const service=createNativeSourceRetrievalService({store:env.store,resolve,native:{dataset:async()=>{if(mode==='catalog')throw Error('Catalog unavailable');return 'reuter_news';},start:async()=>{starts++;if(mode==='rejected')throw new NativeScrapeRejected('unavailable','Request rejected',503);return 'sd_blocked';},poll:async()=>({status:'error',error:'Target blocked by provider'})},direct:async()=>{reads++;if(mode==='blocked')throw Error('Direct GET returned HTTP 401.');return source;}});const id=randomUUID(),r=await service.retrievePublic(ownerCaller,id,'body',url);assert.equal(reads,1);assert.equal(starts,mode==='catalog'?0:1);assert.equal(r.status,mode==='blocked'?'blocked':'retrieved');if(mode==='blocked'){assert.match(publicSourceRecovery(r).notice,/restricted this website/);assert.equal(r.source,undefined);await service.retrievePublic(ownerCaller,id,'body',url);assert.equal(reads,1);}}
});
