import { randomUUID } from "node:crypto";
import { authorizeTask, requireAdministrator } from "./engine";
import { RuntimeFailure, type Connection, type Identity, type Invocation, type RuntimeStore, type TaskContext } from "./contracts";
import { digest } from "./validation";
import { workspaceSchema, type Commit, type Completion, type Journal, type RuntimeState, type Workspace } from "./persistence-types";
import { authorizeDestination } from "./network";

type Mutation<T> = { value: T; changed?: boolean; completion?: Completion; entityKey?: string; rejection?: Commit["rejection"] };
function replace<T>(items: T[], value: T, matches: (item: T) => boolean) { const index = items.findIndex(matches); if (index < 0) items.push(value); else items[index] = value; }
function contextFor(state: RuntimeState, id: string, actor: Identity): TaskContext | null {
  const stored = state.tasks.find(task => task.id === id);
  if (!stored) return null;
  const mission = state.missions.find(item => item.id === stored.missionId);
  const agent = state.agents.find(item => item.id === stored.agentId);
  const connection = state.connections.find(item => item.id === stored.connectionId);
  const tool = state.tools.find(item => item.id === stored.toolId);
  if (!mission?.authorizedSubjects.includes(actor.subject) || !agent || !connection || !tool) return null;
  const { status: _status, ...task } = stored;
  const context = { mission, agent: { id: agent.id, enabled: agent.enabled && agent.missionIds.includes(mission.id), missionId: mission.id }, task, connection, tool, grant: state.grants.find(item => item.agentId === agent.id && item.connectionId === connection.id && item.toolId === tool.id) ?? null };
  return { ...context, revision: digest(context) };
}
function currentConnection(state: RuntimeState, id: string, revision: number): Connection {
  const connection = state.connections.find(item => item.id === id);
  if (!connection || connection.revision !== revision) throw new RuntimeFailure("permission_denied", "Connection settings changed. Refresh before continuing.", 409);
  return connection;
}
/** Unique database commit keys provide compare-and-swap across instances. Every
 * result, evidence item, QA handoff and final task status commits in one record.
 * Full results stay in their completion record, rather than every later snapshot.
 */
