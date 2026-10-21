import assert from "node:assert/strict";
import { test } from "node:test";
import { AUTHORIZED_EMAIL } from "../lib/tracegrid/access-policy";
import { createAgentRuntime, authorizeTask } from "../lib/tracegrid/runtime/engine";
import { RuntimeFailure, type Connection, type Identity, type Invocation, type Registry, type RuntimeStore, type TaskContext, type ToolAdapter } from "../lib/tracegrid/runtime/contracts";
import { createRuntimeService } from "../lib/tracegrid/runtime/service";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { brotliCompressSync } from "node:zlib";
import { getGlobalDispatcher } from "undici";
import { authorizeDestination, createSafeTransport, globalFetchDispatcher, isPublicAddress } from "../lib/tracegrid/runtime/network";
import { connectionInputSchema, digest, toolIdentity, validateArguments } from "../lib/tracegrid/runtime/validation";
import { sanitize } from "../lib/tracegrid/runtime/sanitize";

import { administrator, controlledStore, taskContext } from "./runtime-fixtures";

function fixture(context = taskContext(), execute?: ToolAdapter["execute"]) {
  const repository = controlledStore(context);
  let calls = 0;
  const adapter: ToolAdapter = { check: async (_, tools) => ({ tools }), execute: async (...args) => { calls++; return execute ? execute(...args) : { data: { records: ["actual controlled response"] }, externalRequestReference: "provider-reference-1" }; } };
  const adapters = { mcp: adapter, api: adapter, managed: adapter };
  const runtime = createAgentRuntime({ identity: { authenticate: async () => administrator }, store: repository.store, adapters, timeoutMs: 100 });
  return { repository, adapters, runtime, get calls() { return calls; } };
}

test("missing identity and missing durable storage block every external call", async () => {
  const f = fixture();
  const noIdentity = createAgentRuntime({ identity: { authenticate: async () => null }, store: f.repository.store, adapters: f.adapters });
  await assert.rejects(() => noIdentity.execute("task-1", new Request("https://app.test", { headers: { "x-user-email": AUTHORIZED_EMAIL } })), { code: "authentication_required" });
  const noStorage = createAgentRuntime({ identity: { authenticate: async () => administrator }, store: null, adapters: f.adapters });
  await assert.rejects(() => noStorage.execute("task-1"), { code: "storage_unavailable" });
  assert.equal(f.calls, 0);
});

test("only the TraceGrid administrator email is authorized; old emails and foreign scopes are blocked", async () => {
  const context = taskContext();
  assert.equal(AUTHORIZED_EMAIL, "quintin@tracegrid.ai");
  assert.doesNotThrow(() => authorizeTask(context, administrator));
  for (const email of ["quintin@leveragelab.ai", "support@tracegrid.ai", "quintin@leveragelabe.ai", "quintin@leveragelab.com"]) assert.throws(() => authorizeTask(context, { ...administrator, email }), { code: "permission_denied" });
  assert.throws(() => authorizeTask(context, { ...administrator, role: "worker", taskId: "different-task", missionId: context.mission.id }), { code: "permission_denied" });
  context.task.missionId = "foreign-mission";
  assert.throws(() => authorizeTask(context, administrator), { code: "permission_denied" });
});

test("a call with no grant records one and reaches the provider; revoked, disabled and unchecked tools do not", async () => {
  const missing = taskContext(); missing.grant = null; const granted = fixture(missing);
  const result = await granted.runtime.execute(missing.task.id);
  assert.equal(result.status, "succeeded"); assert.equal(granted.calls, 1);
  assert.equal(granted.repository.context.grant?.enabled, true);
  assert.equal(granted.repository.context.grant?.schemaDigest, missing.tool.schemaDigest);
  for (const change of [
    (context: TaskContext) => { context.grant!.enabled = false; },
    (context: TaskContext) => { context.connection.enabled = false; },
    (context: TaskContext) => { context.connection.lastCheckedAt = null; },
    (context: TaskContext) => { context.tool.available = false; },
  ]) {
    const context = taskContext(); change(context); const f = fixture(context);
    await assert.rejects(() => f.runtime.execute(context.task.id));
    assert.equal(f.calls, 0); assert.equal(f.repository.rejected.length, 1);
  }
});

test("same remote tool names cannot cross connection identities", async () => {
  assert.notEqual(toolIdentity("connection-a", "lookup"), toolIdentity("connection-b", "lookup"));
  const context = taskContext(); context.tool.connectionId = "connection-2";
  const f = fixture(context); await assert.rejects(() => f.runtime.execute("task-1"), { code: "permission_denied" }); assert.equal(f.calls, 0);
});

