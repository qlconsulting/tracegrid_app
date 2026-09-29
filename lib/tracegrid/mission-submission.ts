import { z } from 'zod';
import { missionDraftSchema } from './intelligence-types';

const commandSchema=z.object({action:z.literal('start'),requestId:z.string().uuid(),mission:missionDraftSchema,revision:z.number().int().nonnegative()}).strict();
const submissionSchema=z.object({requestId:z.string().uuid(),command:commandSchema.optional()}).strict();
export type SavedSubmission=z.infer<typeof submissionSchema>;
export function submissionStorageKey(sessionId:string){return `tracegrid-mission-submission:${sessionId}`;}
export function readSavedSubmission(key:string):SavedSubmission|null{
  try{
    const raw=JSON.parse(sessionStorage.getItem(key)??'null');
    if(!submissionSchema.safeParse(raw).success||raw.command&&raw.command.requestId!==raw.requestId)return null;
    // Keep the exact serialized command: normalizing defaults or property order
    // during recovery would change the server's idempotency digest.
    return raw as SavedSubmission;
  }catch{return null;}
}
export function saveSubmission(key:string,value:SavedSubmission|null){
  try{if(value)sessionStorage.setItem(key,JSON.stringify(value));else sessionStorage.removeItem(key);}catch{/* The current tab retains its request ID even if browser storage is unavailable. */}
}
