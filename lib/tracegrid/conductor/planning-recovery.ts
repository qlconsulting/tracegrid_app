import { LEARNING_REVISION_REQUIRED, type LearningEntry, type MethodRevision } from '../runtime/learning';
import type { RuntimeState } from '../runtime/persistence-types';
import { artifactsSchema, planSchema, type MissionPlan, type StoredRun } from './contracts';

// This exact historical error was thrown while constructing the cognitive context,
// before its generation callback could run. Ordinary timeouts do not prove this.
export const LEGACY_STEP_NOT_STARTED = 'This execution step exceeded its bound. Reconcile the existing operation before starting another mission.';
export const PLANNING_STEP_NOT_STARTED = 'Planning paused before generation because this step has too little time remaining. Resume the saved planning checkpoints.';

export function reviewedPlanningRevision(failures:LearningEntry[]):MethodRevision|undefined {
  const opaqueV5Key='aa4f80e39e05dda60534cb1311d46dc36f5e703bf112cbb080697a042b6e779d';
  if(!failures.length||!failures.every(entry=>[LEGACY_STEP_NOT_STARTED,PLANNING_STEP_NOT_STARTED].includes(entry.result)||entry.key===opaqueV5Key&&entry.agentId==='a1'&&entry.result==='The provider operation failed. Check the connection, authorization, and tool contract.'))return;
  return {approach:'Review the checkpointed planner draft using a schema-aligned proposal contract',steps:['Review scoped Success and Failure records','Reuse the saved planning context, applied planner definition and completed draft','Derive model field bounds and nullable proposal shapes from the runtime schema','Run one planning generation in its own lease and validate the returned stage contract before checkpointing'],validation:['Reject empty source lists, oversized fields and contradictory task/blocker states','Persist safe schema paths or model HTTP failure categories without response bodies or retries','Keep uncertain model outcomes blocked and revalidate current tool eligibility and mission scope'],revisionReason:'Planning v6 retains separate durable steps and leases for the documented pre-dispatch timeout and aligns the model contract with runtime task, source and field bounds. The recorded v5 provider failure did not identify its cause; this revision removes that contract drift and categorizes future API/schema failures without exposing provider content. It runs only a new authorized stage and never replays the historical operation.',addressesFailures:failures.map(entry=>entry.key)};
}

/** The Planning Agent specification this run already generated and applied, confirmed by its succeeded receipt, before any task or tool call exists. */
export function savedPlannerSpecification(state: RuntimeState, record: StoredRun): boolean {
  const id = record.run.id;
  if (!record.mission || record.lifecycle?.ended || record.workflow?.activeCommand || !record.workflow?.planningContext || record.taskIds.length || record.toolGrants?.length || record.collection?.length || state.tasks.some(task => task.missionId === id) || state.invocations.some(item => item.missionId === id)) return false;
  const receipts = (state.cognitiveRuns ?? []).filter(item => item.missionId === id);
  if (receipts.some(item => item.status === 'running')) return false;
  const specification = (record.diagnostics ?? []).findLast(item => item.agentId === 'a2' && item.phase === 'conductor:specify' && item.status === 'succeeded');
  if (!specification || !receipts.some(receipt => receipt.id === specification.cognitiveRunId && receipt.agentId === 'a2' && receipt.method.family === 'conductor:specify' && receipt.status === 'succeeded' && receipt.finishedAt === specification.at)) return false;
  const artifacts = artifactsSchema.safeParse(specification.output);
  const assigned = record.run.agents.find(agent => agent.id === 'a2')?.artifacts;
  return artifacts.success && Boolean(assigned) && Boolean(record.run.agents.find(agent => agent.id === 'a1')?.artifacts) && (['system', 'doctrine', 'spec', 'model', 'generatedAt'] as const).every(key => assigned![key] === artifacts.data[key]);
}

/** Recover only a completed planner draft followed by a provably undispatched a1 call. */
export function recoverablePlanningDraft(state: RuntimeState, record: StoredRun): MissionPlan | undefined {
  const flow = record.workflow;
  const id = record.run.id;
  if (!record.mission || record.lifecycle?.ended || flow?.step !== 'plan' || flow.activeCommand || flow.awaitingApproval || !['indeterminate', 'blocked'].includes(record.run.status) || record.taskIds.length || record.toolGrants?.length || flow.review?.accepted || record.collection?.length || record.run.result || state.workspace.activeMissionId !== id || state.tasks.some(task => task.missionId === id) || state.invocations.some(item => item.missionId === id)) return;
  const receipts = (state.cognitiveRuns ?? []).filter(item => item.missionId === id);
  if (!receipts.length || receipts.some(item => item.status === 'running')) return;
  const failed = receipts.filter(item => item.status === 'failed');
  const diagnostics = record.diagnostics ?? [];
  const last = diagnostics.at(-1);
  const gateStopped=record.run.status==='blocked'&&record.run.blockers.length===1&&record.run.blockers[0]===LEARNING_REVISION_REQUIRED&&failed.length===0&&!receipts.some(item=>item.agentId==='a1'&&item.method.family==='conductor:plan');
  let stoppedAt=record.run.updatedAt;
  if(!gateStopped){
    if (failed.length !== 1) return;
    const failure = failed[0];
    const contract = failure.method.contract as { phase?: string; version?: number } | undefined;
    if (failure.agentId !== 'a1' || failure.method.family !== 'conductor:plan' || contract?.phase !== 'plan' || ![4, 5, 6].includes(contract.version ?? 0) || ![LEGACY_STEP_NOT_STARTED, PLANNING_STEP_NOT_STARTED].includes(failure.error ?? '') || !failure.finishedAt) return;
    if (failure.error === LEGACY_STEP_NOT_STARTED && Date.now() < Date.parse(record.deadline)) return;
    if (record.run.blockers.length !== 1 || record.run.blockers[0] !== failure.error) return;
    if (last?.cognitiveRunId !== failure.id || last.agentId !== 'a1' || last.phase !== 'conductor:plan' || last.status !== 'failed' || last.error !== failure.error || last.at !== failure.finishedAt) return;
    stoppedAt=failure.startedAt;
  }
  const draft = diagnostics.findLast(item => item.agentId === 'a2' && item.phase === 'conductor:plan' && item.status === 'succeeded');
  const specification = diagnostics.findLast(item => item.agentId === 'a2' && item.phase === 'conductor:specify' && item.status === 'succeeded');
  const confirmed = (item: typeof draft) => item && receipts.some(receipt => receipt.id === item.cognitiveRunId && receipt.agentId === item.agentId && receipt.method.family === item.phase && receipt.status === 'succeeded' && receipt.finishedAt === item.at);
  if (!confirmed(draft) || !confirmed(specification) || !draft || !specification || specification.at > draft.at || draft.at > stoppedAt) return;
  if(gateStopped&&(last?.cognitiveRunId!==draft.cognitiveRunId||JSON.stringify(flow.plannerDraft)!==JSON.stringify(draft.output)))return;
  const plan = planSchema.safeParse(draft.output);
  const artifacts = artifactsSchema.safeParse(specification.output);
  const assigned = record.run.agents.find(agent => agent.id === 'a2')?.artifacts;
  if (!plan.success || plan.data.blockers.length || !artifacts.success || !assigned || !record.run.agents.find(agent => agent.id === 'a1')?.artifacts) return;
  if ((['system', 'doctrine', 'spec', 'model', 'generatedAt'] as const).some(key => assigned[key] !== artifacts.data[key])) return;
  return structuredClone(plan.data) as MissionPlan;
}
