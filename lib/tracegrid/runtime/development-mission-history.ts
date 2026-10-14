import { randomUUID } from 'node:crypto';
import { developmentBlankSlateActive } from '../governance/development-slate';
import { cleanWorkspace } from './lifecycle';
import { initialWorkspace, type Commit, type Journal, type RuntimeState } from './persistence-types';

const intakeScoped = (missionId: string) => missionId.startsWith('intake:');

/** Drops executed missions, their drafts, and their learning queue. Intake preparations, connections, and agent configuration stay. */
export function clearMissionHistory(state: RuntimeState) {
  const retrievals = new Set((state.sourceRetrievals ?? []).map(item => item.id));
  state.conductorRuns = [];
  state.missions = [];
  state.baseCalls = [];
  state.tasks = state.tasks.filter(task => retrievals.has(task.missionId));
  state.invocations = state.invocations.filter(item => retrievals.has(item.missionId));
  state.cognitiveRuns = (state.cognitiveRuns ?? []).filter(run => intakeScoped(run.missionId));
  state.agentHandoffs = (state.agentHandoffs ?? []).filter(item => intakeScoped(item.missionId));
  state.pendingLearning = (state.pendingLearning ?? []).filter(entry => intakeScoped(entry.missionId));
  state.workspaceHistory = [];
  state.sessionWorkspaces = {};
  state.workspaceAudits = [];
  state.workspace = cleanWorkspace(state.workspace);
  for (const agent of state.agents) agent.missionIds = [];
}

function historyPresent(state: RuntimeState) {
  const blankDraft = JSON.stringify(state.workspace.draft) === JSON.stringify(initialWorkspace.draft);
  const retrievals = new Set((state.sourceRetrievals ?? []).map(item => item.id));
  return Boolean(state.conductorRuns?.length || state.missions.length || state.baseCalls?.length || state.workspace.activeMissionId || state.workspace.plan || state.workspace.briefing || !blankDraft || state.workspaceHistory?.length || Object.keys(state.sessionWorkspaces ?? {}).length || state.tasks.some(task => !retrievals.has(task.missionId)) || state.agents.some(agent => agent.missionIds.length) || (state.pendingLearning ?? []).some(entry => !intakeScoped(entry.missionId)) || (state.cognitiveRuns ?? []).some(run => !intakeScoped(run.missionId)));
}

async function commitClear(journal: Journal) {
  const commitId = randomUUID();
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await journal.head();
    const state = structuredClone(current.state);
    if (!historyPresent(state)) return false;
    clearMissionHistory(state);
    const commit: Commit = { version: current.version + 1, commitId, state };
    try {
      await journal.append(commit, 'development-blank-slate', 'development-blank-slate');
      return true;
    } catch {
      const next = await journal.head();
      if (next.commitId === commitId) return true;
      if (next.version <= current.version) throw new Error('The mission-history clear did not save.');
    }
  }
  throw new Error('The mission-history clear could not be saved.');
}

/** A new development sign-in starts from an empty mission list. A journal problem does not block the sign-in. */
export async function blankDevelopmentMissionHistory() {
  if (!developmentBlankSlateActive()) return;
  try {
    const { teableJournal } = await import('./teable-journal');
    const { withConductorScope } = await import('../conductor/scope');
    const { TRACEGRID_APP } = await import('../conductor/auth');
    const { TRACEGRID_BASE } = await import('../conductor/contracts');
    const scanner = { appId: TRACEGRID_APP, baseId: TRACEGRID_BASE, subject: 'tracegrid-user:mission-scheduler' };
    await withConductorScope(scanner, () => commitClear(teableJournal));
  } catch (error) {
    console.error('[TraceGrid] Mission history was not cleared on this sign-in.', error instanceof Error ? error.message : error);
  }
}
