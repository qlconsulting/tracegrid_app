// Real database verification in an isolated namespace; no provider, email, or AI calls.
import assert from "node:assert/strict";
import { loadEnvFile } from "node:process";
import { createRuntimeRecord, queryRuntimeRows, deleteVerificationRecord } from "../lib/tracegrid/runtime/native-data";
import {createDurableStore as durableStore} from '../lib/tracegrid/runtime/durable-store';
import {controlledLearning} from './learning-fixtures';
const learning=controlledLearning();
const createDurableStore=(journal:Journal)=>durableStore(journal,learning);
import { createAgentRuntime } from "../lib/tracegrid/runtime/engine";
import { parseCommit } from "../lib/tracegrid/runtime/journal-format";
import type { Journal } from "../lib/tracegrid/runtime/persistence-types";
import type { ToolAdapter } from "../lib/tracegrid/runtime/contracts";
import { administrator } from "./runtime-fixtures";
import { seedCommit } from "./storage-fixtures";
loadEnvFile(".env.local");
const table = '"bsefETWqluitbiLBUXL"."tblxoLPeQMQt0CYUwoF"';
const prefix = `verification-${crypto.randomUUID()}:`;
// Throttle native API test traffic. This is not the production execution lock.
let gate = Promise.resolve();
async function io<T>(fn: () => Promise<T>) { const previous = gate; let release!: () => void; gate = new Promise<void>(resolve => { release = resolve; }); await previous; try { return await fn(); } finally { await new Promise(resolve => setTimeout(resolve, 150)); release(); } }
const query = (sql: string) => io(() => queryRuntimeRows(sql));
const journal: Journal = {
  async head() { const { rows } = await query(`SELECT "State" FROM ${table} WHERE "Commit_Key" LIKE '${prefix}%' ORDER BY "Revision" DESC LIMIT 1`); assert(rows[0]); return parseCommit(String(rows[0].State)); },
  async append(commit, operation, entityKey = "") { await io(() => createRuntimeRecord({ fldR06bQwcmpKsAWp2U: `${prefix}${commit.version}`, fldgU81lthIYD45TRip: commit.version, fldBDmtSn3BTuxeClDo: `verification:${operation}`, fldiMXv67sddpp3YOEO: JSON.stringify(commit), fld3ova2zOAhtRcJ4kH: entityKey })); },
  async completions(id) { const { rows } = await query(`SELECT "State" FROM ${table} WHERE "Commit_Key" LIKE '${prefix}%' AND "Operation" = 'verification:finish-invocation'${id ? ` AND "Entity_Key" = '${id}'` : ""} ORDER BY "Revision" DESC LIMIT 100`); return rows.flatMap(row => { const commit = parseCommit(String(row.State)); return commit.completion ? [commit.completion] : []; }); },
};
async function main() {
  try {
    await journal.append(seedCommit(), "initialize");
    const store = createDurableStore(journal); const workspace = await store.workspace(administrator);
    await store.saveWorkspace({ draft: { ...workspace.draft, name: "Isolated verification" } }, administrator);
    assert.equal((await createDurableStore(journal).workspace(administrator)).draft.name, "Isolated verification");
    await store.saveAgentConfiguration("agent-1", "prompt", { document: "Controlled context" }, administrator);
    assert.deepEqual((await createDurableStore(journal).agentConfigurations(administrator))[0].configuration.prompt, { document: "Controlled context" });
    let calls = 0;
    const adapter: ToolAdapter = { check: async (_, tools) => ({ tools }), execute: async (_c, _t, _a, permit) => { await permit.beforeDispatch(); calls++; await new Promise(resolve => setTimeout(resolve, 200)); return { data: { fixture: "No external request" } }; } };
    const runtime = () => createAgentRuntime({ identity: { authenticate: async () => administrator }, store: createDurableStore(journal), adapters: { mcp: adapter, api: adapter, managed: adapter } });
    const results = await Promise.allSettled([runtime().execute("task-1"), runtime().execute("task-1")]);
    assert.equal(calls, 1); assert(results.some(item => item.status === "fulfilled" && item.value.status === "succeeded"));
    assert.equal((await runtime().execute("task-1")).status, "succeeded"); assert.equal(calls, 1);
    const registry = await createDurableStore(journal).registry(administrator);
    assert.equal(registry.evidence.length, 1); assert.equal(registry.handoffs[0].stage, "validation"); assert.equal(registry.tasks[0].status, "finished");
    console.log(JSON.stringify({ nativePersistence: true, independentInstances: true, controlledCalls: calls, duplicateProviderCalls: 0, atomicEvidenceAndHandoff: true, externalProviderRequests: 0 }));
  } finally {
    const { rows } = await query(`SELECT "__id" FROM ${table} WHERE "Commit_Key" LIKE '${prefix}%' LIMIT 100`);
    for (const row of rows) await io(() => deleteVerificationRecord(String(row.__id)));
    console.log(JSON.stringify({ isolatedVerificationRowsRemoved: rows.length }));
  }
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Native persistence verification failed"); process.exitCode = 1; });
