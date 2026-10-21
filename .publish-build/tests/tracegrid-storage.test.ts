import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import {createDurableStore as durableStore} from '../lib/tracegrid/runtime/durable-store';
import {controlledLearning} from './learning-fixtures';
const createDurableStore=(journal:Journal)=>durableStore(journal,controlledLearning());
import { createAgentRuntime } from "../lib/tracegrid/runtime/engine";
import { initialWorkspace, type Commit, type Journal } from "../lib/tracegrid/runtime/persistence-types";
import { administrator } from "./runtime-fixtures";
import { seedCommit } from "./storage-fixtures";
import { decodeJournalState, encodeJournalState, JOURNAL_STATE_LIMIT, parseCommit } from "../lib/tracegrid/runtime/journal-format";
import type { ToolAdapter } from "../lib/tracegrid/runtime/contracts";
function controlledJournal() {
  const rows: Commit[] = [seedCommit()]; let fail = false;
  const journal: Journal = {
    async head() { return structuredClone(rows.at(-1)!); },
    async append(commit) { if (fail || rows.some(row => row.version === commit.version)) throw new Error("Unique key conflict"); rows.push(structuredClone(commit)); },
    async completions(id) { return [...rows].reverse().flatMap(row => row.completion && (!id || row.completion.invocation.id === id) ? [structuredClone(row.completion)] : []); },
  }; return { journal, rows, failWrites() { fail = true; } };
}
test("independent store instances share durable workspace and agent settings", async () => {
  const db = controlledJournal(); const first = createDurableStore(db.journal);
  await first.saveWorkspace({ draft: { ...initialWorkspace.draft, name: "Saved draft" } }, administrator);
  await first.saveAgentConfiguration("agent-1", "prompt", { document: "Public sources only" }, administrator);
  const restarted = createDurableStore(db.journal);
  assert.equal((await restarted.workspace(administrator)).draft.name, "Saved draft");
  assert.deepEqual((await restarted.agentConfigurations(administrator))[0].configuration.prompt, { document: "Public sources only" });
});
test("concurrent instances claim one task once and preserve its atomic completion", async () => {
  const db = controlledJournal(); let calls = 0;
  const adapter: ToolAdapter = { check: async (_, tools) => ({ tools }), execute: async (_c, _t, _a, permit) => { await permit.beforeDispatch(); calls++; await new Promise(resolve => setTimeout(resolve, 20)); return { data: { source: "controlled response" } }; } };
  const runtime = () => createAgentRuntime({ store: createDurableStore(db.journal), identity: { authenticate: async () => administrator }, adapters: { mcp: adapter, api: adapter, managed: adapter } });
  const results = await Promise.allSettled([runtime().execute("task-1"), runtime().execute("task-1")]);
  assert.equal(results.filter(item => item.status === "fulfilled").length, 1); assert.equal(calls, 1);
  assert.deepEqual((await runtime().execute("task-1")).result, { source: "controlled response" }); assert.equal(calls, 1);
  const finish = db.rows.find(row => row.completion)!;
  assert.equal(finish.state.tasks[0].status, "finished"); assert.equal(finish.completion!.evidence.length, 1); assert.equal(finish.completion!.handoff.stage, "validation"); assert(!("result" in finish.state.invocations[0]));
});
test("compare-and-swap merges independent simultaneous configuration changes", async () => {
  const db = controlledJournal(); const a = createDurableStore(db.journal); const b = createDurableStore(db.journal);
  await Promise.all([a.saveAgentConfiguration("agent-1", "prompt", "p", administrator), b.saveAgentConfiguration("agent-1", "documentation", "d", administrator)]);
  assert.deepEqual((await a.agentConfigurations(administrator))[0].configuration, { prompt: "p", documentation: "d" });
  assert.equal(new Set(db.rows.map(row => row.version)).size, db.rows.length);
});
test("a revocation in another instance blocks reservation", async () => {
  const db = controlledJournal(); const a = createDurableStore(db.journal); const b = createDurableStore(db.journal);
  const context = (await a.loadTask("task-1", administrator))!;
  await b.setGrant({ ...context.grant!, enabled: false }, administrator);
  await assert.rejects(() => a.reserveInvocation(context, administrator), { code: "permission_denied" }); assert.equal((await db.journal.head()).state.invocations.length, 0);
});
test("concurrent workspace patches preserve unrelated fields", async () => {
  const db = controlledJournal(); const a = createDurableStore(db.journal); const b = createDurableStore(db.journal);
  await Promise.all([a.saveWorkspace({ draft: { ...initialWorkspace.draft, name: "Persistent draft" } }, administrator), b.saveWorkspace({ briefing: null }, administrator)]);
  assert.equal((await a.workspace(administrator)).draft.name, "Persistent draft");
});
test("one store applies simultaneous commits in turn and retries a lost journal race", async () => {
  const db = controlledJournal(); const store = createDurableStore(db.journal); let conflicts = 0;
  const append = db.journal.append.bind(db.journal);
  db.journal.append = async (commit, operation, entityKey) => {
    if (conflicts < 1) { conflicts += 1; throw new Error("A newer runtime commit is already saved. Reload before saving again."); }
    return append(commit, operation, entityKey);
  };
  await Promise.all([
    store.saveWorkspace({ draft: { ...initialWorkspace.draft, name: "Named during the race" } }, administrator),
    store.saveWorkspace({ briefing: null }, administrator),
  ]);
  assert.equal(conflicts, 1);
  assert.equal((await store.workspace(administrator)).draft.name, "Named during the race");
  assert.equal(new Set(db.rows.map(row => row.version)).size, db.rows.length);
});
test("a permanent journal rejection stops on the first attempt and names the reason", async () => {
  const db = controlledJournal(); let attempts = 0;
  db.journal.append = async () => { attempts += 1; throw new Error("The runtime commit is larger than durable storage can keep."); };
  const store = createDurableStore(db.journal);
  await assert.rejects(() => store.saveAgentConfiguration("agent-1", "prompt", "oversized", administrator), (error: Error) => /larger than durable storage/.test(error.message) && /No uncommitted state was accepted/.test(error.message));
  assert.equal(attempts, 1);
});
test("failed persistence never becomes a successful local save", async () => {
  const db = controlledJournal(); const store = createDurableStore(db.journal); db.failWrites();
  await assert.rejects(() => store.saveWorkspace({ draft: { ...initialWorkspace.draft, name: "Unsaved" } }, administrator), { code: "storage_unavailable" }); assert.equal((await store.workspace(administrator)).draft.name, "");
});
test("destination approvals persist while private and credential-bearing URLs are blocked", async () => {
  const db = controlledJournal(); const store = createDurableStore(db.journal);
  await store.approveOrigin("https://approved.example.test/mcp", administrator);
  assert((await createDurableStore(db.journal).approvedOrigins()).includes("https://approved.example.test"));
  for (const url of ["https://127.0.0.1/mcp", "http://public.example.test/mcp", "https://public.example.test/mcp?token=private"]) await assert.rejects(() => store.approveOrigin(url, administrator), { code: "destination_blocked" });
});
test("journal commits stay inside the durable text limit and still open", () => {
  const commit = seedCommit();
  const encoded = encodeJournalState(JSON.stringify(commit));
  assert(encoded.startsWith("gz:"));
  assert(encoded.length <= JOURNAL_STATE_LIMIT);
  assert.equal(parseCommit(encoded).commitId, commit.commitId);
  assert.equal(decodeJournalState(JSON.stringify(commit)), JSON.stringify(commit));
  assert.throws(() => encodeJournalState(randomBytes(500000).toString("base64")), { code: "storage_unavailable" });
});
