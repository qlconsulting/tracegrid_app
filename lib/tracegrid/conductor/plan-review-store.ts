import { randomUUID } from 'node:crypto';
import type { AtomicStore } from '../runtime/durable-store';
import { RuntimeFailure, type Identity } from '../runtime/contracts';
import { digest } from '../runtime/validation';
import { traceGridCaller } from './auth';
import { finishRequestedCancellation } from './cancellation';
import { ownedRun as savedOwnedRun, validGrant } from './store';
import { applyClarification, applyRefinement, collectionRefinements } from './gap-refinements';
import { acceptedPlan, assertNoCollection, assertReviewVersion, newPlanReview, planReviewDigest, planScopeDigest, reviewForRecord, reviewToolBindings, validateReviewPlan } from './plan-review';
import type { Caller, MissionPlan, PlanDiscussionResolution } from './contracts';
import { pendingPlanDiscussion } from './plan-discussion-state';
import { withOwnerRequirements } from './plan-requirements';
import { decideAnalyticAgents } from './validation-handoff';
import type { RuntimeState } from '../runtime/persistence-types';

function ownedRun(state:RuntimeState,caller:Caller,id:string) {
  const record=savedOwnedRun(state,caller,id),flow=record.workflow;
  if(flow&&!flow.review&&flow.step==='plan-review'){flow.review=reviewForRecord(record,state);record.planReviewRequired=true;}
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
        if(pendingPlanDiscussion(review))throw new RuntimeFailure('approval_required','Resolve your pending plan request with the Conductor before accepting this version.',409);
        if(record.input.missionRequest.searchScope?.output.mode==='translated')throw new RuntimeFailure('tool_unavailable','Translated output needs an available translation path. Discuss the output language before accepting.',409);
        if(flow.commands.includes(commandId))throw new RuntimeFailure('invalid_arguments','This command ID is already in use.',409);
        const checked=validateReviewPlan(record,review.plan,catalog(state));
        if(!checked.tasks.length||checked.blockers.length)throw new RuntimeFailure('approval_required','The proposal has no executable collection tasks. Discuss its gaps before accepting.',409);
        if(digest(review.toolBindings)!==digest(reviewToolBindings(state,checked))||review.analyticAssignment.some(id=>!state.agents.some(agent=>agent.id===id&&agent.enabled)))throw new RuntimeFailure('permission_denied','A proposed tool or specialist changed. Discuss the plan again to refresh the proposal before accepting.',409);
        review.accepted={subject:caller.subject,email:actor.email,at:new Date().toISOString(),digest:review.digest,revision:review.revision,commandId};
        (flow.reviewCommands??={})[commandId]={digest:bound,status:'completed'};flow.commands.push(commandId);flow.plan=structuredClone(review.plan);flow.analyticAssignment=[...review.analyticAssignment];flow.awaitingPlanApproval=false;flow.pipeline='collection-first/1';flow.step='assign-agents';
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
        review.pending=pendingPlanDiscussion(review);
        review.messages.push({commandId,role:'user',text:message,at:new Date().toISOString(),revision});record.run.updatedAt=new Date().toISOString();return {value:{acquired:true,record}};
      });
    },
    async conductorFinishPlanDiscussion(caller:Caller,id:string,token:string,commandId:string,message:string,plan?:MissionPlan,resolution:PlanDiscussionResolution={action:plan?'revise':'answer'}) {
      return atomic('conductor-plan-response',state=>{
        const record=ownedRun(state,caller,id),flow=record.workflow!;const current=flow?.review;
        if(!current||record.token!==token||flow.activeCommand?.id!==commandId||current.accepted||record.lifecycle?.ended)throw new RuntimeFailure('permission_denied','This plan discussion reservation changed. No plan was replaced.',409);
        assertNoCollection(state,record);
        const request=current.messages.findLast(item=>item.role==='user'&&item.commandId===commandId)?.text??'';
        const now=new Date().toISOString();
        let review=current;
        if(plan||resolution.action==='withdraw'){
          const next=withOwnerRequirements(record,resolution.requirements);
          const checked=validateReviewPlan(next,plan??current.plan,catalog(state));
          const analytic=decideAnalyticAgents(next.input.features,[],`${next.input.missionRequest.text}\n${next.input.missionRequest.objective??''}\n${next.input.missionRequest.expectedDeliverable?.specifics??''}\n${next.mission?.focus.includes('Images')?'images':''}`).assigned;
          review=newPlanReview(next,checked,analytic,state,current);
          (record.ownerRevisions??=[]).push({at:now,commandId,subject:caller.subject,request,previousInput:structuredClone(record.input),previousMission:record.mission?structuredClone(record.mission):undefined});
          record.input=next.input;record.mission=next.mission;
          flow.analyticAssignment=[...analytic];flow.plannerDraft=undefined;flow.planningContext=undefined;
          if(record.mission){
            const mission=state.missions.find(item=>item.id===id);if(mission)mission.specification=structuredClone(record.mission);
            if(state.workspace.activeMissionId===id){state.workspace.draft=structuredClone(record.mission);state.workspace.revision++;}
          }
        }else if(resolution.action==='clarify'||resolution.action==='failed'){
          review.pending={kind:resolution.action==='failed'?'generation-failed':'clarification',commandId,request,message:message.slice(0,4000)};
        }
        review.messages.push({commandId,role:'conductor',text:message.slice(0,4000),at:now,revision:review.revision});flow.review=review;flow.plan=structuredClone(review.plan);flow.activeCommand=undefined;flow.reviewCommands![commandId].status='completed';
        record.run.status='planning';record.run.updatedAt=now;record.run.stages=record.run.stages.map(stage=>stage.id==='planning'?{...stage,status:'pending',detail:review.pending?'Your requested change is awaiting resolution in the plan conversation.':`Plan version ${review.revision} is waiting for explicit owner plan acceptance.`}:stage);
        finishRequestedCancellation(state,record);
        return {value:record};
      });
    },
    async conductorApproveRefinement(caller:Caller,id:string,commandId:string,refinementId:string,actor:Identity) {
      owner(caller,actor);const bound=digest({action:'approve-refinement',id,refinementId});
      return atomic('conductor-approve-refinement',state=>{
        const record=ownedRun(state,caller,id),flow=record.workflow!;
        const prior=flow.reviewCommands?.[commandId];
        if(prior){if(prior.digest!==bound)throw new RuntimeFailure('invalid_arguments','This plan command ID belongs to different inputs.',409);return {changed:false,value:record};}
        const review=requireAcceptedReview(record);commandRoom(flow.commands,flow.activeCommand);
        const refinement=collectionRefinements(review.plan,record.input.missionRequest.searchScope).find(item=>item.id===refinementId);
        if(!refinement)throw new RuntimeFailure('invalid_arguments','That refinement is not on the current plan.',409);
        if(flow.commands.includes(commandId))throw new RuntimeFailure('invalid_arguments','This command ID is already in use.',409);
        const started=collectionStarted(state,record);
        review.plan=started?noteOnly(review.plan,`Refinement applied: ${refinement.proposal} Collection already started, so existing external operations were not replayed.`):checkedPlan(state,record,applyRefinement(review.plan,refinement,record.input.missionRequest.searchScope));
        publishPlan(state,record,review);rememberDecision(flow,[refinementId],'approved',refinement.proposal);
        (flow.reviewCommands??={})[commandId]={digest:bound,status:'completed'};flow.commands.push(commandId);flow.awaitingPlanApproval=false;
        record.run.updatedAt=new Date().toISOString();
        return {value:record};
      });
    },
    async conductorIgnoreRefinements(caller:Caller,id:string,commandId:string,actor:Identity) {
      owner(caller,actor);const bound=digest({action:'ignore-refinements',id});
      return atomic('conductor-ignore-refinements',state=>{
        const record=ownedRun(state,caller,id),flow=record.workflow!;
        const prior=flow.reviewCommands?.[commandId];
        if(prior){if(prior.digest!==bound)throw new RuntimeFailure('invalid_arguments','This plan command ID belongs to different inputs.',409);return {changed:false,value:record};}
        const review=requireAcceptedReview(record);commandRoom(flow.commands,flow.activeCommand);
        if(flow.commands.includes(commandId))throw new RuntimeFailure('invalid_arguments','This command ID is already in use.',409);
        const open=collectionRefinements(review.plan,record.input.missionRequest.searchScope).filter(item=>!(flow.gapDecisions??[]).some(decision=>decision.id===item.id)).map(item=>item.id);
        rememberDecision(flow,open,'ignored');
        (flow.reviewCommands??={})[commandId]={digest:bound,status:'completed'};flow.commands.push(commandId);flow.awaitingPlanApproval=false;
        record.run.updatedAt=new Date().toISOString();
        return {value:record};
      });
    },
    async conductorClarifyPlan(caller:Caller,id:string,commandId:string,message:string,actor:Identity) {
      owner(caller,actor);const bound=digest({action:'clarify-plan',id,message});
      return atomic('conductor-clarify-plan',state=>{
        const record=ownedRun(state,caller,id),flow=record.workflow!;
        const prior=flow.reviewCommands?.[commandId];
        if(prior){if(prior.digest!==bound)throw new RuntimeFailure('invalid_arguments','This plan command ID belongs to different inputs.',409);return {changed:false,value:record};}
        const review=requireAcceptedReview(record);commandRoom(flow.commands,flow.activeCommand);
        if(flow.commands.includes(commandId))throw new RuntimeFailure('invalid_arguments','This command ID is already in use.',409);
        const previous=collectionRefinements(review.plan,record.input.missionRequest.searchScope).filter(item=>!(flow.gapDecisions??[]).some(decision=>decision.id===item.id)).map(item=>item.id);
        const update=applyClarification(review.plan,record.input.missionRequest.searchScope,message,collectionStarted(state,record));
        const savedScope=record.input.missionRequest.searchScope?structuredClone(record.input.missionRequest.searchScope):undefined;
        const savedMissionScope=record.mission?.sourceScope?structuredClone(record.mission.sourceScope):undefined;
        if(update.sources&&savedScope){
          record.input.missionRequest.searchScope={...savedScope,mode:'selected',sources:update.sources};
          if(record.mission)record.mission.sourceScope={mode:'selected',sources:[...update.sources],explicit:true};
        }
        let plan:MissionPlan;
        try{plan=validateReviewPlan(record,update.plan,catalog(state));}
        catch{
          if(savedScope)record.input.missionRequest.searchScope=savedScope;
          if(record.mission)record.mission.sourceScope=savedMissionScope;
          const disclosed=noteOnly(review.plan,update.note);
          try{plan=validateReviewPlan(record,disclosed,catalog(state));}catch{plan=review.plan;}
        }
        review.plan=plan;
        publishPlan(state,record,review);
        const open=collectionRefinements(review.plan,record.input.missionRequest.searchScope).filter(item=>!(flow.gapDecisions??[]).some(decision=>decision.id===item.id)).map(item=>item.id);
        rememberDecision(flow,[...new Set([...previous,...open])],'clarified',message);
        (flow.reviewCommands??={})[commandId]={digest:bound,status:'completed'};flow.commands.push(commandId);flow.awaitingPlanApproval=false;
        record.run.updatedAt=new Date().toISOString();
        return {value:record};
      });
    },
  };
}

