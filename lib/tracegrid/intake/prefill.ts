import { cleanGeneratedField } from './suggestion-labels';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { Mission } from '../intelligence-types';
import { proposedKeywords } from '../search-hints';
import { defaultDeliverable } from '../deliverables';
import { descriptorKeys } from './contracts';
import { prefillFields,sourceReviewInputSchema,type PrefillField,type SourceReview } from './prefill-contracts';
import { governIngestion } from './ingestion-analysis';
import { mayAugmentIntake } from './intake-gates';
import { quoteStaysInScope } from './mission-anchor';
import { quoteCarriesUnsupportedClaim, unsupportedClaims } from './unsupported-claims';
import { absorbReportedSubject, completeCoreSuggestions, completeSupportedIntake } from './suggestion-completion';
import { acceptedDeliverable, acceptedFeatures, acceptedFocus, acceptedScope, ambiguousActor, quotedDateAllowed } from './suggestion-grounding';

export const unknownDetail=/^(?:unknown|unsure|not sure|not provided|not specified|none|n\/?a|tbd|anywhere|no preference|unspecified|i|me|we|you|they|it|us)[.!?]?$/i;
export const normalized=(value:string)=>value.replace(/\s+/g,' ').trim().toLowerCase();
export function exactQuote(corpus:string,quote:string){return normalized(quote).length>=3&&normalized(corpus).includes(normalized(quote));}
export function sourceMaterial(mission:Mission){return mission.contentSource?.inputPurpose==='mission-request'?'':mission.contentSource?.text??mission.supportingMaterial??'';}
export function sourceSnapshot(mission:Mission){return {text:sourceMaterial(mission),name:mission.contentSource?.name??'Direct reference',kind:mission.contentSource?.kind??'text',url:mission.contentSource?.url??null,resolvedUrl:mission.contentSource?.resolvedUrl??null,retrievalId:mission.contentSource?.browserRetrieval?.requestId??null};}
export function sourceKey(mission:Mission){return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(sourceSnapshot(mission)))));}
/** The conductor may fill a field only while the human has not edited, cleared, or turned it off. */
export function conductorMayFill(mission:Mission,field:PrefillField){return !mission.intake?.humanFields?.includes(field);}
export function cueIsHumanLocked(mission:Mission,key:typeof descriptorKeys[number]){return Boolean(mission.intake?.humanCues?.includes(key)||Object.prototype.hasOwnProperty.call(mission.intake?.details??{},key));}
export function isAutoField(mission:Mission,field:PrefillField){return Boolean(mission.intake?.autoFields?.includes(field)&&conductorMayFill(mission,field));}
export function currentSourceReview(mission:Mission){const review=mission.intake?.sourceReview;return sourceMaterial(mission).length>=20&&review?.sourceKey===sourceKey(mission)?review:undefined;}
function realDate(value:string){const date=new Date(`${value}T00:00:00Z`);return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;}
/** Source cues remain contextual suggestions; source metadata never supplies a user's objective. */
export function groundSourceReview(raw:unknown,mission:Mission):SourceReview {
 const parsed=sourceReviewInputSchema.parse(raw);const source=sourceMaterial(mission);
 for(const field of ['name','description'] as const){const item=parsed.suggestions[field];if(item){item.value=cleanGeneratedField(item.value);if(!item.value)parsed.suggestions[field]=null;}}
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
 const request=[mission.name,mission.description,...Object.values(mission.intake?.details??{}),mission.intake?.draft,...(mission.intake?.messages??[]).filter(message=>message.role==='user').map(message=>message.content)].filter(value=>typeof value==='string'&&value.trim()).join('\n');
 const analysis=governIngestion({source,request,proposed:parsed.ingestion??null});
 if(!mayAugmentIntake(source)){for(const field of prefillFields)parsed.suggestions[field]=null;for(const key of descriptorKeys)parsed.descriptors[key]=null;}
 else{for(const key of descriptorKeys){const found=analysis.findings[key];if(!parsed.descriptors[key]&&found?.origin==='source')parsed.descriptors[key]={...found,origin:'source'};}
 absorbReportedSubject(source,parsed.descriptors,'source');
 completeCoreSuggestions(source,parsed.suggestions,parsed.descriptors,'source');
 completeSupportedIntake(source,parsed.suggestions,parsed.descriptors,'source');}
 for(const key of descriptorKeys){const cue=parsed.descriptors[key];if(cue&&!quoteStaysInScope(cue.quote,source,request))parsed.descriptors[key]=null;}
 for(const field of prefillFields){const suggestion=parsed.suggestions[field];if(suggestion&&!quoteStaysInScope(suggestion.quote,source,request))parsed.suggestions[field]=null;}
 // A single-source quantified or authorization claim never supports a cue or suggestion, even in a source that may otherwise fill intake.
 const claims=unsupportedClaims(source);
 for(const key of descriptorKeys){const cue=parsed.descriptors[key];if(cue&&quoteCarriesUnsupportedClaim(cue.quote,claims))parsed.descriptors[key]=null;}
 for(const field of prefillFields){const suggestion=parsed.suggestions[field];if(suggestion&&quoteCarriesUnsupportedClaim(suggestion.quote,claims))parsed.suggestions[field]=null;}
 return {...parsed,analysis,count:descriptorKeys.filter(key=>parsed.descriptors[key]).length,sourceKey:sourceKey(mission),reviewedAt:new Date().toISOString()};
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function emptyPrefillField(mission:Mission,field:PrefillField){
 const value=mission[field];
 return value===undefined||value===null||value===''||Array.isArray(value)&&!value.length||field==='features'&&!Object.values(mission.features??{}).some(Boolean)||field==='sourceScope'&&!mission.sourceScope?.explicit&&(!mission.sourceScope?.sources.length||mission.sourceScope?.mode!=='selected')||field==='priority'&&value==='Low'||field==='confidence'&&value===80||field==='expectedDeliverable'&&same(value,defaultDeliverable)||field==='outputLanguage'&&same(value,{mode:'original',language:'en'});
}
export function clearPrefillField(mission:Mission,field:PrefillField){
 const target=mission as unknown as Record<string,unknown>;
 if(['name','description','startDate','endDate'].includes(field))target[field]='';
 else if(['keywords','focus','searchTargets'].includes(field))target[field]=[];
 else if(field==='sourceScope')mission.sourceScope={mode:'selected',sources:[],explicit:false};
 else if(field==='priority')mission.priority=null;
 else if(field==='confidence')mission.confidence=null;
 else if(field==='features')mission.features={};
 else if(field==='expectedDeliverable')delete mission.expectedDeliverable;
 else delete target[field];
}
function clearAutoFields(mission:Mission):Mission {
 const next=structuredClone(mission);for(const field of next.intake?.autoFields??[]){if(!conductorMayFill(next,field))continue;clearPrefillField(next,field);}
 if(next.intake)next.intake={...next.intake,autoFields:[],sourcePreview:undefined,sourceReview:undefined,sourceReviewId:undefined,qualificationId:undefined,qualification:undefined,prompt:undefined};return next;
}
/** Run against the latest draft, not the snapshot that began the asynchronous review. */
export function applySourcePrefill(current:Mission,review:SourceReview,operationId:string):Mission {
 if(sourceKey(current)!==review.sourceKey)return current;
 const next=clearAutoFields(current);const applied:PrefillField[]=[];
 for(const field of prefillFields){const suggestion=review.suggestions[field];if(!suggestion||!conductorMayFill(next,field)||next.intake?.chatFields?.includes(field)||!emptyPrefillField(next,field))continue;(next as unknown as Record<string,unknown>)[field]=field==='keywords'?proposedKeywords(suggestion.value as string[]):structuredClone(suggestion.value);applied.push(field);}
 next.intake={...next.intake,axiomEnabled:next.intake?.axiomEnabled??false,autoFields:applied,sourcePreview:undefined,sourceReview:review,sourceReviewId:operationId,qualificationId:undefined,qualification:undefined,prompt:undefined};return next;
}
/** Every ordinary form edit owns its field, even if the user clears or restores its prior value. */
export function humanDraftEdit(previous:Mission,proposed:Mission):Mission {
 let next=structuredClone(proposed);const changed=prefillFields.filter(field=>!same(previous[field],next[field]));
 const humanFields=[...new Set([...(previous.intake?.humanFields??[]),...(next.intake?.humanFields??[]),...changed])];
 const humanCues=new Set([...(previous.intake?.humanCues??[]),...(next.intake?.humanCues??[])]);
 for(const key of descriptorKeys){const beforeHas=Object.prototype.hasOwnProperty.call(previous.intake?.details??{},key);const afterHas=Object.prototype.hasOwnProperty.call(next.intake?.details??{},key);if(beforeHas!==afterHas||(beforeHas&&previous.intake?.details?.[key]!==next.intake?.details?.[key]))humanCues.add(key);}
 next.intake={...next.intake,axiomEnabled:next.intake?.axiomEnabled??false,humanFields,...(humanCues.size?{humanCues:[...humanCues]}:{}),...(next.intake?.chatFields?{chatFields:next.intake.chatFields.filter(field=>!humanFields.includes(field))}:{}),autoFields:(next.intake?.autoFields??[]).filter(field=>!humanFields.includes(field)),qualificationId:undefined,qualification:undefined,prompt:undefined};
 if(previous.description!==next.description)next.intake.descriptionOrigin=undefined;
 next.intake.optimization=undefined;next.intake.refinementAcceptance=undefined;
 if(!humanCues.size)delete next.intake.humanCues;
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
/** A saved draft cannot drop a human lock or overwrite a locked value unless the human still holds that lock. */
export function preserveHumanLocks(previous:Mission,proposed:Mission):Mission {
 const lockedFields=previous.intake?.humanFields??[];const lockedCues=previous.intake?.humanCues??[];
 if(!lockedFields.length&&!lockedCues.length)return proposed;
 const next=structuredClone(proposed);const claimed=new Set(next.intake?.humanFields??[]);
 for(const field of lockedFields){if(!claimed.has(field)&&!same(previous[field],next[field]))(next as unknown as Record<string,unknown>)[field]=structuredClone(previous[field]);}
 const humanFields=[...new Set([...lockedFields,...claimed])];
 const claimedCues=new Set(next.intake?.humanCues??[]);const details={...(next.intake?.details??{})};
 for(const key of lockedCues){if(!claimedCues.has(key)&&Object.prototype.hasOwnProperty.call(previous.intake?.details??{},key))details[key]=previous.intake?.details?.[key]??'';}
 const humanCues=[...new Set([...lockedCues,...claimedCues])];
 next.intake={...next.intake,axiomEnabled:next.intake?.axiomEnabled??false,humanFields,...(humanCues.length?{humanCues}:{}),...(Object.keys(details).length?{details}:{})};
 return next;
}
export function displayedDescriptors(mission:Mission,context?:import('./contracts').Qualification){
 const review=currentSourceReview(mission);return Object.fromEntries(descriptorKeys.map(key=>{
  if(cueIsHumanLocked(mission,key)){const value=mission.intake?.details?.[key]?.trim()??'';return [key,value.length>=3&&!unknownDetail.test(value)?{value,quote:value,origin:'request' as const}:null];}
  return [key,context?.descriptors[key]??review?.descriptors[key]??null];
 })) as import('./contracts').Qualification['descriptors'];
}