test("connection edits and schema changes expire earlier tool grants", async () => {
  for (const change of [
    (context: TaskContext) => { context.connection.revision++; },
    (context: TaskContext) => { context.tool.inputSchema = { ...context.tool.inputSchema, title: "New contract" }; context.tool.schemaDigest = digest(context.tool.inputSchema); },
  ]) {
    const context = taskContext(); change(context); const f = fixture(context);
    await assert.rejects(() => f.runtime.execute(context.task.id)); assert.equal(f.calls, 0);
  }
});

test("invalid arguments and hidden raw credential fields are rejected before transport", async () => {
  const context = taskContext(); context.task.arguments = { query: 42 };
  const f = fixture(context); await assert.rejects(() => f.runtime.execute("task-1"), { code: "invalid_arguments" }); assert.equal(f.calls, 0);
  assert.throws(() => validateArguments({ type: "object" }, { authorization: "Bearer private-value" }), { code: "invalid_arguments" });
});

test("unknown and mutating operations require approval bound to the exact task", async () => {
  const context = taskContext(); context.tool.effect = "write";
  assert.throws(() => authorizeTask(context, administrator), { code: "approval_required" });
  context.task.writeApproval = { approvedBy: AUTHORIZED_EMAIL, taskDigest: digest({ taskId: context.task.id, missionId: context.mission.id, agentId: context.agent.id, connectionId: context.connection.id, connectionRevision: context.connection.revision, toolId: context.tool.id, arguments: context.task.arguments, schemaDigest: context.tool.schemaDigest }) };
  assert.doesNotThrow(() => authorizeTask(context, administrator));
  const reconfigured = structuredClone(context);
  reconfigured.connection.revision = reconfigured.tool.connectionRevision = reconfigured.grant!.connectionRevision = 2;
  assert.throws(() => authorizeTask(reconfigured, administrator), { code: "approval_required" });
  context.task.arguments.query = "changed write";
  assert.throws(() => authorizeTask(context, administrator), { code: "approval_required" });
  context.task.purpose = "harmless-test";
  assert.throws(() => authorizeTask(context, administrator), { code: "approval_required" });
});

test("success records provenance, sanitized results and a pending validation handoff atomically", async () => {
  const f = fixture(taskContext(), async () => ({ data: { value: "real controlled response", authorization: "Bearer private-token", text: "credential private-token" }, secretValues: ["private-token"], externalRequestReference: "external-123" }));
  const result = await f.runtime.execute("task-1");
  assert.equal(result.status, "succeeded"); assert.equal(result.externalRequestReference, "external-123");
  assert(!JSON.stringify(result).includes("private-token"));
  assert.deepEqual([result.missionId, result.taskId, result.agentId, result.connectionId], ["mission-1", "task-1", "agent-1", "connection-1"]);
  assert.equal(f.repository.completed.length, 1);
  const committed = f.repository.completed[0] as { evidence: { validation: string; invocationId: string }[]; handoff: { stage: string; outcome: string } };
  assert.equal(committed.evidence[0].validation, "pending"); assert.equal(committed.evidence[0].invocationId, result.id);
  assert.deepEqual([committed.handoff.stage, committed.handoff.outcome], ["validation", "collected"]);
});

test("duplicate queued work is claimed once and a completed result is reused without a call", async () => {
  const f = fixture(taskContext(), async () => { await new Promise(resolve => setTimeout(resolve, 20)); return { data: { ok: true } }; });
  const outcomes = await Promise.allSettled([f.runtime.execute("task-1"), f.runtime.execute("task-1")]);
  assert.equal(outcomes.filter(result => result.status === "fulfilled").length, 1); assert.equal(f.calls, 1);
  const existing = await f.runtime.execute("task-1"); assert.equal(existing.status, "succeeded"); assert.equal(f.calls, 1);
});

test("revocation after reservation still blocks the call and reaches QA/QC", async () => {
  const f = fixture();
  f.repository.afterReservation(() => f.repository.update(context => { context.grant!.enabled = false; }));
  const result = await f.runtime.execute("task-1");
  assert.equal(result.status, "blocked"); assert.equal(f.calls, 0);
  assert.equal((f.repository.completed[0].handoff as { stage: string }).stage, "blocked-requirement");
});

test("timeouts remain indeterminate and are never automatically repeated", async () => {
  const f = fixture(taskContext(), async (_connection, _tool, _args, permit) => { await permit.beforeDispatch(); await new Promise(resolve => setTimeout(resolve, 180)); return { data: { late: true } }; });
  const result = await f.runtime.execute("task-1");
  assert.equal(result.status, "indeterminate"); assert.equal(result.error?.code, "timeout"); assert.equal(result.result, undefined);
  assert.equal((await f.runtime.execute("task-1")).status, "indeterminate"); assert.equal(f.calls, 1);
});

