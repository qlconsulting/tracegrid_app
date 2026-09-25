import type { RuntimeState } from '../runtime/persistence-types';
import { artifactsSchema, planSchema, type MissionPlan, type StoredRun } from './contracts';

// This exact historical error was thrown while constructing the cognitive context,
// before its generation callback could run. Ordinary timeouts do not prove this.
export const LEGACY_STEP_NOT_STARTED = 'This execution step exceeded its bound. Reconcile the existing operation before starting another mission.';
export const PLANNING_STEP_NOT_STARTED = 'Planning paused before generation because this step has too little time remaining. Resume the saved planning checkpoints.';

/** Recover only a completed planner draft followed by a provably undispatched a1 call. */
export function recoverablePlanningDraft(state: RuntimeState, record: StoredRun): MissionPlan | undefined {
  const flow = record.workflow;
  const id = record.run.id;
  if (!record.mission || record.lifecycle?.ended || flow?.step !== 'plan' || flow.activeCommand || flow.awaitingApproval || !['indeterminate', 'blocked'].includes(record.run.status) || record.taskIds.length || record.collection?.length || record.run.result || state.workspace.activeMissionId !== id || state.tasks.some(task => task.missionId === id) || state.invocations.some(item => item.missionId === id)) return;
  const receipts = (state.cognitiveRuns ?? []).filter(item => item.missionId === id);
  if (!receipts.length || receipts.some(item => item.status === 'running')) return;
  const failed = receipts.filter(item => item.status === 'failed');
  if (failed.length !== 1) return;
  const failure = failed[0];
  const contract = failure.method.contract as { phase?: string; version?: number } | undefined;
  if (failure.agentId !== 'a1' || failure.method.family !== 'conductor:plan' || contract?.phase !== 'plan' || ![4, 5].includes(contract.version ?? 0) || ![LEGACY_STEP_NOT_STARTED, PLANNING_STEP_NOT_STARTED].includes(failure.error ?? '') || !failure.finishedAt) return;
  if (failure.error === LEGACY_STEP_NOT_STARTED && Date.now() < Date.parse(record.deadline)) return;
  if (record.run.blockers.length !== 1 || record.run.blockers[0] !== failure.error) return;
  const diagnostics = record.diagnostics ?? [];
  const last = diagnostics.at(-1);
  if (last?.cognitiveRunId !== failure.id || last.agentId !== 'a1' || last.phase !== 'conductor:plan' || last.status !== 'failed' || last.error !== failure.error || last.at !== failure.finishedAt) return;
  const draft = diagnostics.findLast(item => item.agentId === 'a2' && item.phase === 'conductor:plan' && item.status === 'succeeded');
  const specification = diagnostics.findLast(item => item.agentId === 'a2' && item.phase === 'conductor:specify' && item.status === 'succeeded');
  const confirmed = (item: typeof draft) => item && receipts.some(receipt => receipt.id === item.cognitiveRunId && receipt.agentId === item.agentId && receipt.method.family === item.phase && receipt.status === 'succeeded' && receipt.finishedAt === item.at);
  if (!confirmed(draft) || !confirmed(specification) || !draft || !specification || specification.at > draft.at || draft.at > failure.startedAt) return;
  const plan = planSchema.safeParse(draft.output);
  const artifacts = artifactsSchema.safeParse(specification.output);
  const assigned = record.run.agents.find(agent => agent.id === 'a2')?.artifacts;
  if (!plan.success || plan.data.blockers.length || !artifacts.success || !assigned || !record.run.agents.find(agent => agent.id === 'a1')?.artifacts) return;
  if ((['system', 'doctrine', 'spec', 'model', 'generatedAt'] as const).some(key => assigned[key] !== artifacts.data[key])) return;
  return structuredClone(plan.data) as MissionPlan;
}
