import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { AUTHORIZED_EMAIL } from "../lib/tracegrid/access-policy";
import { authorizeTask } from "../lib/tracegrid/runtime/engine";
import { RuntimeFailure, type Connection, type Identity, type Invocation, type Registry, type RuntimeStore, type TaskContext } from "../lib/tracegrid/runtime/contracts";
import {reviewMethod,toolMethod} from '../lib/tracegrid/runtime/learning';
import {controlledLearning} from './learning-fixtures';
import { digest, toolIdentity } from "../lib/tracegrid/runtime/validation";

export const administrator: Identity = { subject: "verified-admin", email: AUTHORIZED_EMAIL, role: "administrator" };
export function taskContext(): TaskContext {
  const connection: Connection = { id: "connection-1", name: "Controlled server", kind: "mcp", transport: "streamable-http", endpoint: "https://tools.example.test/mcp", enabled: true, credential: { kind: "oauth", alias: "connection-1", audience: "https://tools.example.test/mcp" }, revision: 1, health: "Connected", lastCheckedAt: "2026-09-22T22:00:00Z", error: null };
  const inputSchema = { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false };
  const tool = { id: toolIdentity(connection.id, "lookup"), connectionId: connection.id, connectionRevision: connection.revision, remoteName: "lookup", title: "Lookup", inputSchema, effect: "read" as const, approvedForHarmlessTest: true, available: true, source: "mcp-discovery" as const, schemaDigest: digest(inputSchema) };
  return {
    revision: "1", mission: { id: "mission-1", state: "active", authorizedSubjects: [administrator.subject] }, agent: { id: "agent-1", enabled: true, missionId: "mission-1" },
    task: { id: "task-1", missionId: "mission-1", agentId: "agent-1", connectionId: connection.id, toolId: tool.id, arguments: { query: "public records" }, purpose: "collection", writeApproval: null },
    connection, tool, grant: { agentId: "agent-1", connectionId: connection.id, toolId: tool.id, enabled: true, schemaDigest: tool.schemaDigest, connectionRevision: connection.revision },
  };
}

/** TEST ONLY. This fake proves the durable repository contract; it is never imported by app code. */
export function controlledStore(initial = taskContext()) {
  let context = structuredClone(initial);
  let record: Invocation | null = null;
  const completed: { invocation: Invocation; evidence: unknown[]; handoff: unknown }[] = [];
  const rejected: unknown[] = [];
  let afterReservation: (() => void) | undefined;
  let failCommit = false;
  const registry = (): Registry => ({ connections: [context.connection], tools: [context.tool], grants: context.grant ? [context.grant] : [], agents: [{ id: context.agent.id, name: "Agent", role: "Collection" }], missions: [{ id: context.mission.id, name: "Mission" }], tasks: [{ id: context.task.id, missionId: context.mission.id, agentId: context.agent.id, connectionId: context.connection.id, toolId: context.tool.id, status: record?.status === "running" ? "running" : record ? "finished" : "queued" }], invocations: record ? [structuredClone(record)] : [], evidence: [], handoffs: [] });
  const learning=controlledLearning([context.agent.id]);
  const store: RuntimeStore = {
    durable: true,
    async reviewLearning(snapshot) { return {agent:await reviewMethod(learning,snapshot.agent.id,toolMethod(snapshot))}; },
    async deleteConnection() { context.connection.enabled=false;context.grant=null; },
    async registry() { return registry(); }, async getConnection(id) { return id === context.connection.id ? structuredClone(context.connection) : null; },
    async loadTask(id) { return id === context.task.id ? structuredClone(context) : null; },
    async ensureCallGrant(id) {
      if (id !== context.task.id) return null;
      const existing = context.grant && context.grant.agentId === context.agent.id && context.grant.connectionId === context.connection.id && context.grant.toolId === context.tool.id;
      if (!existing && context.agent.enabled && context.connection.enabled && context.tool.available && context.tool.connectionRevision === context.connection.revision) {
        context.grant = { agentId: context.agent.id, connectionId: context.connection.id, toolId: context.tool.id, enabled: true, schemaDigest: context.tool.schemaDigest, connectionRevision: context.connection.revision };
        context.revision = String(Number(context.revision) + 1);
      }
      return structuredClone(context);
    },
    async reserveInvocation(snapshot, identity) {
      if (snapshot.revision !== context.revision) throw new RuntimeFailure("permission_denied", "Registry changed.", 403);
      authorizeTask(context, identity);
      if (record) return { acquired: false, invocation: structuredClone(record) };
      record = { id: randomUUID(), taskId: context.task.id, missionId: context.mission.id, agentId: context.agent.id, connectionId: context.connection.id, toolId: context.tool.id, startedAt: new Date().toISOString(), finishedAt: null, durationMs: null, status: "running", externalRequestReference: null, error: null };
      afterReservation?.();
      return { acquired: true, invocation: structuredClone(record) };
    },
    async finishInvocation(invocation, evidence, handoff) {
      if (failCommit) throw new Error("Controlled persistence failure");
      record = structuredClone(invocation); completed.push({ invocation: structuredClone(invocation), evidence: structuredClone(evidence), handoff: structuredClone(handoff) });
    },
    async recordRejectedAttempt(id, identity, error) { rejected.push({ id, subject: identity.subject, error }); },
    async configureConnection(connection) { context.connection = connection; context.revision = String(Number(context.revision) + 1); },
    async replaceDiscoveredTools(id, revision, tools, health) { assert.equal(id, context.connection.id); assert.equal(revision, context.connection.revision); Object.assign(context.connection, health); if (tools[0]) context.tool = tools[0]; },
    async setConnectionHealth(id, revision, health) { assert.equal(id, context.connection.id); assert.equal(revision, context.connection.revision); Object.assign(context.connection, health); },
    async registerTool(tool) { context.tool = tool; },
    async setGrant(grant) { context.grant = grant; context.revision = String(Number(context.revision) + 1); },
    async setToolAccess() { context.revision = String(Number(context.revision) + 1); },
    async createHarmlessTestTask(input) { context.task = { ...context.task, ...input, id: randomUUID(), purpose: "harmless-test", writeApproval: null }; record = null; return context.task.id; },
  };
  return { store, completed, rejected, get context() { return context; }, update(change: (context: TaskContext) => void) { change(context); context.revision = String(Number(context.revision) + 1); }, afterReservation(callback: () => void) { afterReservation = callback; }, failCommit() { failCommit = true; } };
}
