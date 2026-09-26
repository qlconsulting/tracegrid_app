import type { RuntimeState } from '../runtime/persistence-types';
import { initialWorkspace } from '../runtime/persistence-types';
import type { StoredRun } from './contracts';
import { LEARNING_REVISION_REQUIRED } from '../runtime/learning';
import { digest } from '../runtime/validation';
import { acceptedPlan } from './plan-review';

/** This guard proves only that the FIRST specialist definition was stopped before dispatch. */
export function recoverableDefinitions(state:RuntimeState,record:StoredRun):boolean {
 const flow=record.workflow,id=record.run.id,accepted=flow?.review?.accepted;
 if(!record.mission||!accepted||!acceptedPlan(record)||flow?.step!=='define-agents'||flow.activeCommand||flow.awaitingApproval||flow.taskId||record.run.status!=='blocked'||record.run.blockers.length!==1||record.run.blockers[0]!==LEARNING_REVISION_REQUIRED||record.taskIds.length||record.collection?.length||record.run.result)return false;
 if(digest(flow.plan)!==digest(flow.review!.plan)||state.tasks.some(item=>item.missionId===id)||state.invocations.some(item=>item.missionId===id))return false;
 const receipts=(state.cognitiveRuns??[]).filter(item=>item.missionId===id);
 if(!receipts.length||receipts.some(item=>item.status!=='succeeded'||!item.finishedAt||item.finishedAt>accepted.at||!['a1','a2'].includes(item.agentId)))return false;
 if(!['a1:conductor:foundation','a2:conductor:specify','a2:conductor:plan','a1:conductor:plan'].every(key=>receipts.some(item=>`${item.agentId}:${item.method.family}`===key)))return false;
 if((record.diagnostics??[]).some(item=>item.status!=='succeeded'||!receipts.some(receipt=>receipt.id===item.cognitiveRunId&&receipt.finishedAt===item.at)))return false;
 if(record.run.agents.some(item=>!['a1','a2'].includes(item.id)&&item.artifacts)||!record.run.agents.some(item=>item.id==='a1'&&item.artifacts)||!record.run.agents.some(item=>item.id==='a2'&&item.artifacts))return false;
 const first=record.run.agents.find(item=>!item.artifacts);
 if(!first||first.status!=='blocked'||record.run.stages.find(item=>item.id==='specifying')?.detail!==LEARNING_REVISION_REQUIRED)return false;
 if(!record.lifecycle?.ended)return state.workspace.activeMissionId===id;
 // Prior releases closed this undispatched stop. Restore only that exact, untouched reset workspace.
 const archived=state.workspaceHistory?.findLast(item=>item.missionId===id&&item.reason==='Terminal mission persisted');
 return Boolean(record.lifecycle.status==='Blocked'&&record.lifecycle.workspaceResetAt&&archived&&archived.workspace.activeMissionId===id&&Date.parse(archived.at)>=Date.parse(record.lifecycle.workspaceResetAt)&&Date.parse(archived.at)-Date.parse(record.lifecycle.workspaceResetAt)<1000&&state.workspace.revision===archived.workspace.revision+1&&!state.workspace.activeMissionId&&!state.workspace.plan&&!state.workspace.briefing&&digest(state.workspace.draft)===digest(initialWorkspace.draft));
}
