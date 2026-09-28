import { digest } from '../runtime/validation';
import { RuntimeFailure } from '../runtime/contracts';
import { assertAgentAssignments } from '../agent-contracts';
import { eligibleCollectors, narrowCollectionRequested } from './wide-net';
import { reviewedPlanSchema, type MissionPlan, type PlanReview, type StoredRun } from './contracts';
import type { RuntimeState } from '../runtime/persistence-types';

export const HUMAN_PLAN_GATE='The mission owner must explicitly accept the current collection plan before agent tasking.';
export const needsHumanPlan=(record:StoredRun)=>Boolean(record.planReviewRequired||record.workflow&&!record.lifecycle?.ended);
export const planScopeDigest=(record:StoredRun)=>digest({input:record.input,mission:record.mission});
export const planReviewDigest=(review:Pick<PlanReview,'revision'|'scopeDigest'|'plan'|'analyticAssignment'|'toolBindings'>)=>digest({revision:review.revision,scopeDigest:review.scopeDigest,plan:review.plan,analyticAssignment:review.analyticAssignment,toolBindings:review.toolBindings});
export function acceptedPlan(record:StoredRun) {
  const review=record.workflow?.review,accepted=review?.accepted;
  return Boolean(review&&accepted&&accepted.subject===record.caller.subject&&accepted.revision===review.revision&&accepted.digest===review.digest&&review.digest===planReviewDigest(review)&&review.scopeDigest===planScopeDigest(record));
}
export function assertAcceptedPlan(record:StoredRun) {
  if(needsHumanPlan(record)&&!acceptedPlan(record))throw new RuntimeFailure('approval_required',HUMAN_PLAN_GATE,409);
}
export function reviewToolBindings(state:RuntimeState,plan:MissionPlan) {
  return [...new Set(plan.tasks.map(task=>task.toolId))].sort().map(id=>{const tool=state.tools.find(item=>item.id===id);if(!tool)throw new RuntimeFailure('permission_denied','A proposed tool is no longer available.',409);return {toolId:id,connectionId:tool.connectionId,connectionRevision:tool.connectionRevision,schemaDigest:tool.schemaDigest,effect:tool.effect};});
}
export function newPlanReview(record:StoredRun,plan:MissionPlan,analyticAssignment:string[],state:RuntimeState,previous?:PlanReview):PlanReview {
  const value={revision:(previous?.revision??0)+1,scopeDigest:planScopeDigest(record),plan:structuredClone(plan),analyticAssignment:[...analyticAssignment],toolBindings:reviewToolBindings(state,plan),createdAt:new Date().toISOString(),messages:previous?.messages??[]};
  return {...value,digest:planReviewDigest(value)};
}
export function reviewForRecord(record:StoredRun,state:RuntimeState):PlanReview|undefined {
  const flow=record.workflow;if(flow?.review)return flow.review;
  // Read compatibility for the received plan-chat release; projection performs no writes.
  if(flow?.step!=='plan-review'||!flow.plan||record.lifecycle?.ended||flow.activeCommand)return undefined;
  assertNoCollection(state,record);
  const review=newPlanReview(record,flow.plan,flow.analyticAssignment??[],state);
  review.createdAt=record.run.updatedAt;review.messages=(flow.planChat??[]).slice(-40).map((item,index)=>({commandId:`legacy-${index}`,role:item.role,text:item.content,at:item.at,revision:1}));return review;
}
export function assertReviewVersion(record:StoredRun,revision:number,expectedDigest:string) {
  const review=record.workflow?.review;
  if(!review||record.cancellation||record.lifecycle?.ended||record.run.status!=='planning'||record.workflow?.step!=='plan-review'||review.accepted||review.revision!==revision||review.digest!==expectedDigest||review.digest!==planReviewDigest(review)||review.scopeDigest!==planScopeDigest(record))throw new RuntimeFailure('permission_denied','The plan changed or is no longer awaiting review. Refresh and review the current version.',409);
  return review;
}
export function assertNoCollection(state:RuntimeState,record:StoredRun) {
  const id=record.run.id;
  if(record.taskIds.length||record.toolGrants?.length||record.collection?.length||state.tasks.some(task=>task.missionId===id)||state.invocations.some(item=>item.missionId===id))throw new RuntimeFailure('task_busy','Existing collection must be reconciled before changing the plan.',409);
}
type Catalog={tools:{id:string;agentIds:string[]}[]};
/** Proposals never manufacture permissions. A broad revision retains every eligible collector. A single-record request may stay with the collectors already proposed. */
export function validateReviewPlan(record:StoredRun,raw:unknown,catalog:Catalog) {
  const plan=reviewedPlanSchema.parse(raw) as MissionPlan;const scope=record.input.missionRequest.searchScope;
  for(const task of plan.tasks) {
    if(!catalog.tools.some(tool=>tool.id===task.toolId&&tool.agentIds.includes(task.agentId))||scope?.mode==='selected'&&task.sources.some(id=>!scope.sources.includes(id)))throw new RuntimeFailure('permission_denied','That change is outside the selected sources or currently authorized agent and tool catalog. The current plan is unchanged.',403);
  }
  if(plan.tasks.length) {
    // Source-coverage shortfalls remain visible gaps, while an illegal agent/source pairing is refused.
    try{assertAgentAssignments(plan.tasks,plan.gaps,scope?{mode:scope.mode??'all',sources:scope.sources??[]}:undefined);}catch(error){if(!(error instanceof RuntimeFailure)||error.code!=='tool_unavailable')throw error;if(!plan.gaps.includes(error.message))plan.gaps.push(error.message.slice(0,2000));}
    const requestText=`${record.input.missionRequest.text}\n${record.input.missionRequest.objective??''}\n${record.input.missionRequest.expectedDeliverable?.specifics??''}`;
    if(!narrowCollectionRequested(requestText))for(const agent of eligibleCollectors(scope)) {
      if(!catalog.tools.some(tool=>tool.agentIds.includes(agent.id)))continue;
      const sources=scope?.mode==='selected'?agent.sources.filter(id=>scope.sources.includes(id)):agent.sources;
      if(sources.some(source=>!plan.tasks.some(task=>task.agentId===agent.id&&task.sources.includes(source))))throw new RuntimeFailure('permission_denied','The plan must keep every authorized collector and its in-scope sources. The current plan is unchanged.',403);
    }
  }
  return plan as MissionPlan;
}
