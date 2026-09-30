import type { PlanDiscussionPending, PlanReview } from './contracts';

/** Old failed replies remain recoverable and cannot silently become acceptable. */
export function pendingPlanDiscussion(review:PlanReview):PlanDiscussionPending|undefined {
  if(review.pending)return review.pending;
  // An explicit acceptance saved by the older release is still the owner's decision.
  if(review.accepted)return;
  const reply=review.messages.at(-1);
  if(reply?.role!=='conductor'||!/^The requested change was not applied\./.test(reply.text))return;
  const request=review.messages.findLast(item=>item.role==='user'&&item.commandId===reply.commandId);
  return {kind:'generation-failed',commandId:reply.commandId,request:request?.text??'',message:'Your last requested change is still unresolved. Retry it or tell the Conductor how you want to proceed.'};
}
