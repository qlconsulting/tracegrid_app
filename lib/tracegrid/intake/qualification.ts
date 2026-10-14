import { humanIntent } from './human-intent';
import { authoredDescription } from './description';
import { quotedQuestionCues, quotedTiming } from './question-cues';
import { descriptorKeys, qualificationModelSchema, type Qualification } from './contracts';
import type { Mission } from '../intelligence-types';
import { missionWindow } from './window';
import { groundChatUpdates,isChatField,latestChatText,requestSuggestionText } from './chat-prefill';
import { absorbReportedSubject, completeCoreSuggestions, completeSupportedIntake } from './suggestion-completion';
import { coherentCue, coherentSpan } from './coherence';
import { cueIsHumanLocked,currentSourceReview,isAutoField,sourceMaterial,unknownDetail as unknown } from './prefill';
const clean=(value:string)=>value.replace(/\s+/g,' ').trim();
const hasQuote=(haystack:string,quote:string)=>clean(quote).length>=3&&clean(haystack).toLowerCase().includes(clean(quote).toLowerCase());
import { searchTargetsText } from '../search-hints';
export function missionRequestText(mission:Mission){
 const direct=mission.intake?.sourceDrafts;
 return [...new Set([isAutoField(mission,'description')||isChatField(mission,'description')?'':authoredDescription(mission),direct?.tab==='text'&&direct.purpose==='mission-request'?direct.request:'',!isAutoField(mission,'keywords')&&!isChatField(mission,'keywords')&&mission.keywords?.length?`Keywords: ${mission.keywords.join(', ')}`:'',!isAutoField(mission,'searchTargets')&&!isChatField(mission,'searchTargets')?searchTargetsText(mission.searchTargets):'',...descriptorKeys.flatMap(key=>mission.intake?.details?.[key]?.trim()?[`${key[0].toUpperCase()+key.slice(1)}: ${mission.intake.details[key].trim()}`]:[]),...(mission.intake?.messages??[]).filter(message=>message.role==='user').map(message=>message.content),mission.intake?.draft?.trim()].map(value=>value?.trim()).filter(Boolean))].join('\n\n');
}
/** Execution keeps a conductor-filled description when the user has not written a request. A long incoherent request is left unchanged. */
export function executionRequestText(mission:Mission){
 const authored=missionRequestText(mission).trim();
 const description=mission.description?.trim()??'';
 const suggested=(isAutoField(mission,'description')||isChatField(mission,'description'))&&description.length>=10&&!authored.includes(description);
 if(!suggested||authored.length>=10&&!coherentSpan(authored))return authored;
 return [authored,description].filter(Boolean).join('\n\n');
}
export function sourceText(mission:Mission){return sourceMaterial(mission);}
export function scopeText(mission:Mission){try{const {start,end,timeZone}=missionWindow(mission);return start||end?`${start||'open start'} to ${end||'open end'} (${timeZone})`:'';}catch{return '';}}
/** Explicit form values describe requested coverage, not verified facts or access. */
export function intakeInputDescriptors(mission:Mission,targetsOnly=false):Qualification['descriptors']{
 const found:Qualification['descriptors']={who:null,what:null,when:null,where:null,why:null};
 const manual=(field:import('./prefill-contracts').PrefillField)=>!isAutoField(mission,field)&&!isChatField(mission,field);
 const put=(key:typeof descriptorKeys[number],value:string,known=false)=>{const text=value.trim();if(!found[key]&&!cueIsHumanLocked(mission,key)&&text.length>=3&&!unknown.test(text)&&(known||coherentCue(text)))found[key]={value:text.slice(0,600),quote:text.slice(0,1200),origin:'request'};};
 if(manual('searchTargets'))for(const target of mission.searchTargets??[]){if(['person','organization','social-url'].includes(target.kind))put('who',target.value,target.kind==='social-url'&&/^https?:\/\//i.test(target.value));else if(target.kind==='thing')put('what',target.value);else if(target.kind==='place')put('where',target.value);}
 if(targetsOnly)return found;
 const description=authoredDescription(mission);
 if(manual('description')&&coherentSpan(description)){
  const questionCues=quotedQuestionCues(description);
  for(const key of descriptorKeys)if(questionCues[key]&&!found[key]&&!cueIsHumanLocked(mission,key))found[key]=questionCues[key];
  if(/\b(search|assess|analy[sz]e|investigate|compare|monitor|track|find|review|examine|determine|identify)\b/i.test(description))put('what',description);
  const timing=quotedTiming(description);if(timing)put('when',timing);
 }
 if(manual('keywords'))put('what',(mission.keywords??[]).join(', '));
 if(manual('focus'))put('what',(mission.focus??[]).join(', '));
 if(manual('sourceScope')&&mission.sourceScope?.explicit&&mission.sourceScope.mode==='selected'&&mission.sourceScope.sources.length)put('where',mission.sourceScope.sources.map(value=>value==='x'?'X':value[0].toUpperCase()+value.slice(1).replaceAll('-',' ')).join(', '),true);
 return found;
}
/** The server verifies every quoted cue. Unknowns, retrieval timestamps and model guesses never count. */
export function groundQualification(value:unknown,mission:Mission):Qualification{
 const parsed=qualificationModelSchema.parse(value);const request=missionRequestText(mission);const source=sourceText(mission);const scope=scopeText(mission);const descriptors={...parsed.descriptors};
 for(const key of descriptorKeys){
  const explicit=mission.intake?.details?.[key]?.trim();
  if(cueIsHumanLocked(mission,key)){descriptors[key]=!explicit||explicit.length<3||unknown.test(explicit)||!coherentCue(explicit)?null:{value:explicit.slice(0,600),quote:explicit,origin:'request'};continue;}
  const item=descriptors[key];if(!item)continue;
  const corpus=item.origin==='request'?[request,requestSuggestionText(mission)].join('\n\n'):item.origin==='source'?source:key==='when'?scope:'';
  if(unknown.test(item.value.trim())||!hasQuote(corpus,item.quote)||!coherentCue(item.value))descriptors[key]=null;
 }
 if(!cueIsHumanLocked(mission,'when')&&scope&&!descriptors.when&&coherentCue(scope))descriptors.when={value:scope,quote:scope,origin:'scope'};
 const typed=intakeInputDescriptors(mission,true);
 for(const key of descriptorKeys)if(!descriptors[key]&&!cueIsHumanLocked(mission,key))descriptors[key]=typed[key];
 const explicit=new Set(descriptorKeys.filter(key=>cueIsHumanLocked(mission,key)));
 const review=currentSourceReview(mission);
 if(review){for(const key of descriptorKeys){if(!explicit.has(key)&&!descriptors[key]&&review.descriptors[key])descriptors[key]=review.descriptors[key];}}
 // A stated request is the mission and an attached reference supplements it: the request's own literal Who, What, When and
 // Where replace cues quoted from the source, which still fills what the request leaves empty. Human cue locks stay final.
 // Only the request itself counts: the latest chat request or direct request, and a description the person wrote.
 const stated=quotedQuestionCues([latestChatText(mission),!isAutoField(mission,'description')&&!isChatField(mission,'description')?authoredDescription(mission):''].filter(Boolean).join('\n'));
 for(const key of descriptorKeys){const own=stated[key];if(!explicit.has(key)&&own&&descriptors[key]?.origin==='source')descriptors[key]=own;}
 const suggestionSource=requestSuggestionText(mission);
 const canSuggest=coherentSpan(suggestionSource);
 const suggestions=canSuggest?groundChatUpdates(parsed.chatUpdates,mission)??{suggestions:{}}:{suggestions:{}};
 if(canSuggest){const suggestionCues=structuredClone(descriptors);absorbReportedSubject(suggestionSource,suggestionCues,'request');completeCoreSuggestions(suggestionSource,suggestions.suggestions,suggestionCues,'request');completeSupportedIntake(suggestionSource,suggestions.suggestions,suggestionCues,'request');for(const key of descriptorKeys){if(explicit.has(key))continue;const suggested=suggestionCues[key];if(!suggested)continue;const current=descriptors[key];if(!current)descriptors[key]=suggested;else if(key==='where'&&current.value&&suggested.value===`${current.value} / Global`)descriptors[key]=suggested;}}
 const inputs=intakeInputDescriptors(mission);
 for(const key of descriptorKeys)if(!descriptors[key]&&!cueIsHumanLocked(mission,key))descriptors[key]=inputs[key];
 const intent=humanIntent(mission);
 let objective=!intent.withdrawn&&parsed.objective&&parsed.objectiveQuote&&hasQuote(request,parsed.objectiveQuote)&&!unknown.test(parsed.objective)?parsed.objective:null;
 let objectiveQuote=objective?parsed.objectiveQuote:null;
 if(!objective&&intent.quote){objective=intent.quote;objectiveQuote=intent.quote;}
 // The model's wording can fail the coherence gate when the person's request does not, for example "Iran war updates" quoting
 // "iran". When the person's recognized request holds that quotation, their request is the objective. Otherwise nothing changes:
 // nonsense, a non-request and an older request that does not hold the quotation never become the objective this way.
 if(objective&&!coherentSpan(objective)&&!coherentSpan(objectiveQuote??'')&&intent.quote&&hasQuote(intent.quote,objectiveQuote??objective)){objective=intent.quote;objectiveQuote=intent.quote;}
 const objectiveCoherent=Boolean(objective)&&(coherentSpan(objective)||coherentSpan(objectiveQuote??''));
 const count=descriptorKeys.filter(key=>descriptors[key]).length;const missing=descriptorKeys.filter(key=>!descriptors[key]);const ready=objectiveCoherent&&count>=3;
 const questions:Record<typeof descriptorKeys[number],string>={who:'Who should this mission examine?',what:'What activity, issue or change should be examined?',when:'What time period matters?',where:'Which location or market should the mission cover?',why:'Which decision or outcome should this inform?'};
 const clarifications=objectiveCoherent?[...missing.slice(0,Math.max(0,3-count)).map(key=>questions[key])]:[objective?'Rewrite the objective as a meaningful request. Nonsense cannot start a run.':'What should TraceGrid investigate or produce for you?',...missing.slice(0,2).map(key=>questions[key])];
 const chatUpdates=Object.keys(suggestions.suggestions).length||suggestions.clearFields?.length?suggestions:undefined;
 return {...parsed,chatUpdates,descriptors,objective,objectiveQuote,count,missing,ready,clarifications,answer:parsed.answer.trim()||(ready?`The objective is clear and ${count} of 5 details are grounded. Three of five cues are enough to run. Plan alignment becomes more accurate as more intake is filled. This is separate from the information confidence scale. You can refine the mission further or continue.`:clarifications.join(' '))};
}
/** Messages that do not block a run once three of five cues are grounded. Locked empty fields stay empty. */
export const fieldsBeyondTheRunRule=new Set(['Enter a mission name.','Describe the mission in at least 20 characters.','Select at least one collection focus.','Select at least one analytical output.','Select at least one source category or use All sources.']);
/** A coherent objective plus three stored Who, What, When, Where and Why cues is enough to run. */
export function meetsThreeOfFive(mission:Mission){
 const request=executionRequestText(mission);
 if(!coherentSpan(request))return false;
 if((mission.intake?.qualification?.ready??false)&&(mission.intake?.qualification?.count??0)>=3)return true;
 let count=0;
 for(const key of descriptorKeys){
  if(cueIsHumanLocked(mission,key)){const explicit=mission.intake?.details?.[key]?.trim()??'';if(explicit.length>=3&&!unknown.test(explicit)&&coherentCue(explicit))count+=1;continue;}
  if(currentSourceReview(mission)?.descriptors[key])count+=1;
 }
 return count>=3;
}
/** Changes to intent, sources, scope, requested outputs or skills invalidate prior qualification/prompt receipts. */
export function intakeSnapshot(mission:Mission){return {...mission,intake:{axiomEnabled:mission.intake?.axiomEnabled??false,...(mission.intake?.descriptionOrigin?{descriptionOrigin:mission.intake.descriptionOrigin}:{}),...(mission.intake?.windowTimes?{windowTimes:mission.intake.windowTimes}:{}),...(mission.intake?.sourceDrafts?.tab==='text'&&mission.intake.sourceDrafts.purpose==='mission-request'?{directRequest:mission.intake.sourceDrafts.request}:{}),draft:mission.intake?.draft??'',details:mission.intake?.details??{},autoFields:mission.intake?.autoFields??[],...(mission.intake?.chatFields?{chatFields:mission.intake.chatFields}:{}),humanFields:mission.intake?.humanFields??[],...(mission.intake?.humanCues?.length?{humanCues:mission.intake.humanCues}:{}),messages:(mission.intake?.messages??[]).filter(message=>message.role==='user')},contentSource:mission.contentSource??null,supportingMaterial:mission.supportingMaterial??''};}
