import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { Mission } from '../intelligence-types';
import { proposedKeywords } from '../search-hints';
import { defaultDeliverable } from '../deliverables';
import { descriptorKeys } from './contracts';
import { prefillFields,sourceReviewInputSchema,type PrefillField,type SourceReview } from './prefill-contracts';
import { governIngestion } from './ingestion-analysis';
import { completeCoreSuggestions } from './suggestion-completion';
import { acceptedDeliverable, acceptedFeatures, acceptedFocus, acceptedScope, ambiguousActor, quotedDateAllowed } from './suggestion-grounding';
import { quoteCarriesUnsupportedClaim } from './unsupported-claims';

export const unknownDetail=/^(?:unknown|unsure|not sure|not provided|not specified|none|n\/?a|tbd|anywhere|no preference|unspecified|i|me|we|you|they|it|us)[.!?]?$/i;
export const normalized=(value:string)=>value.replace(/\s+/g,' ').trim().toLowerCase();
export function exactQuote(corpus:string,quote:string){return normalized(quote).length>=3&&normalized(corpus).includes(normalized(quote));}
export function sourceMaterial(mission:Mission){return mission.contentSource?.inputPurpose==='mission-request'?'':mission.contentSource?.text??mission.supportingMaterial??'';}
export function sourceSnapshot(mission:Mission){return {text:sourceMaterial(mission),name:mission.contentSource?.name??'Direct reference',kind:mission.contentSource?.kind??'text',url:mission.contentSource?.url??null,resolvedUrl:mission.contentSource?.resolvedUrl??null,retrievalId:mission.contentSource?.browserRetrieval?.requestId??null};}
export function sourceKey(mission:Mission){return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(sourceSnapshot(mission)))));}
export function isAutoField(mission:Mission,field:PrefillField){return Boolean(mission.intake?.autoFields?.includes(field)&&!mission.intake?.humanFields?.includes(field));}
export function currentSourceReview(mission:Mission){const review=mission.intake?.sourceReview;return sourceMaterial(mission).length>=20&&review?.sourceKey===sourceKey(mission)?review:undefined;}
function realDate(value:string){const date=new Date(`${value}T00:00:00Z`);return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;}
/** Source cues remain contextual suggestions; source metadata never supplies a user's objective. */
export function groundSourceReview(raw:unknown,mission:Mission):SourceReview {
 const parsed=sourceReviewInputSchema.parse(raw);const source=sourceMaterial(mission);
 for(const key of descriptorKeys){const cue=parsed.descriptors[key];if(cue&&(!exactQuote(source,cue.quote)||unknownDetail.test(cue.value.trim())||ambiguousActor(cue.value)))parsed.descriptors[key]=null;}
 for(const field of prefillFields){const suggestion=parsed.suggestions[field];if(suggestion&&!exactQuote(source,suggestion.quote))parsed.suggestions[field]=null;}
 for(const field of ['startDate','endDate'] as const){const item=parsed.suggestions[field];if(item&&(!realDate(item.value)||!quotedDateAllowed(item.value,item.quote)))parsed.suggestions[field]=null;}
 const focus=parsed.suggestions.focus;if(focus){const kept=acceptedFocus(focus.value,focus.quote,source);if(kept)focus.value=kept;else parsed.suggestions.focus=null;}
 const scope=parsed.suggestions.sourceScope;if(scope){const kept=acceptedScope(scope.value,scope.quote,source);if(kept)scope.value=kept;else parsed.suggestions.sourceScope=null;}
 const features=parsed.suggestions.features;if(features){const kept=acceptedFeatures(features.value,features.quote,source);if(kept)features.value=kept;else parsed.suggestions.features=null;}
 const deliverable=parsed.suggestions.expectedDeliverable;if(deliverable){const kept=acceptedDeliverable(deliverable.value,deliverable.quote,source);if(kept)deliverable.value=kept;else parsed.suggestions.expectedDeliverable=null;}
 if(parsed.suggestions.startDate&&parsed.suggestions.endDate&&parsed.suggestions.endDate.value<parsed.suggestions.startDate.value){parsed.suggestions.startDate=null;parsed.suggestions.endDate=null;}
 const zone=parsed.suggestions.timeZone;if(zone){try{if(!zone.quote.includes(zone.value))throw Error();new Intl.DateTimeFormat('en',{timeZone:zone.value});}catch{parsed.suggestions.timeZone=null;}}
 const keywords=parsed.suggestions.keywords;if(keywords){keywords.value=proposedKeywords(keywords.value.filter(value=>exactQuote(keywords.quote,value)));if(!keywords.value.length)parsed.suggestions.keywords=null;}
 const targets=parsed.suggestions.searchTargets;if(targets){targets.value=targets.value.filter(target=>exactQuote(targets.quote,target.value));if(!targets.value.length)parsed.suggestions.searchTargets=null;}
 // Operational urgency, target confidence and translation require human direction, not source assertions.
 for(const field of ['priority','confidence','outputLanguage'] as const)parsed.suggestions[field]=null;
 const request=[mission.description,mission.intake?.draft,...(mission.intake?.messages??[]).filter(message=>message.role==='user').map(message=>message.content)].filter(Boolean).join('\n');
 const analysis=governIngestion({source,request,proposed:parsed.ingestion??null});
 // A single source can name a subject the user may investigate. It cannot turn its own quantity, date, scope, outputs, or deliverable into established settings.
 for(const field of ['startDate','endDate','sourceScope','features','expectedDeliverable'] as const){const suggestion=parsed.suggestions[field];if(suggestion&&quoteCarriesUnsupportedClaim(suggestion.quote,analysis.unsupportedClaims))parsed.suggestions[field]=null;}
 for(const key of descriptorKeys){const found=analysis.findings[key];if(!parsed.descriptors[key]&&found?.origin==='source')parsed.descriptors[key]={...found,origin:'source'};}
 completeCoreSuggestions(source,parsed.suggestions,parsed.descriptors,'source');
 return {...parsed,analysis,count:descriptorKeys.filter(key=>parsed.descriptors[key]).length,sourceKey:sourceKey(mission),reviewedAt:new Date().toISOString()};
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function emptyPrefillField(mission:Mission,field:PrefillField){
 const value=mission[field];
 return value===undefined||value===''||Array.isArray(value)&&!value.length||field==='sourceScope'&&!mission.sourceScope?.explicit&&mission.sourceScope?.mode!=='selected'||field==='priority'&&value==='Low'||field==='confidence'&&value===80||field==='expectedDeliverable'&&same(value,defaultDeliverable)||field==='outputLanguage'&&same(value,{mode:'original',language:'en'});
}
export function clearPrefillField(mission:Mission,field:PrefillField){
 const target=mission as unknown as Record<string,unknown>;
 if(['name','description','startDate','endDate'].includes(field))target[field]='';
 else if(['keywords','focus','searchTargets'].includes(field))target[field]=[];
 else if(field==='sourceScope')mission.sourceScope={mode:'all',sources:[],explicit:false};
 else if(field==='priority')mission.priority='Low';
 else if(field==='confidence')mission.confidence=80;
 else if(field==='expectedDeliverable')mission.expectedDeliverable=structuredClone(defaultDeliverable);
 else delete target[field];
}
function clearAutoFields(mission:Mission):Mission {
 const next=structuredClone(mission);for(const field of next.intake?.autoFields??[]){if(next.intake?.humanFields?.includes(field))continue;clearPrefillField(next,field);}
 if(next.intake)next.intake={...next.intake,autoFields:[],sourceReview:undefined,sourceReviewId:undefined,qualificationId:undefined,qualification:undefined,prompt:undefined};return next;
}
/** Run against the latest draft, not the snapshot that began the asynchronous review. */
export function applySourcePrefill(current:Mission,review:SourceReview,operationId:string):Mission {
 if(sourceKey(current)!==review.sourceKey)return current;
 const next=clearAutoFields(current);const applied:PrefillField[]=[];
 for(const field of prefillFields){const suggestion=review.suggestions[field];if(!suggestion||next.intake?.humanFields?.includes(field)||next.intake?.chatFields?.includes(field)||!emptyPrefillField(next,field))continue;(next as unknown as Record<string,unknown>)[field]=field==='keywords'?proposedKeywords(suggestion.value as string[]):structuredClone(suggestion.value);applied.push(field);}
 next.intake={...next.intake,axiomEnabled:next.intake?.axiomEnabled??false,autoFields:applied,sourceReview:review,sourceReviewId:operationId,qualificationId:undefined,qualification:undefined,prompt:undefined};return next;
}
/** Every ordinary form edit owns its field, even if the user clears or restores its prior value. */
export function humanDraftEdit(previous:Mission,proposed:Mission):Mission {
 let next=structuredClone(proposed);const changed=prefillFields.filter(field=>!same(previous[field],next[field]));
 const humanFields=[...new Set([...(previous.intake?.humanFields??[]),...(next.intake?.humanFields??[]),...changed])];
 next.intake={...next.intake,axiomEnabled:next.intake?.axiomEnabled??false,humanFields,...(next.intake?.chatFields?{chatFields:next.intake.chatFields.filter(field=>!humanFields.includes(field))}:{}),autoFields:(next.intake?.autoFields??[]).filter(field=>!humanFields.includes(field)),qualificationId:undefined,qualification:undefined,prompt:undefined};
 // Editing supporting material turns it into explicitly edited source text rather than retaining old URL/file provenance.
 if(previous.supportingMaterial!==next.supportingMaterial&&same(previous.contentSource,next.contentSource)){
  // A new URL deliberately replaces the text with an empty body. Keep its request
  // while discarding unchanged retrieval metadata when the user edits source text.
  const replacingWithUrl=!next.supportingMaterial&&Boolean(next.intake.sourceRequest?.url)&&!same(previous.intake?.sourceRequest,next.intake.sourceRequest);
  next.contentSource=undefined;if(!replacingWithUrl)next.intake.sourceRequest=undefined;
 }
 if(sourceKey(previous)!==sourceKey(next))next=clearAutoFields(next);
 return next;
}
export function displayedDescriptors(mission:Mission,context?:import('./contracts').Qualification){
 const review=currentSourceReview(mission);return Object.fromEntries(descriptorKeys.map(key=>{
  if(Object.prototype.hasOwnProperty.call(mission.intake?.details??{},key)){const value=mission.intake!.details![key]?.trim()??'';return [key,value.length>=3&&!unknownDetail.test(value)?{value,quote:value,origin:'request' as const}:null];}
  return [key,context?context.descriptors[key]:review?.descriptors[key]??null];
 })) as import('./contracts').Qualification['descriptors'];
}
