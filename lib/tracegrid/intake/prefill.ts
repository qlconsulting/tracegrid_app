import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { Mission } from '../intelligence-types';
import { proposedKeywords } from '../search-hints';
import { sourceIds, type SourceId } from '../source-governance';
import { descriptorKeys } from './contracts';
import { prefillFields,sourceReviewModelSchema,type PrefillField,type SourceReview } from './prefill-contracts';
import { governIngestion, type IngestionAnalysis } from './ingestion-analysis';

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
 const parsed=sourceReviewModelSchema.parse(raw);const source=sourceMaterial(mission);
 for(const key of descriptorKeys){const cue=parsed.descriptors[key];if(cue&&(!exactQuote(source,cue.quote)||unknownDetail.test(cue.value.trim())))parsed.descriptors[key]=null;}
 for(const field of prefillFields){const suggestion=parsed.suggestions[field];if(suggestion&&!exactQuote(source,suggestion.quote))parsed.suggestions[field]=null;}
 for(const field of ['startDate','endDate'] as const){const item=parsed.suggestions[field];if(item&&(!realDate(item.value)||!item.quote.includes(item.value)))parsed.suggestions[field]=null;}
 if(parsed.suggestions.startDate&&parsed.suggestions.endDate&&parsed.suggestions.endDate.value<parsed.suggestions.startDate.value){parsed.suggestions.startDate=null;parsed.suggestions.endDate=null;}
 const zone=parsed.suggestions.timeZone;if(zone){try{if(!zone.quote.includes(zone.value))throw Error();new Intl.DateTimeFormat('en',{timeZone:zone.value});}catch{parsed.suggestions.timeZone=null;}}
 const keywords=parsed.suggestions.keywords;if(keywords){keywords.value=proposedKeywords(keywords.value.filter(value=>exactQuote(keywords.quote,value)));if(!keywords.value.length)parsed.suggestions.keywords=null;}
 const request=[mission.description,mission.intake?.draft,...(mission.intake?.messages??[]).filter(message=>message.role==='user').map(message=>message.content)].filter(Boolean).join('\n');
 const analysis=governIngestion({source,request,proposed:parsed.ingestion??null});
 if(analysis.status==='supported')completeSupportedIntake(parsed,analysis,source);
 return {...parsed,analysis,count:descriptorKeys.filter(key=>parsed.descriptors[key]).length,sourceKey:sourceKey(mission),reviewedAt:new Date().toISOString()};
}
const focusCues=[
 ['News',/\b(?:news report|press release|newspaper)\b/i],
 ['Social Media',/\b(?:social media|facebook|instagram|tiktok|linkedin|reddit|youtube)\b/i],
 ['Government',/\b(?:government|municipal|federal|ministry|city council|utility board)\b/i],
 ['Corporate',/\b(?:company|corp\b|inc\b|llc\b|quarterly revenue|shareholders|filing)\b/i],
 ['Academic',/\b(?:university|academic|journal|peer-reviewed|research bulletin)\b/i],
 ['Documents',/\b(?:report|notice|filing|letter|memo|bulletin|changelog)\b/i],
 ['Images',/\b(?:photograph|image|photo)\b/i],
] as const;
const scopeCues:[SourceId,RegExp][]=[
 ['us-government',/\b(?:u\.?s\.? government|united states government|federal government|government report|municipal|utility board|city council)\b/i],
 ['foreign-government',/\b(?:foreign government|ministry of)\b/i],
 ['us-media',/\b(?:u\.?s\.? national media|national news)\b/i],
 ['us-local',/\b(?:local news|local media|newspaper)\b/i],
 ['foreign-media',/\b(?:foreign media|foreign press)\b/i],
 ['academic',/\b(?:academic journal|university|peer-reviewed)\b/i],
 ['think-tanks',/\bthink tank\b/i],
 ['media-journals',/\b(?:industry journal|trade press|company filing)\b/i],
 ['web',/\b(?:web page|website)\b/i],
 ...( ['facebook','instagram','tiktok','youtube','linkedin','reddit','snapchat','pinterest','discord','telegram','whatsapp','mastodon','wechat','weibo','bluesky','twitch'] as const).map(id=>[id,new RegExp(`\\b${id}\\b`,'i')] as [SourceId,RegExp]),
];
function excerpt(source:string,needle:string){
 const at=source.toLowerCase().indexOf(needle.toLowerCase());if(at<0)return null;
 const quote=source.slice(Math.max(0,at-80),Math.min(source.length,at+needle.length+80)).replace(/\s+/g,' ').trim();
 return quote.length>=3&&quote.length<=1200&&exactQuote(source,quote)?quote:null;
}
function matchedLabels<T extends string>(source:string,cues:readonly (readonly [T,RegExp])[]){return cues.filter(([,pattern])=>pattern.test(source)).map(([label])=>label);}
/** When two independent quotations support a subject, fill every empty suggestion the same quotations can prove. */
function completeSupportedIntake(parsed:ReturnType<typeof sourceReviewModelSchema.parse>,analysis:IngestionAnalysis,source:string){
 for(const key of descriptorKeys){const found=analysis.findings[key];if(!parsed.descriptors[key]&&found?.origin==='source')parsed.descriptors[key]={value:found.value,quote:found.quote,origin:'source'};}
 const cues=descriptorKeys.map(key=>parsed.descriptors[key]?.value).filter((value):value is string=>Boolean(value&&exactQuote(source,value)));
 const domainQuote=analysis.domainQuote&&exactQuote(source,analysis.domainQuote)?excerpt(source,analysis.domain)||analysis.domainQuote:null;
 if(!parsed.suggestions.name&&domainQuote)parsed.suggestions.name={value:analysis.domain.slice(0,160),quote:domainQuote};
 const described=[...cues,analysis.domain].filter((value,index,all)=>exactQuote(source,value)&&all.indexOf(value)===index).join('; ');
 if(!parsed.suggestions.description&&described.length>=20&&domainQuote)parsed.suggestions.description={value:described.slice(0,2000),quote:domainQuote};
 const keywordQuote=source.length<=1200?source:domainQuote;
 const keywordValues=proposedKeywords([parsed.suggestions.keywords?.value??[],analysis.domain,...cues].flat().filter(value=>value.length>=3&&value.length<=120&&keywordQuote&&exactQuote(keywordQuote,value)&&exactQuote(source,value)));
 if(keywordValues.length&&keywordQuote)parsed.suggestions.keywords={value:keywordValues,quote:keywordQuote};
 const dates=[...source.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)].map(match=>match[0]).filter(realDate).sort();
 const uniqueDates=[...new Set(dates)];
 if(!parsed.suggestions.startDate&&uniqueDates[0]){const quote=excerpt(source,uniqueDates[0]);if(quote?.includes(uniqueDates[0]))parsed.suggestions.startDate={value:uniqueDates[0],quote};}
 if(!parsed.suggestions.endDate&&uniqueDates.length>1&&uniqueDates.at(-1)!>uniqueDates[0]){const end=uniqueDates.at(-1)!;const quote=excerpt(source,end);if(quote?.includes(end))parsed.suggestions.endDate={value:end,quote};}
 if(parsed.suggestions.startDate&&parsed.suggestions.endDate&&parsed.suggestions.endDate.value<parsed.suggestions.startDate.value)parsed.suggestions.endDate=null;
 if(!parsed.suggestions.timeZone){for(const match of source.matchAll(/\b[A-Za-z]+(?:\/[A-Za-z_]+){1,2}\b/g)){try{new Intl.DateTimeFormat('en',{timeZone:match[0]});const quote=excerpt(source,match[0]);if(quote?.includes(match[0])){parsed.suggestions.timeZone={value:match[0],quote};break;}}catch{/* not a zone */}}}
 const focuses=matchedLabels(source,focusCues);
 const keptFocus=(parsed.suggestions.focus?.value??[]).filter(value=>focuses.includes(value));
 const nextFocus=[...new Set([...keptFocus,...focuses])].slice(0,7);
 if(nextFocus.length&&domainQuote)parsed.suggestions.focus={value:nextFocus,quote:domainQuote};
 else parsed.suggestions.focus=null;
 const scopes=matchedLabels(source,scopeCues).filter((id,index,all)=>all.indexOf(id)===index);
 const keptScope=(parsed.suggestions.sourceScope?.value.sources??[]).filter(id=>scopes.includes(id));
 const nextScope=[...new Set([...keptScope,...scopes])].filter(id=>sourceIds.includes(id)).slice(0,32);
 if(nextScope.length){const quote=domainQuote??excerpt(source,nextScope[0]);if(quote)parsed.suggestions.sourceScope={value:{mode:'selected',sources:nextScope,explicit:false},quote};}
 else if(parsed.suggestions.sourceScope&&!keptScope.length)parsed.suggestions.sourceScope=null;
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function emptyField(mission:Mission,field:PrefillField){const value=mission[field];return value===undefined||value===''||Array.isArray(value)&&!value.length||field==='sourceScope'&&!mission.sourceScope?.explicit&&mission.sourceScope?.mode!=='selected';}
function clearAutoFields(mission:Mission):Mission {
 const next=structuredClone(mission);for(const field of next.intake?.autoFields??[]){if(next.intake?.humanFields?.includes(field))continue;if(['name','description','startDate','endDate'].includes(field))(next as unknown as Record<string,unknown>)[field]='';else if(field==='keywords'||field==='focus')next[field]=[];else if(field==='sourceScope')next.sourceScope={mode:'all',sources:[],explicit:false};else delete next.timeZone;}
 if(next.intake)next.intake={...next.intake,autoFields:[],sourceReview:undefined,sourceReviewId:undefined,qualificationId:undefined,qualification:undefined,prompt:undefined};return next;
}
/** Run against the latest draft, not the snapshot that began the asynchronous review. */
export function applySourcePrefill(current:Mission,review:SourceReview,operationId:string):Mission {
 if(sourceKey(current)!==review.sourceKey)return current;
 const next=clearAutoFields(current);const applied:PrefillField[]=[];
 for(const field of prefillFields){const suggestion=review.suggestions[field];if(!suggestion||next.intake?.humanFields?.includes(field)||next.intake?.chatFields?.includes(field)||!emptyField(next,field))continue;(next as unknown as Record<string,unknown>)[field]=field==='keywords'?proposedKeywords(suggestion.value as string[]):structuredClone(suggestion.value);applied.push(field);}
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
