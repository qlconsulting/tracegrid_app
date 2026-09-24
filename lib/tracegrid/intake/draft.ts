import { missionSchema,type Mission } from '../intelligence-types';
import { humanDraftEdit,isAutoField } from './prefill';
import { intakeSnapshot,missionRequestText } from './qualification';
import { missionWindow } from './window';
import { currentSearchHintsSchema } from '../search-hints';
export const intakeFingerprint=(mission:Mission)=>JSON.stringify(intakeSnapshot(mission));
/** Retain every user message; remove only older assistant replies before creating a receipt. */
export function submittedDraft(mission:Mission):Mission{
 const messages=[...(mission.intake?.messages??[])];const draft=mission.intake?.draft?.trim();
 if(draft)messages.push({role:'user',content:draft});
 while(messages.length>29){const index=messages.findIndex(message=>message.role==='assistant');if(index<0)throw new Error('The conversation is full. Save your draft and consolidate your request before adding another message.');messages.splice(index,1);}
 if(!draft&&JSON.stringify(messages)===JSON.stringify(mission.intake?.messages??[]))return mission;
 return humanDraftEdit(mission,{...mission,intake:{...mission.intake,axiomEnabled:mission.intake?.axiomEnabled??false,draft:'',messages}});
}
export function missionReadinessErrors(mission:Mission):string[]{
 const result=missionSchema.safeParse(mission);const errors=result.success?[]:result.error.issues.map(issue=>issue.message);
 const hints=currentSearchHintsSchema.safeParse(mission);if(!hints.success)errors.push(...hints.error.issues.map(issue=>issue.message));
 const request=missionRequestText(mission);
 if(request.trim().length<10)errors.push(isAutoField(mission,'description')?'Approve the proposed objective or write your own request before continuing.':'Describe what TraceGrid should determine or produce.');
 if(request.length>16000)errors.push('Keep the combined request under 16,000 characters.');
 try{missionWindow(mission);}catch(error){errors.push(error instanceof Error?error.message:'Check the date and time range.');}
 const input=mission.intake?.sourceDrafts;
 if(input?.tab==='url'&&input.url&&(!mission.contentSource||mission.contentSource.url!==input.url))errors.push('Retrieve the current URL before running, or clear it to continue without that source.');
 if(input?.tab==='file'&&input.fileName&&mission.contentSource?.kind!=='file')errors.push('Finish extracting the selected document before running, or remove it.');
 if(input?.tab==='text'&&input.purpose==='source-material'&&input.text.trim().length>0&&input.text.trim().length<20)errors.push('Provide at least 20 characters of source material, or clear it.');
 return [...new Set(errors)];
}
