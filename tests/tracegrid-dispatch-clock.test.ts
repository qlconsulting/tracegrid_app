import assert from "node:assert/strict";
import { test } from "node:test";
import { createAgentRuntime, WINDOW_NOT_SENT, windowDeferred } from "../lib/tracegrid/runtime/engine";
import type { ToolAdapter } from "../lib/tracegrid/runtime/contracts";
import { administrator, controlledStore, taskContext } from "./runtime-fixtures";

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function fixture(execute: ToolAdapter["execute"], options: { timeoutMs: number; startBy?: number; signal?: AbortSignal; slowLoad?: number }) {
  const repository = controlledStore(taskContext());
  const loadTask = repository.store.loadTask.bind(repository.store);
  // A slow saved-state read stands in for journal saves waiting their turn before dispatch.
  if (options.slowLoad) repository.store.loadTask = async (...args) => { await sleep(options.slowLoad!); return loadTask(...args); };
  const state = { calls: 0, sent: 0 };
  const adapter: ToolAdapter = { check: async (_, tools) => ({ tools }), execute: async (...args) => { state.calls++; return execute(...args); } };
  const runtime = createAgentRuntime({ identity: { authenticate: async () => administrator }, store: repository.store, adapters: { mcp: adapter, api: adapter, managed: adapter }, timeoutMs: options.timeoutMs, ...(options.startBy !== undefined ? { startBy: options.startBy } : {}), ...(options.signal ? { signal: options.signal } : {}) });
  return { repository, runtime, state };
}

test("the provider's budget starts at the dispatch check, not at reservation", async () => {
  let f!: ReturnType<typeof fixture>;
  f = fixture(async (_connection, _tool, _args, permit) => { await permit.beforeDispatch(); f.state.sent++; await sleep(1400); return { data: { records: ["answer"] } }; }, { timeoutMs: 2000, slowLoad: 500 });
  await f.repository.store.reviewLearning(f.repository.context, administrator); // warm the learning fixture so only the reads are slow
  const result = await f.runtime.execute("task-1");
  // About 1 s of saved-state reads before dispatch and 1.4 s of provider time: over the 2 s budget in all, but each part fits.
  assert.equal(result.status, "succeeded");
  assert.equal(result.dispatched, true);
  assert.equal(f.state.sent, 1);
});

test("inside a step window, saves before dispatch may run until the call's last start time", async () => {
  let f!: ReturnType<typeof fixture>;
  f = fixture(async (_connection, _tool, _args, permit) => { await permit.beforeDispatch(); f.state.sent++; await sleep(200); return { data: { records: ["answer"] } }; }, { timeoutMs: 400, slowLoad: 500, startBy: Date.now() + 6000 });
  await f.repository.store.reviewLearning(f.repository.context, administrator);
  const result = await f.runtime.execute("task-1");
  // About 1 s of saved-state reads, longer than the 400 ms call budget: a wave's saves wait their turn, and the window still has room.
  assert.equal(result.status, "succeeded");
  assert.equal(result.dispatched, true);
  assert.equal(f.state.sent, 1);
});

test("a call stopped before its dispatch check is a known failure and sends nothing late", async () => {
  let f!: ReturnType<typeof fixture>;
  f = fixture(async (_connection, _tool, _args, permit) => { await sleep(400); await permit.beforeDispatch(); f.state.sent++; return { data: { late: true } }; }, { timeoutMs: 100 });
  const result = await f.runtime.execute("task-1");
  assert.equal(result.status, "failed");
  assert.equal(result.dispatched, false);
  assert.equal(result.error?.code, "timeout");
  assert.match(result.error?.message ?? "", /before tool dispatch/);
  await sleep(500);
  assert.equal(f.state.sent, 0, "the dispatch check refuses once the outcome is recorded");
  assert.equal((await f.runtime.execute("task-1")).status, "failed", "the recorded outcome is returned, not repeated");
  assert.equal(f.state.calls, 1);
});

test("a timeout after dispatch stays indeterminate and is never repeated", async () => {
  const f = fixture(async (_connection, _tool, _args, permit) => { await permit.beforeDispatch(); await sleep(1500); return { data: { late: true } }; }, { timeoutMs: 400 });
  const result = await f.runtime.execute("task-1");
  assert.equal(result.status, "indeterminate");
  assert.equal(result.dispatched, true);
  assert.equal((await f.runtime.execute("task-1")).status, "indeterminate");
  assert.equal(f.state.calls, 1);
});

test("a call that cannot start inside the step window is deferred before anything is saved", async () => {
  const f = fixture(async () => ({ data: {} }), { timeoutMs: 100, startBy: Date.now() - 1 });
  await assert.rejects(() => f.runtime.execute("task-1"), error => windowDeferred(error));
  assert.equal(f.repository.completed.length, 0);
  assert.equal(f.repository.rejected.length, 0);
  assert.equal(f.state.calls, 0);
});

test("a reserved call the window can no longer finish is not sent at dispatch", async () => {
  let f!: ReturnType<typeof fixture>;
  f = fixture(async (_connection, _tool, _args, permit) => { await sleep(800); await permit.beforeDispatch(); f.state.sent++; return { data: {} }; }, { timeoutMs: 2000, startBy: Date.now() + 300 });
  const result = await f.runtime.execute("task-1");
  assert.equal(result.status, "failed");
  assert.equal(result.dispatched, false);
  assert.equal(result.error?.message, WINDOW_NOT_SENT);
  assert.equal(f.state.sent, 0);
});

test("the caller's step deadline is a known failure before dispatch and uncertain after it", async () => {
  const before = fixture(async (_connection, _tool, _args, permit) => { await sleep(80); await permit.beforeDispatch(); return { data: {} }; }, { timeoutMs: 1000, signal: AbortSignal.timeout(30) });
  const early = await before.runtime.execute("task-1");
  assert.equal(early.status, "failed");
  assert.equal(early.dispatched, false);
  const after = fixture(async (_connection, _tool, _args, permit) => { await permit.beforeDispatch(); await sleep(1500); return { data: {} }; }, { timeoutMs: 5000, signal: AbortSignal.timeout(400) });
  const late = await after.runtime.execute("task-1");
  assert.equal(late.status, "indeterminate");
  assert.equal(late.dispatched, true);
});
