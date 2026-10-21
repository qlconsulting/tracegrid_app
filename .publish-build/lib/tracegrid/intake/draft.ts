import { emptyMission,missionDraftSchema,missionSchema,type Mission } from '../intelligence-types';
import { humanDraftEdit } from './prefill';
import { executionRequestText,fieldsBeyondTheRunRule,intakeSnapshot,meetsThreeOfFive } from './qualification';
import { missionWindow } from './window';
import { currentSearchHintsSchema } from '../search-hints';
import { IntakeNotice } from './public-status';
export const intakeFingerprint=(mission:Mission)=>JSON.stringify(intakeSnapshot(mission));
const draftBookkeeping=new Set(['axiomEnabled','autoFields','chatFields','requestSuggestions','sourceRequest','sourcePreview','sourceReview','sourceReviewId','qualificationId','qualification','prompt','optimization','refinementAcceptance','descriptionOrigin']);
function substantive(value:unknown):unknown{
 if(value===null||value===undefined||value===''||value===false)return undefined;
 if(Array.isArray(value)){const items=value.map(substantive).filter(item=>item!==undefined);return items.length?items:undefined;}
 if(typeof value==='object'){const entries=Object.entries(value as Record<string,unknown>).map(([key,item])=>[key,substantive(item)] as const).filter(([,item])=>item!==undefined).sort(([a],[b])=>a<b?-1:a>b?1:0);return entries.length?Object.fromEntries(entries):undefined;}
 return value;
}
/** What a person would lose with this draft: entered values, sources, locks and conversation. Automatic review bookkeeping and the selected source tab are not content. */
export function draftContentKey(mission:Mission){
 const {intake,...fields}=mission;
 const kept=Object.fromEntries(Object.entries(intake??{}).filter(([key])=>!draftBookkeeping.has(key)).map(([key,value])=>{
  if(key!=='sourceDrafts'||!value||typeof value!=='object')return [key,value];
  const {url,text,request,fileName}=value as {url?:string;text?:string;request?:string;fileName?:string};return [key,{url,text,request,fileName}];
 }));
 return JSON.stringify(substantive({...fields,intake:kept})??null);
}
/** A local recovery copy is worth offering only when it holds content that neither a blank intake nor the saved draft already has. */
export function recoverableDraft(copy:Mission,saved?:Mission){
 const content=draftContentKey(copy);
 return content!==draftContentKey(emptyMission)&&(!saved||content!==draftContentKey(saved));
}
/** Retain every user message; remove only older assistant replies before creating a receipt. */
export function submittedDraft(mission:Mission):Mission{
 const messages=[...(mission.intake?.messages??[])];const draft=mission.intake?.draft?.trim();
 if(draft)messages.push({role:'user',content:draft});
 while(messages.length>29){const index=messages.findIndex(message=>message.role==='assistant');if(index<0)throw new IntakeNotice('The conversation is full. Save your draft and consolidate your request before adding another message.');messages.splice(index,1);}
 if(!draft&&JSON.stringify(messages)===JSON.stringify(mission.intake?.messages??[]))return mission;
 return humanDraftEdit(mission,{...mission,intake:{...mission.intake,axiomEnabled:mission.intake?.axiomEnabled??false,draft:'',messages}});
}
/** The External Signals URL that has not been read into the mission. A retrieved page for this exact URL is no longer unread. */
export function unreadSourceUrl(mission:Mission){
 const input=mission.intake?.sourceDrafts;
 if(input?.tab==='url'&&input.url&&(!mission.contentSource||mission.contentSource.url!==input.url))return input.url;
 return '';
}
/** Shown when a grounded mission continues without an unreadable link. The link is not source text. */
export function unreadableSourceNotice(url:string){
 return `${url} was not accessible. It was not read and was not used to construct the mission package.`;
}
/** Accept a mission whose only schema gaps are fields outside the 3 of 5 run rule. */
export function parseMissionForRun(raw:Mission):Mission{
 const strict=missionSchema.safeParse(raw);
 if(strict.success)return strict.data;
 if(meetsThreeOfFive(raw)&&strict.error.issues.every(issue=>fieldsBeyondTheRunRule.has(issue.message)))return missionDraftSchema.parse(raw) as Mission;
 throw new Error(strict.error.issues.map(issue=>issue.message).join(' '));
}
export function missionReadinessErrors(mission:Mission):string[]{
 const result=missionSchema.safeParse(mission);const errors=result.success?[]:result.error.issues.map(issue=>issue.message).filter(message=>!(meetsThreeOfFive(mission)&&fieldsBeyondTheRunRule.has(message)));
 const hints=currentSearchHintsSchema.safeParse(mission);if(!hints.success)errors.push(...hints.error.issues.map(issue=>issue.message));
 const request=executionRequestText(mission);
 if(request.trim().length<10)errors.push('Describe what TraceGrid should determine or produce.');
 if(request.length>16000)errors.push('Keep the combined request under 16,000 characters.');
 try{missionWindow(mission);}catch(error){errors.push(error instanceof Error?error.message:'Check the date and time range.');}
 const input=mission.intake?.sourceDrafts;
 const unread=unreadSourceUrl(mission);
 if(unread&&!meetsThreeOfFive(mission))errors.push('Retrieve the current URL before running, or clear it to continue without that source.');
 if(input?.tab==='file'&&input.fileName&&mission.contentSource?.kind!=='file')errors.push('Finish extracting the selected document before running, or remove it.');
 if(input?.tab==='text'&&input.purpose==='source-material'&&input.text.trim().length>0&&input.text.trim().length<20)errors.push('Provide at least 20 characters of source material, or clear it.');
 return [...new Set(errors)];
}
