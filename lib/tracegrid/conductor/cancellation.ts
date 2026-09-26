import type { StoredRun } from './contracts';
import type { RuntimeState } from '../runtime/persistence-types';
import { finalizeMission, hasUnsettledWork } from '../runtime/lifecycle';

/** Preserve an in-flight step's outcome before honoring the owner's saved stop. */
export function finishRequestedCancellation(state:RuntimeState,record:StoredRun) {
  if(!record.cancellation||record.lifecycle?.ended||hasUnsettledWork(state,record))return false;
  record.run.status='cancelled';record.run.updatedAt=new Date().toISOString();
  record.run.blockers=[...record.run.blockers,'Mission cancelled by the authorized owner.'];
  record.run.stages=record.run.stages.map(stage=>stage.status==='pending'||stage.status==='running'?{...stage,status:'blocked',detail:'Mission cancelled before this stage completed.'}:stage);
  if(record.workflow)record.workflow={...record.workflow,step:'done',awaitingApproval:false,activeCommand:undefined};
  finalizeMission(state,record,'Cancelled',true);
  return true;
}
