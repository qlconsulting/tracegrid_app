import { cleanGeneratedField } from './suggestion-labels';
import { authoredDescription } from './description';
import type { Mission } from '../intelligence-types';
import { proposedKeywords,searchTargetsText } from '../search-hints';
import { conductorMayFill,exactQuote,isAutoField,emptyPrefillField,clearPrefillField } from './prefill';
import { coherentSpan } from './coherence';
import { acceptedDeliverable, acceptedFeatures, acceptedFocus, acceptedScope, clearRequested, quotedDateAllowed } from './suggestion-grounding';
import { chatUpdatesSchema,prefillFields,type ChatUpdates,type PrefillField } from './prefill-contracts';

export function chatText(mission:Mission){const direct=mission.intake?.sourceDrafts;return [direct?.tab==='text'&&direct.purpose==='mission-request'?direct.request:'',...(mission.intake?.messages??[]).filter(message=>message.role==='user').map(message=>message.content),mission.intake?.draft??''].filter(Boolean).join('\n\n');}
export function latestChatText(mission:Mission){return mission.intake?.draft?.trim()||mission.intake?.messages?.findLast(message=>message.role==='user')?.content||((mission.intake?.sourceDrafts?.tab==='text'&&mission.intake.sourceDrafts.purpose==='mission-request')?mission.intake.sourceDrafts.request:'')||'';}
export function isChatField(mission:Mission,field:PrefillField){return Boolean(mission.intake?.chatFields?.includes(field)&&!mission.intake?.humanFields?.includes(field));}
/** Ground suggestions in current human inputs, never in generated form values or assistant messages. */
export function requestSuggestionText(mission:Mission){
 const manual=(field:PrefillField)=>!isAutoField(mission,field)&&!isChatField(mission,field);
 return [...new Set([
  latestChatText(mission),
  manual('searchTargets')?searchTargetsText(mission.searchTargets):'',
  manual('expectedDeliverable')?mission.expectedDeliverable?.specifics?.trim()??'':'',
  ...(['priority','confidence','features','expectedDeliverable','outputLanguage'] as const).flatMap(field=>manual(field)&&mission.intake?.humanFields?.includes(field)?[`${field}: ${JSON.stringify(mission[field])}`]:[]),
  ...(['name','description'] as const).flatMap(field=>{const value=field==='description'?authoredDescription(mission):mission[field];return manual(field)&&value?.trim()?[value.trim()]:[];}),
  ...Object.entries(mission.intake?.details??{}).flatMap(([key,value])=>value?.trim()?[`${key}: ${value.trim()}`]:[]),
  ...(['keywords','focus'] as const).flatMap(field=>manual(field)&&mission[field]?.length?[`${field}: ${mission[field].join(', ')}`]:[]),
  ...(['startDate','endDate','timeZone'] as const).flatMap(field=>manual(field)&&mission[field]?[`${field}: ${mission[field]}`]:[]),
  ...(manual('sourceScope')&&mission.sourceScope?.explicit?[`sourceScope: ${mission.sourceScope.mode==='all'?'all sources':mission.sourceScope.sources.join(', ')}`]:[]),
 ].filter(Boolean))].join('\n\n');
}
/** Current human direction and manual entries can suggest values; source quotations are not instructions. A person may ask whether a claim is true, so mentioning an unsupported figure does not block that person's dates, scope, outputs, or deliverable. */
export function groundChatUpdates(raw:unknown,mission:Mission):ChatUpdates|undefined{
 const request=requestSuggestionText(mission);if(!raw||!request.trim()||!coherentSpan(request))return;
 const parsed=chatUpdatesSchema.safeParse(raw);if(!parsed.success)return;
 const updates=parsed.data;
 for(const field of ['name','description'] as const){const item=updates.suggestions[field];if(item){item.value=cleanGeneratedField(item.value);if(!item.value)delete updates.suggestions[field];}}
 for(const field of prefillFields){
  const item=updates.suggestions[field];if(!item)continue;
  if(!exactQuote(request,item.quote)){delete updates.suggestions[field];continue;}
  if(field==='startDate'||field==='endDate'){
   const value=String(item.value),date=new Date(`${value}T00:00:00Z`);
   if(!quotedDateAllowed(value,item.quote)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==value)delete updates.suggestions[field];
  }
  if(field==='timeZone'){try{if(!item.quote.includes(String(item.value)))throw Error();new Intl.DateTimeFormat('en',{timeZone:String(item.value)});}catch{delete updates.suggestions[field];}}
 }
 const keywords=updates.suggestions.keywords;if(keywords){keywords.value=proposedKeywords(keywords.value.filter(value=>exactQuote(request,value)));if(!keywords.value.length)delete updates.suggestions.keywords;}
 const targets=updates.suggestions.searchTargets;if(targets){targets.value=targets.value.filter(target=>exactQuote(targets.quote,target.value));if(!targets.value.length)delete updates.suggestions.searchTargets;}
 const priority=updates.suggestions.priority;if(priority&&(!/priority|urgency/i.test(priority.quote)||!new RegExp(`\\b${priority.value}\\b`,'i').test(priority.quote)))delete updates.suggestions.priority;
 const confidence=updates.suggestions.confidence;if(confidence&&(!/confidence|threshold/i.test(confidence.quote)||!new RegExp(`\\b${confidence.value}\\b`).test(confidence.quote)))delete updates.suggestions.confidence;
 const output=updates.suggestions.outputLanguage;if(output){const language={en:'English',es:'Spanish',fr:'French',ar:'Arabic'}[output.value.language];if(!/output|narrative|report|translat|language/i.test(output.quote)||!new RegExp(`\\b(?:${language}|${output.value.language})\\b`,'i').test(output.quote)||output.value.mode==='original'&&!/original/i.test(output.quote))delete updates.suggestions.outputLanguage;}
 const chatFocus=updates.suggestions.focus;if(chatFocus){const kept=acceptedFocus(chatFocus.value,chatFocus.quote,request);if(kept)chatFocus.value=kept;else delete updates.suggestions.focus;}
 const chatScope=updates.suggestions.sourceScope;if(chatScope){const kept=acceptedScope(chatScope.value,chatScope.quote,request);if(kept)chatScope.value=kept;else delete updates.suggestions.sourceScope;}
 const chatFeatures=updates.suggestions.features;if(chatFeatures){const kept=acceptedFeatures(chatFeatures.value,chatFeatures.quote,request);if(kept)chatFeatures.value=kept;else delete updates.suggestions.features;}
 const chatDeliverable=updates.suggestions.expectedDeliverable;if(chatDeliverable){const kept=acceptedDeliverable(chatDeliverable.value,chatDeliverable.quote,request);if(kept)chatDeliverable.value=kept;else delete updates.suggestions.expectedDeliverable;}
 updates.clearFields=updates.clearFields?.filter(item=>exactQuote(latestChatText(mission),item.quote)&&clearRequested(item.field,item.quote));
 return updates;
}
function canUpdate(mission:Mission,field:PrefillField){
 if(!conductorMayFill(mission,field))return false;
 return isChatField(mission,field)||isAutoField(mission,field)||emptyPrefillField(mission,field);
}
/** Server and browser use the same deterministic merge, preserving manual fields and deliberate blanks. */
export function applyChatPrefill(mission:Mission,raw:unknown):Mission{return applyGroundedUpdates(mission,groundChatUpdates(raw,mission));}
/** A reply can arrive after source analysis or the person changed the intake. Its quotes are checked against the request it answered, then it fills only fields the current draft still lets the Conductor fill. */
export function applyChatReply(current:Mission,answered:Mission,raw:unknown):Mission{return applyGroundedUpdates(current,groundChatUpdates(raw,answered));}
function applyGroundedUpdates(mission:Mission,updates:ChatUpdates|undefined):Mission{
 if(!updates)return mission;
 const next=structuredClone(mission),changed=new Set<PrefillField>();
 for(const field of prefillFields){const item=updates.suggestions[field];if(!item||!canUpdate(mission,field))continue;(next as Record<string,unknown>)[field]=structuredClone(item.value);changed.add(field);}
 for(const {field} of updates.clearFields??[]){if(!canUpdate(mission,field))continue;if(field==='sourceScope')next.sourceScope={mode:'selected',sources:[],explicit:true};else if(field==='features')next.features={};else clearPrefillField(next,field);changed.add(field);}
 if(!changed.size)return mission;
 const requestSuggestions={...next.intake?.requestSuggestions};
 const cleared=new Set(updates.clearFields?.map(item=>item.field));
 for(const field of changed){const suggestion=cleared.has(field)?undefined:updates.suggestions[field];if(suggestion)Object.assign(requestSuggestions,{[field]:suggestion});else delete requestSuggestions[field];}
 next.intake={...next.intake,axiomEnabled:next.intake?.axiomEnabled??false,requestSuggestions,chatFields:[...new Set([...(next.intake?.chatFields??[]),...changed])],autoFields:(next.intake?.autoFields??[]).filter(field=>!changed.has(field)),qualification:undefined,qualificationId:undefined,prompt:undefined};
 return next;
}
