import type { RuntimeState } from './persistence-types';

const INTAKE_OPERATIONS = { trigger: 160, keep: 100 };
const INTAKE_RUNS = { trigger: 100, keep: 50 };
const INTAKE_HANDOFFS = { trigger: 100, keep: 50 };
const UUID = /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi;
const intakeScoped = (missionId: string) => missionId.startsWith('intake:');

/** IDs still carried by saved drafts, workspace archives and missions. */
function referencedIds(state: RuntimeState) {
  return new Set(JSON.stringify([state.workspace, state.sessionWorkspaces, state.workspaceHistory, state.conductorRuns, state.missions]).match(UUID) ?? []);
}

/**
 * Trims finished intake history once it passes its bound. Mission records, the tool catalog and
 * source retrievals are never trimmed. Running work, anything a saved draft or mission references
 * and runs awaiting learning are always kept.
 */
export function retainHistory(state: RuntimeState) {
  const operations = state.intakeOperations ?? [];
  const runs = state.cognitiveRuns ?? [], intakeRuns = runs.filter(run => intakeScoped(run.missionId));
  const handoffs = state.agentHandoffs ?? [], intakeHandoffs = handoffs.filter(item => intakeScoped(item.missionId));
  if (operations.length <= INTAKE_OPERATIONS.trigger && intakeRuns.length <= INTAKE_RUNS.trigger && intakeHandoffs.length <= INTAKE_HANDOFFS.trigger) return;
  const referenced = referencedIds(state), learning = new Set((state.pendingLearning ?? []).map(entry => entry.runId));
  if (operations.length > INTAKE_OPERATIONS.trigger) {
    const recent = new Set(operations.slice(-INTAKE_OPERATIONS.keep).map(item => item.id));
    state.intakeOperations = operations.filter(item => item.status === 'running' || recent.has(item.id) || referenced.has(item.id));
  }
  if (intakeRuns.length > INTAKE_RUNS.trigger) {
    const recent = new Set(intakeRuns.slice(-INTAKE_RUNS.keep).map(run => run.id));
    state.cognitiveRuns = runs.filter(run => !intakeScoped(run.missionId) || run.status === 'running' || recent.has(run.id) || learning.has(run.id));
  }
  if (intakeHandoffs.length > INTAKE_HANDOFFS.trigger) {
    const recent = new Set(intakeHandoffs.slice(-INTAKE_HANDOFFS.keep).map(item => item.id));
    state.agentHandoffs = handoffs.filter(item => !intakeScoped(item.missionId) || recent.has(item.id));
  }
}
