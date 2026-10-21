import type { createDurableStore } from './runtime/durable-store';
import { RuntimeFailure, type Identity } from './runtime/contracts';
import type { RuntimeState } from './runtime/persistence-types';
import { safeFailure, sanitize } from './runtime/sanitize';
import { withWorkspaceSession } from './runtime/session-workspace';
import { traceGridCaller } from './conductor/auth';
import { withConductorScope } from './conductor/scope';
import { ownedRun, projectedRun } from './conductor/store';
import { missionAgentSpecifications } from './conductor/specification-policy';
import { publicPlanText } from './conductor/plan-brief';
import type { Caller } from './conductor/contracts';
import type { AgentMissionDetails } from './agent-mission-details.types';

const phaseNames: Record<string, string> = {
  'conductor:foundation': 'Apply mission configuration', 'conductor:specify': 'Prepare agent specification',
  'conductor:tailor-specification': 'Tailor specialist configuration', 'conductor:plan': 'Prepare mission plan',
  'conductor:plan-review': 'Review mission plan', 'conductor:arguments': 'Prepare collection task',
  'conductor:validate': 'Validate collected sources', 'conductor:analyze': 'Analyze validated evidence',
  'conductor:consolidate': 'Consolidate mission findings', 'conductor:qa': 'Review mission quality',
  'conductor:report': 'Prepare mission report',
};

/** Saved, owner-scoped mission data. Never reconstruct historical RAG from current global settings. */
export function agentMissionDetails(state: RuntimeState, caller: Caller, missionId: string, agentId: string): AgentMissionDetails {
  const record = ownedRun(state, caller, missionId);
  const run = projectedRun(record, state);
  const assigned = run.agents.find(agent => agent.id === agentId);
  const roster = state.agents.find(agent => agent.id === agentId);
  if (!assigned && !roster) throw new RuntimeFailure('invalid_arguments', 'Choose an existing agent.', 404);
  const specification = missionAgentSpecifications(record).find(entry => entry.agentId === agentId);
  const cognitive = (state.cognitiveRuns ?? []).filter(item => item.missionId === missionId && item.agentId === agentId && item.subject === caller.subject);
  const knowledge = assigned ? [...cognitive].reverse().sort((a, b) => b.startedAt.localeCompare(a.startedAt)).find(item => item.knowledge)?.knowledge ?? null : null;
  const tasks: AgentMissionDetails['tasks'] = assigned ? state.tasks.filter(item => item.missionId === missionId && item.agentId === agentId && item.purpose === 'collection').map((task, index) => {
    const invocation = state.invocations.filter(item => item.missionId === missionId && item.taskId === task.id && item.agentId === agentId).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
    const planned = record.workflow?.plan?.tasks.find(item => item.agentId === agentId && item.toolId === task.toolId);
    return { id: task.id, description: publicPlanText(planned?.task || assigned.task || `Collection task ${index + 1}`, state), status: invocation?.status ?? task.status, startedAt: invocation?.startedAt ?? null, finishedAt: invocation?.finishedAt ?? null };
  }) : [];
  if (assigned) tasks.push(...cognitive.map(item => ({ id: item.id, description: phaseNames[item.method.family] ?? 'Mission preparation', status: item.status, startedAt: item.startedAt, finishedAt: item.finishedAt ?? null })));
  tasks.sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? ''));
  return {
    mission: { id: run.id, name: record.mission?.name || record.input.missionRequest.objective || 'Mission', status: run.status, updatedAt: run.updatedAt, ended: record.lifecycle?.ended === true },
    agent: { id: agentId, name: assigned?.name ?? roster!.name, assigned: Boolean(assigned), task: assigned ? publicPlanText(assigned.task, state) : '', status: assigned ? publicPlanText(assigned.status, state) : '' },
    specification: specification ? { outputs: specification.outputs, state: specification.state, mode: specification.mode } : null,
    knowledge, tasks,
  };
}

type Store = Pick<ReturnType<typeof createDurableStore>, 'conductorRecord' | 'conductorSnapshot'>;
export function createAgentMissionDetailsHandler({ authenticate, store }: { authenticate: (request: Request) => Promise<Identity | null>; store: Store }) {
  return async function GET(request: Request) {
    const headers = { 'Cache-Control': 'private, no-store' };
    try {
      const actor = await authenticate(request);
      if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to view mission agent details.', 401);
      const params = new URL(request.url).searchParams;
      const missionId = params.get('missionId'), agentId = params.get('agentId');
      if (!missionId || missionId.length > 160 || !agentId || agentId.length > 100) throw new RuntimeFailure('invalid_arguments', 'Choose a mission and agent.', 400);
      const caller = traceGridCaller(actor);
      return await withConductorScope(caller, async () => {
        const record = await store.conductorRecord(caller, missionId);
        return withWorkspaceSession(record.workspaceSessionId ?? null, async () => {
          const state = await store.conductorSnapshot(caller);
          return Response.json(sanitize(agentMissionDetails(state, caller, missionId, agentId)), { headers });
        });
      });
    } catch (error) {
      return Response.json({ error: safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : 503, headers });
    }
  };
}
