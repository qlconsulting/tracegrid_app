import { randomUUID } from 'node:crypto';
import type { Journal } from '../runtime/persistence-types';
import type { AtomicStore } from '../runtime/durable-store';
import { readLearningScope, type LearningEntry, type LearningRepository } from '../runtime/learning';
import { digest } from '../runtime/validation';
import { RuntimeFailure } from '../runtime/contracts';
import { safeFailure } from '../runtime/sanitize';
import { ownedRun } from './store';
import { acceptedPlan } from './plan-review';
import { withAgentLearningScope } from './scope';
import type { Caller, StoredRun } from './contracts';
export type BroadLearningReview={id:string;planDigest:string;scope:'all-agents';status:'running'|'completed'|'failed'|'cancelled';startedAt:string;expiresAt:string;finishedAt?:string;successCount?:number;failureCount?:number;repositoryDigest?:string;outcomes?:{success:LearningEntry[];failure:LearningEntry[]};error?:string;previous?:{id:string;planDigest:string;status:string;startedAt:string;finishedAt?:string;error?:string}[]};
export function broadLearningStatus(record:StoredRun){
 const review=record.learningReview;if(!review&&record.workflow?.learningPolicy!=='post-plan/1')return {status:'legacy' as const};if(!review)return {status:acceptedPlan(record)?'pending' as const:'deferred' as const};
 const {outcomes:_outcomes,previous:_history,...status}=review;return {...status,status:review.status==='running'&&Date.now()>=Date.parse(review.expiresAt)?'indeterminate' as const:review.status};
}
/** A bounded read alongside agent work after plan acceptance. No polling dispatch,
 * model completion, learning outcome, tool permission or automatic retry. */
export function createConductorLearningStore(journal:Journal,atomic:AtomicStore,repository:()=>LearningRepository){return {
 async conductorReviewLearning(caller:Caller,missionId:string,retry=false){
  const claim=await atomic<{acquired:boolean;review:BroadLearningReview}>('conductor-learning-reserved',state=>{
   const record=ownedRun(state,caller,missionId);const executed=Boolean(record.taskIds.length||record.collection?.length||state.tasks.some(task=>task.missionId===missionId)||state.invocations.some(item=>item.missionId===missionId));if(!acceptedPlan(record)||record.cancellation||record.lifecycle?.ended||record.workflow?.learningPolicy==='post-plan/1'&&!executed)throw new RuntimeFailure('approval_required','System learning starts after assigned agents have executed.',409);
   const previous=record.learningReview,currentPlan=record.workflow!.review!.digest,samePlan=previous?.planDigest===currentPlan,expired=previous?.status==='running'&&Date.now()>=Date.parse(previous.expiresAt);
   if(previous&&samePlan&&(!retry||previous.status==='completed'||previous.status==='running'&&!expired))return {changed:false,value:{acquired:false,review:previous}};
   const startedAt=new Date().toISOString(),review:BroadLearningReview={id:randomUUID(),planDigest:record.workflow!.review!.digest,scope:'all-agents',status:'running',startedAt,expiresAt:new Date(Date.now()+90000).toISOString(),...(previous?{previous:[...(previous.previous??[]),{id:previous.id,planDigest:previous.planDigest,status:!samePlan&&previous.status==='running'?'cancelled':expired?'indeterminate':previous.status,startedAt:previous.startedAt,finishedAt:previous.finishedAt,error:previous.error}]}:{})};record.learningReview=review;return {value:{acquired:true,review}};
  });if(!claim.acquired)return claim.review;
  let outcomes:BroadLearningReview['outcomes'],error:string|undefined;
  try{outcomes=await withAgentLearningScope('a1',()=>readLearningScope(repository(),'a1','all-agents',AbortSignal.timeout(75000)));}catch(failure){error=safeFailure(failure).message;}
  return atomic('conductor-learning-finished',state=>{
   const record=ownedRun(state,caller,missionId),review=record.learningReview;if(!review||review.id!==claim.review.id||review.status!=='running')return {changed:false,value:review??claim.review};review.finishedAt=new Date().toISOString();
   if(record.cancellation||record.lifecycle?.ended||!acceptedPlan(record)||record.workflow!.review!.digest!==review.planDigest){review.status='cancelled';review.error='The mission changed or ended; system learning was not applied.';}
   else if(error||!outcomes||Date.now()>=Date.parse(review.expiresAt)){review.status='failed';review.error=error??'The bounded system learning review did not complete.';}
   else{review.status='completed';review.outcomes=outcomes;review.successCount=outcomes.success.length;review.failureCount=outcomes.failure.length;review.repositoryDigest=digest(outcomes);if(record.workflow?.awaitingLearning){record.workflow.awaitingLearning=false;record.run.blockers=[];record.run.updatedAt=new Date().toISOString();}}return {value:review};
  });
 },async conductorLearningStatus(caller:Caller,missionId:string){return broadLearningStatus(ownedRun((await journal.head()).state,caller,missionId));}
};}
