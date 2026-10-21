import { randomUUID } from 'node:crypto';
import { initialWorkspace, type RuntimeState, type Workspace } from './persistence-types';
import type { StoredRun, MissionLifecycleStatus } from '../conductor/contracts';
import { RuntimeFailure } from './contracts';

export function hasUnsettledWork(state:RuntimeState,record:StoredRun) {
  return record.run.status==='indeterminate' || state.invocations.some(item=>item.missionId===record.run.id&&['running','indeterminate'].includes(item.status)) || state.cognitiveRuns?.some(item=>item.missionId===record.run.id&&item.status==='running') || Boolean(state.baseCalls?.some(item=>item.missionId===record.run.id&&item.status==='running')) || Boolean(record.workflow?.activeCommand);
}
export function archiveWorkspace(state:RuntimeState,actor:string,reason:string,missionId?:string) {
  const workspace=state.workspace;
  if(workspace.draft.name||workspace.draft.description||workspace.plan||workspace.briefing||workspace.activeMissionId||workspace.draft.supportingMaterial||workspace.draft.contentSource||workspace.draft.keywords?.length) {
    (state.workspaceHistory??=[]).push({id:randomUUID(),at:new Date().toISOString(),actor,reason,missionId,workspace:structuredClone(workspace)});
  }
}
export function cleanWorkspace(previous:Workspace):Workspace {
  return {...structuredClone(initialWorkspace),revision:(previous.revision??0)+1};
}
export function assertWorkspaceRevision(workspace:Workspace,revision:number) {
  if((workspace.revision??0)!==revision)throw new RuntimeFailure('task_busy','The workspace changed in another operation. Refresh the saved state before retrying; your local draft was retained.',409);
}
/** Called inside the same CAS commit as the final result. A failed append cannot clear the saved workspace. */
export function finalizeMission(state:RuntimeState,record:StoredRun,status:MissionLifecycleStatus,ended:boolean) {
  const now=new Date().toISOString();const previous=record.lifecycle;
  const reset=ended&&!hasUnsettledWork(state,record)&&state.workspace.activeMissionId===record.run.id;
  record.lifecycle={status,persistedAt:now,completedAt:ended&&!hasUnsettledWork(state,record)?now:null,workspaceResetAt:previous?.workspaceResetAt??(reset?now:null),ended:ended&&!hasUnsettledWork(state,record)};
  const mission=state.missions.find(item=>item.id===record.run.id);
  if(record.lifecycle.ended)for(const task of state.tasks)if(task.missionId===record.run.id&&task.status==='queued')task.status='cancelled';
  if(mission){mission.state=record.lifecycle.ended?'closed':'paused';mission.lifecycleStatus=status;mission.finalizedAt=now;mission.persistenceStatus='persisted';}
  (state.workspaceAudits??=[]).push({id:randomUUID(),type:'mission-finalized',at:now,actor:record.caller.subject,missionId:record.run.id,message:`${status} saved with mission inputs, outputs and durable evidence references. ${record.lifecycle.ended?'Mission ended.':'Workspace retained for approval, replanning or reconciliation.'}`});
  if(reset){archiveWorkspace(state,record.caller.subject,'Terminal mission persisted',record.run.id);state.workspace=cleanWorkspace(state.workspace);state.workspaceAudits.push({id:randomUUID(),type:'workspace-reset',at:now,actor:record.caller.subject,missionId:record.run.id,message:'Active workspace cleared in the same durable commit as the terminal outcome. Historical records retained.'});}
}