export function createDurableStore(journal: Journal) {
  async function atomic<T>(operation: string, change: (state: RuntimeState) => Mutation<T>): Promise<T> {
    const commitId = randomUUID();
    for (let attempt = 0; attempt < 8; attempt++) {
      const current = await journal.head();
      const state = structuredClone(current.state);
      const result = change(state);
      if (result.changed === false) return result.value;
      const commit: Commit = { version: current.version + 1, commitId, state, ...(result.completion ? { completion: result.completion } : {}), ...(result.rejection ? { rejection: result.rejection } : {}) };
      try { await journal.append(commit, operation, result.entityKey); return result.value; }
      catch {
        const next = await journal.head();
        if (next.commitId === commitId) return result.value;
        if (next.version <= current.version) throw new RuntimeFailure("storage_unavailable", "The durable commit failed. No uncommitted state was accepted.", 503);
      }
    }
    throw new RuntimeFailure("storage_unavailable", "Concurrent changes prevented saving. Retry the configuration request.", 503);
  }
  const store: RuntimeStore = {
    durable: true,
    async registry(actor) {
      requireAdministrator(actor);
      const state = (await journal.head()).state;
      const completed = await journal.completions();
      const missionIds = new Set(state.missions.filter(item => item.authorizedSubjects.includes(actor.subject)).map(item => item.id));
      const visible = completed.filter(item => missionIds.has(item.invocation.missionId));
      const running = state.invocations.filter(item => item.status === "running" && missionIds.has(item.missionId));
      return { connections: state.connections, tools: state.tools, grants: state.grants,
        agents: state.agents.map(({ id, name, role }) => ({ id, name, role })),
        missions: state.missions.filter(item => missionIds.has(item.id)).map(({ id, name }) => ({ id, name })),
        tasks: state.tasks.filter(item => missionIds.has(item.missionId)).map(({ id, missionId, agentId, connectionId, toolId, status }) => ({ id, missionId, agentId, connectionId, toolId, status })),
        invocations: [...running, ...visible.map(item => item.invocation)].sort((a, b) => b.startedAt.localeCompare(a.startedAt)), evidence: visible.flatMap(item => item.evidence), handoffs: visible.map(item => item.handoff) };
    },
    async getConnection(id) { return (await journal.head()).state.connections.find(item => item.id === id) ?? null; },
    async loadTask(id, actor) { return contextFor((await journal.head()).state, id, actor); },
    async reserveInvocation(expected, actor) {
      const invocationId = randomUUID();
      const reserved = await atomic("reserve-invocation", state => {
        const context = contextFor(state, expected.task.id, actor);
        if (!context || context.revision !== expected.revision) throw new RuntimeFailure("permission_denied", "Task permissions changed before reservation.", 403);
        authorizeTask(context, actor);
        const existing = state.invocations.find(item => item.taskId === context.task.id);
        if (existing) return { changed: false, value: { acquired: existing.id === invocationId, invocation: existing } };
        const invocation: Invocation = { id: invocationId, taskId: context.task.id, missionId: context.mission.id, agentId: context.agent.id, connectionId: context.connection.id, toolId: context.tool.id, startedAt: new Date().toISOString(), finishedAt: null, durationMs: null, status: "running", externalRequestReference: null, error: null };
        state.invocations.push(invocation); state.tasks.find(item => item.id === context.task.id)!.status = "running";
        return { value: { acquired: true, invocation }, entityKey: invocation.id };
      });
      if (!reserved.acquired && reserved.invocation.status !== "running") {
        const completion = (await journal.completions(reserved.invocation.id))[0];
        if (!completion) throw new RuntimeFailure("audit_unavailable", "The completed task's audit record is missing. Do not repeat its call.", 503);
        return { acquired: false, invocation: completion.invocation };
      }
      return reserved as { acquired: true; invocation: Invocation } | { acquired: false; invocation: Invocation };
    },
    async finishInvocation(invocation, evidence, handoff) {
      await atomic("finish-invocation", state => {
        const existing = state.invocations.find(item => item.taskId === invocation.taskId);
        if (!existing || existing.id !== invocation.id) throw new RuntimeFailure("audit_unavailable", "The task reservation does not match its result.", 503);
        if (existing.status !== "running") return { value: undefined, changed: false };
        const { result: _result, ...metadata } = invocation;
        replace(state.invocations, metadata, item => item.id === invocation.id); state.tasks.find(item => item.id === invocation.taskId)!.status = "finished";
        return { value: undefined, completion: { invocation, evidence, handoff }, entityKey: invocation.id };
      });
    },
    async recordRejectedAttempt(taskId, actor, error) {
      await atomic("rejected-attempt", state => {
        const context = contextFor(state, taskId, actor);
        const rejection = { taskId, subject: actor.subject, error, at: new Date().toISOString() };
        if (!context) return { value: undefined, rejection };
        const invocation: Invocation = { id: randomUUID(), taskId, missionId: context.mission.id, agentId: context.agent.id, connectionId: context.connection.id, toolId: context.tool.id, startedAt: rejection.at, finishedAt: rejection.at, durationMs: 0, status: "blocked", externalRequestReference: null, error };
        return { value: undefined, rejection, entityKey: invocation.id, completion: { invocation, evidence: [], handoff: { invocationId: invocation.id, missionId: invocation.missionId, taskId, stage: "blocked-requirement", outcome: "blocked", evidenceIds: [], error } } };
      });
    },
    async configureConnection(connection, actor) {
      requireAdministrator(actor);
      await atomic("configure-connection", state => {
        const existing = state.connections.find(item => item.id === connection.id);
        if (existing && digest(existing) === digest(connection)) return { value: undefined, changed: false };
        if (connection.revision !== (existing?.revision ?? 0) + 1) throw new RuntimeFailure("permission_denied", "Connection settings changed. Refresh before saving.", 409);
        replace(state.connections, connection, item => item.id === connection.id); return { value: undefined };
      });
    },
    async replaceDiscoveredTools(id, revision, tools, health) {
      await atomic("discover-tools", state => { const connection = currentConnection(state, id, revision); state.tools = [...state.tools.filter(item => item.connectionId !== id), ...tools]; Object.assign(connection, health); return { value: undefined }; });
    },
    async setConnectionHealth(id, revision, health) { await atomic("check-connection", state => { Object.assign(currentConnection(state, id, revision), health); return { value: undefined }; }); },
    async registerTool(tool, actor) {
      requireAdministrator(actor);
      await atomic("register-tool", state => {
        currentConnection(state, tool.connectionId, tool.connectionRevision);
        const current = state.tools.find(item => item.id === tool.id);
        if (tool.source === "mcp-discovery" && current?.schemaDigest !== tool.schemaDigest) throw new RuntimeFailure("tool_unavailable", "The discovered contract changed. Refresh before reviewing it.");
        replace(state.tools, tool, item => item.id === tool.id); return { value: undefined };
      });
    },
    async setGrant(grant, actor) {
      requireAdministrator(actor);
      await atomic("set-tool-grant", state => {
        if (grant.enabled) {
          currentConnection(state, grant.connectionId, grant.connectionRevision);
          if (!state.tools.some(item => item.id === grant.toolId && item.available && item.schemaDigest === grant.schemaDigest) || !state.agents.some(item => item.id === grant.agentId && item.enabled)) throw new RuntimeFailure("tool_unavailable", "The agent or tool changed before its grant was saved.");
        }
        replace(state.grants, grant, item => item.agentId === grant.agentId && item.connectionId === grant.connectionId && item.toolId === grant.toolId); return { value: undefined };
      });
    },
    async createHarmlessTestTask(input, actor) {
      requireAdministrator(actor); const taskId = randomUUID();
      return atomic("create-test-task", state => {
        if (!state.tasks.some(item => item.id === taskId)) state.tasks.push({ ...input, id: taskId, purpose: "harmless-test", writeApproval: null, status: "queued" });
        const context = contextFor(state, taskId, actor);
        if (!context) throw new RuntimeFailure("permission_denied", "Select an authorized mission and assigned agent.", 403);
        authorizeTask(context, actor); return { value: taskId };
      });
    },
  };
  return Object.assign(store, {
    async health() { const head = await journal.head(); return { revision: head.version, providerVerified: head.state.invocations.some(item => item.status === "succeeded") }; },
    async workspace(actor: Identity) { requireAdministrator(actor); return (await journal.head()).state.workspace; },
    async saveWorkspace(input: Partial<Workspace>, actor: Identity) {
      requireAdministrator(actor); const patch = workspaceSchema.partial().strict().parse(input);
      return atomic("save-workspace", state => {
        const workspace = workspaceSchema.parse({ ...state.workspace, ...patch }) as Workspace; state.workspace = workspace;
        if (patch.plan && workspace.plan) {
          const id = `mission_${digest([actor.subject, workspace.plan.generatedAt, workspace.plan.mission]).slice(0, 24)}`;
          if (!state.missions.some(item => item.id === id)) { state.missions.push({ id, name: workspace.plan.mission.name, state: "active", authorizedSubjects: [actor.subject], specification: workspace.plan.mission }); for (const agent of state.agents) agent.missionIds.push(id); }
        }
        return { value: workspace };
      });
    },
    async approvedOrigins() { return (await journal.head()).state.approvedOrigins; },
    async approveOrigin(input: string, actor: Identity) {
      requireAdministrator(actor); let origin: string;
      try { origin = new URL(input).origin; } catch { throw new RuntimeFailure("destination_blocked", "Enter an HTTPS destination.", 400); }
      authorizeDestination(input, [origin]);
      await atomic("approve-destination", state => { if (!state.approvedOrigins.includes(origin)) state.approvedOrigins.push(origin); return { value: undefined }; }); return { origin };
    },
    async saveAgentConfiguration(agentId: string, section: string, value: unknown, actor: Identity) {
      requireAdministrator(actor);
      await atomic("save-agent-configuration", state => { const agent = state.agents.find(item => item.id === agentId); if (!agent) throw new RuntimeFailure("permission_denied", "The selected agent does not exist.", 403); agent.configuration[section] = value; return { value: undefined }; });
    },
    async agentConfigurations(actor: Identity) { requireAdministrator(actor); return (await journal.head()).state.agents.map(({ id, configuration }) => ({ id, configuration })); },
  });
}
