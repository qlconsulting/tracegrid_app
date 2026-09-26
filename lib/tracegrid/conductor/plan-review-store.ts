import { randomUUID } from 'node:crypto';
import type { AtomicStore } from '../runtime/durable-store';
import { RuntimeFailure, type Identity } from '../runtime/contracts';
import { digest } from '../runtime/validation';
import { traceGridCaller } from './auth';
import { finishRequestedCancellation } from './cancellation';
import { ownedRun as savedOwnedRun, projectedRun, validGrant } from './store';
import { assertNoCollection, assertReviewVersion, newPlanReview, reviewForRecord, reviewToolBindings, validateReviewPlan } from './plan-review';
import type { Caller, MissionPlan } from './contracts';
import type { RuntimeState } from '../runtime/persistence-types';

function ownedRun(state:RuntimeState,caller:Caller,id:string) {
  const record=savedOwnedRun(state,caller,id),flow=record.workflow;
  if(flow&&!flow.review&&flow.step==='plan-review'){flow.review=reviewForRecord(record,state);record.planReviewRequired=true;record.run=projectedRun(record);}
  return record;
}
function owner(caller:Caller,actor:Identity) {
  if(caller.subject!==traceGridCaller(actor).subject)throw new RuntimeFailure('permission_denied','Only the signed-in mission owner can review or accept this plan.',403);
}
function catalog(state:RuntimeState){return {tools:state.tools.map(tool=>({id:tool.id,agentIds:state.agents.filter(agent=>validGrant(state,agent.id,tool.id)).map(agent=>agent.id)}))};}
function commandRoom(commands:string[],active:unknown) {
  if(active)throw new RuntimeFailure('task_busy','A plan discussion is still being saved. Wait for its response before accepting or changing the plan.',409);
  if(commands.length>=100)throw new RuntimeFailure('unavailable','The mission exceeded its bounded execution steps.',409);
}
export function createHumanPlanStore(atomic:AtomicStore) {
  return {
    async conductorAcceptPlan(caller:Caller,id:string,commandId:string,revision:number,expectedDigest:string,actor:Identity) {
      owner(caller,actor);const bound=digest({action:'accept-plan',id,revision,expectedDigest});
      return atomic('conductor-accept-plan',state=>{
        const record=ownedRun(state,caller,id),flow=record.workflow!;
        const prior=flow?.reviewCommands?.[commandId];
        if(prior){if(prior.digest!==bound)throw new RuntimeFailure('invalid_arguments','This plan command ID belongs to different inputs.',409);return {changed:false,value:record};}
        const review=assertReviewVersion(record,revision,expectedDigest);commandRoom(flow.commands,flow.activeCommand);assertNoCollection(state,record);
        if(flow.commands.includes(commandId))throw new RuntimeFailure('invalid_arguments','This command ID is already in use.',409);
        const checked=validateReviewPlan(record,review.plan,catalog(state));
        if(!checked.tasks.length||checked.blockers.length)throw new RuntimeFailure('approval_required','The proposal has no executable collection tasks. Discuss its gaps before accepting.',409);
        if(digest(review.toolBindings)!==digest(reviewToolBindings(state,checked))||review.analyticAssignment.some(id=>!state.agents.some(agent=>agent.id===id&&agent.enabled)))throw new RuntimeFailure('permission_denied','A proposed tool or specialist changed. Discuss the plan again to refresh the proposal before accepting.',409);
        review.accepted={subject:caller.subject,email:actor.email,at:new Date().toISOString(),digest:review.digest,revision:review.revision,commandId};
        (flow.reviewCommands??={})[commandId]={digest:bound,status:'completed'};flow.commands.push(commandId);flow.plan=structuredClone(review.plan);flow.analyticAssignment=[...review.analyticAssignment];flow.awaitingPlanApproval=false;flow.step='assign-agents';
        record.run.updatedAt=new Date().toISOString();record.run.stages=record.run.stages.map(stage=>stage.id==='planning'?{...stage,status:'completed',detail:`Plan version ${review.revision} explicitly accepted by its owner. Agent tasking may now begin.`}:stage);
        return {value:record};
      });
    },
    async conductorBeginPlanDiscussion(caller:Caller,id:string,commandId:string,revision:number,expectedDigest:string,message:string,actor:Identity) {
      owner(caller,actor);const bound=digest({action:'discuss-plan',id,revision,expectedDigest,message});
      return atomic('conductor-plan-discussion',state=>{
        const record=ownedRun(state,caller,id),flow=record.workflow!;const prior=flow?.reviewCommands?.[commandId];
        if(prior){if(prior.digest!==bound)throw new RuntimeFailure('invalid_arguments','This plan command ID belongs to different inputs.',409);return {changed:false,value:{acquired:false,record}};}
        const review=assertReviewVersion(record,revision,expectedDigest);commandRoom(flow.commands,flow.activeCommand);assertNoCollection(state,record);
        if(flow.commands.includes(commandId)||review.messages.length>=40)throw new RuntimeFailure('invalid_arguments','This command was already used or the bounded plan discussion is full.',409);
        record.token=randomUUID();record.deadline=new Date(Date.now()+110000).toISOString();flow.activeCommand={id:commandId,until:record.deadline};flow.commands.push(commandId);(flow.reviewCommands??={})[commandId]={digest:bound,status:'running'};
        review.messages.push({commandId,role:'user',text:message,at:new Date().toISOString(),revision});record.run.updatedAt=new Date().toISOString();return {value:{acquired:true,record}};
      });
    },
    async conductorFinishPlanDiscussion(caller:Caller,id:string,token:string,commandId:string,message:string,plan?:MissionPlan) {
      return atomic('conductor-plan-response',state=>{
        const record=ownedRun(state,caller,id),flow=record.workflow!;const current=flow?.review;
        if(!current||record.token!==token||flow.activeCommand?.id!==commandId||current.accepted||record.lifecycle?.ended)throw new RuntimeFailure('permission_denied','This plan discussion reservation changed. No plan was replaced.',409);
        assertNoCollection(state,record);
        const review=plan?newPlanReview(record,validateReviewPlan(record,plan,catalog(state)),current.analyticAssignment,state,current):current;
        review.messages.push({commandId,role:'conductor',text:message.slice(0,4000),at:new Date().toISOString(),revision:review.revision});flow.review=review;flow.plan=structuredClone(review.plan);flow.activeCommand=undefined;flow.reviewCommands![commandId].status='completed';
        record.run.status='planning';record.run.updatedAt=new Date().toISOString();record.run.stages=record.run.stages.map(stage=>stage.id==='planning'?{...stage,status:'pending',detail:`Plan version ${review.revision} is waiting for explicit owner acceptance on the Collection page.`}:stage);
        finishRequestedCancellation(state,record);
        return {value:record};
      });
    },
  };
}
