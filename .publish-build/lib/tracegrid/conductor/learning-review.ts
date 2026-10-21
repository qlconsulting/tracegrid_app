import { randomUUID } from 'node:crypto';
import type { Journal } from '../runtime/persistence-types';
import type { AtomicStore } from '../runtime/durable-store';
import { POST_MISSION_LEARNING, readLearningScope, type LearningEntry, type LearningRepository } from '../runtime/learning';
import { digest } from '../runtime/validation';
import { RuntimeFailure } from '../runtime/contracts';
import { safeFailure } from '../runtime/sanitize';
import { contradictionMethodNoteForMission } from '../intelligence/contradiction-learning';
import { developmentBlankSlateActive } from '../governance/development-slate';
import { ownedRun } from './store';
import { withAgentLearningScope } from './scope';
import type { Caller, StoredRun } from './contracts';
export type BroadLearningReview={id:string;planDigest:string;scope:'all-agents';afterMission?:true;status:'running'|'completed'|'failed'|'cancelled';startedAt:string;expiresAt:string;finishedAt?:string;successCount?:number;failureCount?:number;repositoryDigest?:string;contradictionNote?:string;outcomes?:{success:LearningEntry[];failure:LearningEntry[]};error?:string;previous?:{id:string;planDigest:string;status:string;startedAt:string;finishedAt?:string;error?:string}[]};
export function broadLearningStatus(record:StoredRun){
 if(developmentBlankSlateActive())return {status:'legacy' as const};
 const review=record.learningReview;if(!review&&!record.workflow?.learningPolicy)return {status:'legacy' as const};if(!review||!review.afterMission&&record.workflow?.learningPolicy)return {status:record.lifecycle?.ended?'pending' as const:'deferred' as const};
 const {outcomes:_outcomes,previous:_history,contradictionNote:_note,...status}=review;return {...status,status:review.status==='running'&&Date.now()>=Date.parse(review.expiresAt)?'indeterminate' as const:review.status};
}
export type Defer=(work:()=>Promise<unknown>)=>Promise<void>;
type LearningRunner={conductorRecord(caller:Caller,id:string):Promise<StoredRun>;conductorReviewLearning(caller:Caller,id:string,retry?:boolean,defer?:Defer):Promise<BroadLearningReview>};
/** Every mission run ends with learning for all agents. A request handler passes `afterReply` so the review is claimed before its reply and does its work after it.
 * Without it, as in the background runner, learning runs after the mission's final saved step. The mission result is already saved, so a learning failure stays on its review for an explicit retry. */
export async function learnAfterMission(store:LearningRunner,caller:Caller,id:string,afterReply?:Defer){
 if(developmentBlankSlateActive())return;
 try{if((await store.conductorRecord(caller,id)).lifecycle?.ended)await store.conductorReviewLearning(caller,id,false,afterReply);}catch{/* The saved mission is unchanged; Retry learning runs it again. */}
}
/** Learning for all agents after the mission ends: the mission's pending outcomes are saved, then every agent's tables are read once.
 * A failed save or read is recorded for an explicit retry. It never changes the saved mission result, dispatches work or retries automatically. */
export function createConductorLearningStore(journal:Journal,atomic:AtomicStore,repository:()=>LearningRepository,saveOutcomes:(subject:string,missionId:string)=>Promise<void>){return {
 async conductorReviewLearning(caller:Caller,missionId:string,retry=false,defer?:Defer){
  if(developmentBlankSlateActive())return {id:'development-blank-slate',planDigest:'',scope:'all-agents' as const,afterMission:true as const,status:'completed' as const,startedAt:new Date().toISOString(),successCount:0,failureCount:0};
  const claim=await atomic<{acquired:boolean;review:BroadLearningReview}>('conductor-learning-reserved',state=>{
   const record=ownedRun(state,caller,missionId);if(!record.lifecycle?.ended)throw new RuntimeFailure('approval_required',POST_MISSION_LEARNING,409);
   const previous=record.learningReview,expired=previous?.status==='running'&&Date.now()>=Date.parse(previous.expiresAt);
   if(previous?.afterMission&&(previous.status==='completed'||previous.status==='running'&&!expired||!retry))return {changed:false,value:{acquired:false,review:previous}};
   const startedAt=new Date().toISOString(),review:BroadLearningReview={id:randomUUID(),planDigest:record.workflow?.review?.digest??'',scope:'all-agents',afterMission:true,status:'running',startedAt,expiresAt:new Date(Date.now()+90000).toISOString(),...(previous?{previous:[...(previous.previous??[]),{id:previous.id,planDigest:previous.planDigest,status:expired?'indeterminate':previous.status,startedAt:previous.startedAt,finishedAt:previous.finishedAt,error:previous.error}]}:{})};record.learningReview=review;return {value:{acquired:true,review}};
  });if(!claim.acquired)return claim.review;
  const finish=async()=>{
   let outcomes:BroadLearningReview['outcomes'],error:string|undefined,contradictionNote:string|undefined;
   try{contradictionNote=await contradictionMethodNoteForMission(missionId);}catch{contradictionNote=undefined;}
   try{
    await saveOutcomes(caller.subject,missionId);
    const repo=repository();
    // Teable publication and the table read wait for the minute drain. In-memory reviews used by tests still read immediately.
    outcomes=repo.deferredPublication?{success:[],failure:[]}:await withAgentLearningScope('a1',()=>readLearningScope(repo,'a1','all-agents',AbortSignal.timeout(75000)));
   }catch(failure){error=safeFailure(failure).message;}
   return atomic('conductor-learning-finished',state=>{
    const record=ownedRun(state,caller,missionId),review=record.learningReview;if(!review||review.id!==claim.review.id||review.status!=='running')return {changed:false,value:review??claim.review};review.finishedAt=new Date().toISOString();
    if(contradictionNote)review.contradictionNote=contradictionNote;
    if(error||!outcomes||Date.now()>=Date.parse(review.expiresAt)){review.status='failed';review.error=error??'Learning for all agents did not finish in time.';}
    else{review.status='completed';review.outcomes=outcomes;review.successCount=outcomes.success.length;review.failureCount=outcomes.failure.length;review.repositoryDigest=digest(outcomes);}return {value:review};
   });
  };
  if(!defer)return finish();
  const done:{review?:BroadLearningReview}={};await defer(async()=>{done.review=await finish();});return done.review??claim.review;
 },async conductorLearningStatus(caller:Caller,missionId:string){return broadLearningStatus(ownedRun((await journal.head()).state,caller,missionId));}
};}