function requireAcceptedReview(record:ReturnType<typeof ownedRun>) {
  const review=record.workflow?.review;
  if(!review||!acceptedPlan(record))throw new RuntimeFailure('approval_required','Accept the collection plan before a refinement. Chat cannot accept it.',409);
  if(record.cancellation||record.lifecycle?.ended)throw new RuntimeFailure('permission_denied','This mission is no longer open for a plan change.',409);
  return review;
}
function collectionStarted(state:RuntimeState,record:ReturnType<typeof ownedRun>) {
  const id=record.run.id;
  return Boolean(record.taskIds.length||record.toolGrants?.length||record.collection?.length||state.tasks.some(task=>task.missionId===id)||state.invocations.some(item=>item.missionId===id));
}
function noteOnly(plan:MissionPlan,note:string) {
  const next=structuredClone(plan);const text=note.replace(/\s+/g,' ').trim().slice(0,2000);
  if(text&&!next.gaps.includes(text)&&next.gaps.length<50)next.gaps.push(text);
  return next;
}
function checkedPlan(state:RuntimeState,record:ReturnType<typeof ownedRun>,candidate:MissionPlan) {
  const current=record.workflow!.review!.plan;
  try{return validateReviewPlan(record,candidate,catalog(state));}
  catch{try{return validateReviewPlan(record,current,catalog(state));}catch{return current;}}
}
function publishPlan(state:RuntimeState,record:ReturnType<typeof ownedRun>,review:NonNullable<ReturnType<typeof ownedRun>['workflow']>['review']) {
  if(!review)return;
  const flow=record.workflow!;
  review.scopeDigest=planScopeDigest(record);review.digest=planReviewDigest(review);
  if(review.accepted)review.accepted.digest=review.digest;
  flow.plan=structuredClone(review.plan);flow.review=review;flow.awaitingPlanApproval=false;
  if(record.mission){const mission=state.missions.find(item=>item.id===record.run.id);if(mission)mission.specification=structuredClone(record.mission);}
}
function rememberDecision(flow:NonNullable<ReturnType<typeof ownedRun>['workflow']>,ids:string[],decision:'approved'|'clarified'|'ignored',note?:string) {
  const at=new Date().toISOString(),prior=(flow.gapDecisions??[]).filter(item=>!ids.includes(item.id));
  flow.gapDecisions=[...prior,...ids.map(id=>({id,decision,...(note?{note:note.slice(0,500)}:{}),at}))];
}
