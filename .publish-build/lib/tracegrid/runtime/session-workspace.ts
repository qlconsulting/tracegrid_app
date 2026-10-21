import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { initialWorkspace, workspaceSchema, type Journal, type RuntimeState, type Workspace } from './persistence-types';

const scope = new AsyncLocalStorage<{ id: string | null }>();
// Compared after parsing both sides; parsing fixes key order, so an untouched draft matches.
const emptyDraft = JSON.stringify(workspaceSchema.parse(structuredClone(initialWorkspace)).draft);
type ScopedState = RuntimeState & { workspaceScope?: { id: string; fallback: Workspace } };

/** Used only after the mission's stored ownership has been checked. Referencing
 * or acting on an older mission must use its original workspace, not the new
 * login's draft. null explicitly selects the pre-session legacy workspace. */
export function withWorkspaceSession<T>(id: string | null, work: () => Promise<T>): Promise<T> {
  return scope.run({ id }, work);
}
export function selectedWorkspaceSession(state: RuntimeState): string | undefined {
  return (state as ScopedState).workspaceScope?.id;
}

/** Project one workspace into the existing CAS journal without changing the
 * runtime's shared missions, reservations, evidence or configuration. Reads of
 * new sessions are empty and do not write, archive, cancel or resume anything. */
export function createSessionWorkspaceJournal(journal: Journal, currentSession: () => Promise<string | null>): Journal {
  return {
    async head() {
      const commit = structuredClone(await journal.head());
      const id = scope.getStore()?.id;
      const selected = id === undefined ? await currentSession() : id;
      if (!selected) return commit;
      const state = commit.state as ScopedState;
      state.workspaceScope = { id: selected, fallback: state.workspace };
      state.workspace = workspaceSchema.parse(state.sessionWorkspaces?.[selected]?.workspace ?? structuredClone(initialWorkspace));
      return commit;
    },
    async append(commit, operation, entityKey) {
      const stored = structuredClone(commit);
      const state = stored.state as ScopedState;
      if (state.workspaceScope) {
        const { id, fallback } = state.workspaceScope;
        (state.sessionWorkspaces ??= {})[id] = { workspace: workspaceSchema.parse(state.workspace), updatedAt: new Date().toISOString() };
        state.workspace = fallback;
        delete state.workspaceScope;
      }
      await journal.append(stored, operation, entityKey);
    },
    completions: (id, scope) => journal.completions(id, scope),
    settle: async () => { await journal.settle?.(); },
    ...(journal.committed ? { committed: (version: number) => journal.committed!(version) } : {}),
  };
}

export function savedSessionWorkspaces(state: RuntimeState): NonNullable<RuntimeState['workspaceHistory']> {
  const current = selectedWorkspaceSession(state);
  const entries = Object.entries(state.sessionWorkspaces ?? {}).filter(([id]) => id !== current);
  const legacy = (state as ScopedState).workspaceScope?.fallback;
  if (legacy) entries.push(['legacy', { workspace: legacy, updatedAt: legacy.activeMissionStartedAt ?? '' }]);
  return entries.filter(([, { workspace }]) => workspace.activeMissionId || workspace.plan || workspace.briefing || JSON.stringify(workspaceSchema.parse(workspace).draft) !== emptyDraft)
    .map(([id, { workspace, updatedAt }]) => ({
      id: `session-${id}`, at: updatedAt, actor: 'TraceGrid', reason: 'Saved workspace from another sign-in session',
      ...(workspace.activeMissionId ? { missionId: workspace.activeMissionId } : {}), workspace: structuredClone(workspace),
    }));
}