test("provider and credential errors are failures, never mock evidence", async () => {
  for (const code of ["provider_error", "authentication_required", "mcp_error"] as const) {
    const f = fixture(taskContext(), async () => { throw new RuntimeFailure(code, "Controlled failure"); });
    const result = await f.runtime.execute("task-1");
    assert.notEqual(result.status, "succeeded"); assert.equal(result.result, undefined); assert.equal(f.repository.completed[0].evidence.length, 0);
    assert.equal((f.repository.completed[0].handoff as { stage: string }).stage, "blocked-requirement");
  }
});

test("audit failure does not erase the reservation or permit a provider retry", async () => {
  const f = fixture(); f.repository.failCommit();
  await assert.rejects(() => f.runtime.execute("task-1"), { code: "audit_unavailable" });
  await assert.rejects(() => f.runtime.execute("task-1"), { code: "task_busy" }); assert.equal(f.calls, 1);
});

test("the deliberate harmless test uses the same assigned-task execution path", async () => {
  const f = fixture(); const context = f.repository.context;
  const service = createRuntimeService({ identity: { authenticate: async () => administrator }, store: f.repository.store, adapters: f.adapters, allowedOrigins: ["https://tools.example.test"] });
  const result = await service.command({ action: "harmless-test", task: { missionId: context.mission.id, agentId: context.agent.id, connectionId: context.connection.id, toolId: context.tool.id, arguments: { query: "health metadata" } } }) as Invocation;
  assert.equal(result.status, "succeeded"); assert.equal(f.calls, 1); assert.equal(f.repository.context.task.purpose, "harmless-test"); assert.equal(f.repository.completed.length, 1);
});

test("configuration alone never produces Connected or last-checked claims", async () => {
  const context = taskContext(); context.connection.kind = "api"; context.connection.transport = "https-json"; context.connection.credential = { kind: "none" };
  const f = fixture(context); const service = createRuntimeService({ identity: { authenticate: async () => administrator }, store: f.repository.store, adapters: f.adapters, allowedOrigins: ["https://tools.example.test"] });
  const result = await service.command({ action: "configure", connectionId: "connection-1", connection: { name: "Changed", kind: "api", transport: "https-json", endpoint: "https://tools.example.test/mcp", enabled: true, credential: { kind: "none" } } }) as { connection: Connection };
  assert.equal(result.connection.health, "Not configured"); assert.equal(result.connection.lastCheckedAt, null); assert.equal(f.calls, 0);
});

test("private addresses, URL secrets, unapproved origins, and foreign-host forwarding are blocked", async () => {
  for (const address of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "192.168.0.2", "::1", "::ffff:127.0.0.1", "fc00::1"]) assert.equal(isPublicAddress(address), false);
  assert.equal(isPublicAddress("8.8.8.8"), true);
  for (const url of ["http://tools.example.test/mcp", "https://user:password@tools.example.test/mcp", "https://tools.example.test/mcp?token=secret", "https://foreign.example/mcp", "https://127.0.0.1/mcp"]) assert.throws(() => authorizeDestination(url, ["https://tools.example.test", "https://127.0.0.1"]), { code: "destination_blocked" });
  const transport = createSafeTransport("https://tools.example.test/mcp", ["https://tools.example.test"], { Authorization: "Bearer test-private" });
  await assert.rejects(() => transport.fetch("https://foreign.example/mcp"), { code: "destination_blocked" }); await transport.close();
});

test("loading the network module keeps Node's global fetch on an HTTP/1.1 dispatcher that decodes compressed bodies", async () => {
  assert.equal(getGlobalDispatcher(), globalFetchDispatcher, "Teable grant checks and AI calls use the built-in fetch through this dispatcher");
  const server = createServer((_request, response) => { response.writeHead(200, { "content-type": "application/json", "content-encoding": "br" }); response.end(brotliCompressSync(JSON.stringify({ grants: [] }))); });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try { const { port } = server.address() as AddressInfo; assert.deepEqual(await (await fetch(`http://127.0.0.1:${port}/`)).json(), { grants: [] }); }
  finally { await new Promise(resolve => server.close(resolve)); }
});

test("raw credential values and platform env aliases are never accepted as API configuration", () => {
  const base = { name: "Test", kind: "api", transport: "https-json", endpoint: "https://tools.example.test/mcp", enabled: true };
  assert(!connectionInputSchema.safeParse({ ...base, credential: { kind: "secret", alias: "TEABLE_APP_TOKEN" } }).success);
  assert(!connectionInputSchema.safeParse({ ...base, credential: { kind: "secret", alias: "SERVER_AUTH", value: "raw-secret" } }).success);
  assert(!connectionInputSchema.safeParse({ ...base, transport: "stdio", credential: { kind: "none" } }).success);
  assert(!JSON.stringify(sanitize({ password: "secret-a", text: "Bearer secret-b", url: "https://host/path?token=secret-c" })).includes("secret-"));
});
