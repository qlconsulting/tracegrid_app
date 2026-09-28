import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { executionGuidance } from '../lib/tracegrid/governance/execution';
import { AGENT_REPLICA_COUNT, AGENT_RUN_TOOL_LIMIT, allocateAgentTools, rankToolNeeds, replicaRoom, SPLIT_OPS_HALF, SPLIT_OPS_RULE, splitOpsDirective, toolAssignmentViolation, type ToolNeed } from '../lib/tracegrid/governance/split-ops';
import { queueSourceReplicas, SOURCE_REPLICA_LIMIT, type HandoffTask } from '../lib/tracegrid/conductor/source-handoff';
import { agentToolNeeds } from '../lib/tracegrid/conductor/tool-needs';
import { conductorAssignments } from '../lib/tracegrid/conductor-surface';
import { runSchema, type ConductorRun } from '../lib/tracegrid/conductor/contracts';
import { acceptReview, beginReview, ownerCaller, planEnvironment, toReview } from './plan-review-fixtures';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const GOVERNED_HASHES: Record<string, string> = {
  'lib/tracegrid/governance/split-ops.ts':
    'c53a07f75a35607b5d4ae30a9a07ab3e95f4005a428d3f087ae91780ea70ca84',
};

function hashFile(relPath: string): string {
  return createHash('sha256').update(readFileSync(join(REPO_ROOT, relPath))).digest('hex');
}

function source(relPath: string): string {
  return readFileSync(join(REPO_ROOT, relPath), 'utf8');
}

const tools = (count: number, prefix = 'tool') => Array.from({ length: count }, (_, index) => `${prefix}-${String(index).padStart(2, '0')}`);
const needs = (ids: string[], required = true): ToolNeed[] => ids.map((toolId, index) => ({ toolId, required, necessity: ids.length - index }));

test('TraceGrid split ops is hash-locked', () => {
  const drifted: string[] = [];
  for (const [relPath, expected] of Object.entries(GOVERNED_HASHES)) {
    const actual = hashFile(relPath);
    if (actual !== expected) drifted.push(`  ${relPath}\n    expected sha256:${expected}\n    actual   sha256:${actual}`);
  }
  if (drifted.length) {
    assert.fail(
      'TraceGrid split ops lock violated. The following files drifted from their frozen SHA-256:\n' +
        drifted.join('\n') +
        '\n\nUpdating the governed file requires strict written approval from the repository owner and a matching hash update in this test. See docs/governance/split-ops-lock.md.',
    );
  }
});

test('the lock document requires strict owner approval and records the owner instruction and hash', () => {
  const doc = source('docs/governance/split-ops-lock.md');
  for (const relPath of Object.keys(GOVERNED_HASHES)) assert.ok(doc.includes(relPath), `governance doc must list ${relPath}`);
  for (const hash of Object.values(GOVERNED_HASHES)) assert.ok(doc.includes(hash), 'the owner instruction record must carry the governed hash');
  assert.match(doc, /strict written approval/);
  assert.match(doc, /circumvent/);
  assert.match(doc, /Mission Commander/);
  assert.match(doc, /Teable/);
  assert.match(doc, /## Owner instruction\n\n- 2026-09-27\. Quintin: "/);
  assert.match(SPLIT_OPS_RULE, /at most 15 MCP tools in a run/);
  assert.match(SPLIT_OPS_RULE, /replicas 1 to 16 hold the 15 highest-priority required tools and replicas 17 to 32 hold the next required tools, up to 15/);
  assert.match(SPLIT_OPS_RULE, /strict written approval/);
  assert.equal(AGENT_RUN_TOOL_LIMIT, 15);
  assert.equal(AGENT_REPLICA_COUNT, 32);
  assert.equal(SPLIT_OPS_HALF, 16);
  assert.equal(SOURCE_REPLICA_LIMIT, AGENT_REPLICA_COUNT);
});

test('every run tool path stays wired to the governed rule', () => {
  assert.match(source('lib/tracegrid/conductor/store.ts'), /const violation=toolAssignmentViolation\(assignment\.toolIds,recordedSplitOps\(assignment\.splitOps\)\);if\(violation\)throw new RuntimeFailure\('permission_denied',violation,403\);/);
  const interactive = source('lib/tracegrid/conductor/interactive.ts');
  assert.match(interactive, /const allocation=allocateAgentTools\(agentToolNeeds\(agentId,planned\.tasks\)\);/);
  assert.match(interactive, /const allocation=replacement\?allocateAgentTools\(agentToolNeeds\(task\.agentId,withReplacement,holder\?\.toolIds\?\?\[\]\)\):undefined;/);
  assert.match(interactive, /splitOpsDirective\(agent\.name,allocation\.splitOps\)/);
  assert.match(interactive, /queueSourceReplicas\([^\n]*recordedSplitOps\(run\.agents\.find\(agent=>agent\.id===task\.agentId\)\?\.splitOps\)\)/);
  assert.match(interactive, /queuePageLinks\([^\n]*recordedSplitOps\(run\.agents\.find\(agent=>agent\.id===task\.agentId\)\?\.splitOps\)\)/);
  assert.equal((source('lib/tracegrid/conductor/source-handoff.ts').match(/const room = replicaRoom\(openReplicaTools\(tasks, task\.agentId\), task\.toolId, splitOps\);/g) ?? []).length, 2);
  assert.match(source('lib/tracegrid/conductor/service.ts'), /\$\{COMMAND_TOOL_RULE\} \$\{SPLIT_OPS_RULE\}/);
  assert.match(source('lib/tracegrid/conductor/contracts.ts'), /splitOps:z\.object\(\{first:z\.array\(z\.string\(\)\)\.max\(AGENT_RUN_TOOL_LIMIT\),second:z\.array\(z\.string\(\)\)\.max\(AGENT_RUN_TOOL_LIMIT\)\}\)\.strict\(\)\.optional\(\)/);
  for (const agentId of ['a1', 'a2', 'a3', 'a7']) assert.ok(executionGuidance(agentId).toolSelection.includes(SPLIT_OPS_RULE), agentId);
  const scripts = JSON.parse(source('package.json')).scripts as Record<string, string>;
  assert.match(scripts['test:split-ops'], /tests\/tracegrid-split-ops-lock\.test\.ts/);
  assert.match(scripts['test:tracegrid'], /tests\/tracegrid-split-ops-lock\.test\.ts/);
});

test('more than 15 tools keeps the top 15 by necessity unless more than 15 are required', () => {
  const required = tools(10, 'required');
  const optional = tools(10, 'optional');
  const allocation = allocateAgentTools([...needs(optional, false), ...needs(required)]);
  assert.equal(allocation.splitOps, undefined);
  assert.deepEqual(allocation.toolIds, [...required, ...optional.slice(0, 5)]);
  assert.deepEqual(allocation.unassigned, optional.slice(5));
  assert.deepEqual(allocateAgentTools(needs(tools(15))).toolIds, tools(15));
  assert.equal(allocateAgentTools(needs(tools(15))).splitOps, undefined);
  const reversed = needs(tools(40)).reverse();
  assert.deepEqual(allocateAgentTools(reversed), allocateAgentTools(needs(tools(40))), 'input order never changes the result');
  assert.deepEqual(rankToolNeeds([{ toolId: 'b', required: true, necessity: Number.NaN }, { toolId: 'a', required: true, necessity: 0 }]).map(need => need.toolId), ['a', 'b']);
  assert.deepEqual(rankToolNeeds([{ toolId: 'x', required: false, necessity: 9 }, { toolId: 'x', required: true, necessity: 1 }]), [{ toolId: 'x', required: true, necessity: 1 }]);
});

test('split ops gives replicas 1 to 16 the top 15 required tools and replicas 17 to 32 the next 15', () => {
  const required = tools(20);
  const split = allocateAgentTools(needs(required));
  assert.deepEqual(split.splitOps, { first: required.slice(0, 15), second: required.slice(15) });
  assert.deepEqual(split.toolIds, required);
  assert.equal(toolAssignmentViolation(split.toolIds, split.splitOps), null);
  assert.match(splitOpsDirective('Entity Research', split.splitOps!), /^Mission Commander directive: Entity Research runs in TraceGrid split ops\. Replicas 1 to 16 use 15 tools and replicas 17 to 32 use the other 5\./);
  const crowded = allocateAgentTools([...needs(tools(40)), { toolId: 'optional-high', required: false, necessity: 1000 }]);
  assert.deepEqual(crowded.splitOps, { first: tools(40).slice(0, 15), second: tools(40).slice(15, 30) });
  assert.deepEqual(crowded.unassigned, [...tools(40).slice(30), 'optional-high']);
  assert.equal(toolAssignmentViolation(crowded.toolIds, crowded.splitOps), null);
});

test('assignments outside the rule are rejected', () => {
  assert.equal(toolAssignmentViolation(tools(15)), null);
  assert.match(toolAssignmentViolation(tools(16))!, /at most 15 MCP tools/);
  assert.match(toolAssignmentViolation(['a', 'a'])!, /same tool twice/);
  assert.match(toolAssignmentViolation(tools(10), { first: tools(10), second: [] })!, /only when more than 15 tools are required/);
  assert.match(toolAssignmentViolation(tools(20), { first: tools(20).slice(0, 14), second: tools(20).slice(14) })!, /replicas 1 to 16 hold 15 tools/);
  assert.match(toolAssignmentViolation(tools(31), { first: tools(31).slice(0, 15), second: tools(31).slice(15) })!, /replicas 17 to 32 hold 1 to 15/);
  assert.match(toolAssignmentViolation(tools(20), { first: tools(20).slice(0, 15), second: [...tools(20).slice(16), 'tool-00'] })!, /separate tools/);
  assert.match(toolAssignmentViolation(tools(20), { first: tools(20).slice(0, 15), second: tools(21).slice(16) })!, /separate tools/);
  const run = { id: 'mission-1', requestId: '00000000-0000-4000-8000-000000000001', status: 'collecting', createdAt: '2026-09-27T00:00:00.000Z', updatedAt: '2026-09-27T00:00:00.000Z', stages: [], agents: [{ id: 'a7', name: 'Entity Research', task: 'Research filings.', expertise: [], status: 'Assigned', toolIds: tools(17), splitOps: { first: tools(16), second: ['tool-16'] } }], blockers: [] };
  assert.equal(runSchema.safeParse(run).success, false);
  assert.equal(runSchema.safeParse({ ...run, agents: [{ ...run.agents[0], splitOps: { first: tools(15), second: tools(17).slice(15) } }] }).success, true);
});

test('each split ops half opens at most 16 replicas, only on its own tools', () => {
  const split = allocateAgentTools(needs(tools(20))).splitOps!;
  const openFirst = Array(16).fill(split.first[0]);
  assert.equal(replicaRoom(openFirst, split.first[3], split), 0);
  assert.equal(replicaRoom(openFirst, split.second[0], split), 16);
  assert.equal(replicaRoom(openFirst, 'not-assigned', split), 0);
  assert.equal(replicaRoom(openFirst, 'any'), 16);
  const parent: HandoffTask = { agentId: 'a3', toolId: split.first[0], task: 'Search the public web for sources.', sources: ['web'], duty: 'search' };
  const found = Array.from({ length: 40 }, (_, index) => `https://example.org/${index}`);
  const first = queueSourceReplicas([parent], 0, found, new Set(), split);
  assert.equal(first.added, 16);
  assert.equal(first.waiting.length, 24);
  const secondParent: HandoffTask = { ...parent, toolId: split.second[0] };
  const both = queueSourceReplicas([...first.tasks, secondParent], first.tasks.length, first.waiting, new Set(), split);
  assert.equal(both.added, 16);
  assert.equal(both.tasks.filter(task => task.duty === 'extract').length, AGENT_REPLICA_COUNT);
  assert.equal(both.tasks.filter(task => task.duty === 'extract' && split.first.includes(task.toolId)).length, SPLIT_OPS_HALF);
  assert.equal(both.tasks.filter(task => task.duty === 'extract' && split.second.includes(task.toolId)).length, SPLIT_OPS_HALF);
  assert.equal(queueSourceReplicas([parent], 0, found).added, AGENT_REPLICA_COUNT, 'without split ops one parent still opens 32');
});

test('the conductor ranks plan tools by requested-source coverage, then plan order, and drops unused held tools first', () => {
  const planned = [
    { agentId: 'a7', toolId: 'late', sources: ['web'] },
    { agentId: 'a7', toolId: 'wide', sources: ['web', 'news', 'us-government'] },
    { agentId: 'a3', toolId: 'other', sources: ['web'] },
    { agentId: 'a7', toolId: 'late', sources: ['news'] },
  ];
  const ranked = rankToolNeeds(agentToolNeeds('a7', planned, ['stale']));
  assert.deepEqual(ranked.map(need => [need.toolId, need.required]), [['wide', true], ['late', true], ['stale', false]]);
  const held = tools(15, 'held');
  const replacement = allocateAgentTools(agentToolNeeds('a7', [{ agentId: 'a7', toolId: 'fresh', sources: ['web'] }], held));
  assert.equal(replacement.toolIds[0], 'fresh');
  assert.equal(replacement.toolIds.length, 15);
  assert.equal(replacement.splitOps, undefined);
});

test('the assignment surface shows both replica halves', () => {
  const split = allocateAgentTools(needs(tools(18))).splitOps!;
  const run = { id: 'mission-1', requestId: '00000000-0000-4000-8000-000000000001', status: 'collecting', createdAt: '2026-09-27T00:00:00.000Z', updatedAt: '2026-09-27T00:00:00.000Z', stages: [], agents: [{ id: 'a7', name: 'Entity Research', task: 'Research filings.', expertise: [], status: 'Assigned after plan acceptance · TraceGrid split ops', toolIds: tools(18), splitOps: split }], blockers: [] } as ConductorRun;
  assert.deepEqual(conductorAssignments(run)[0].splitOps, { first: 15, second: 3 });
  assert.equal(conductorAssignments({ ...run, agents: [{ ...run.agents[0], toolIds: tools(3), splitOps: undefined }] })[0].splitOps, undefined);
});

test('mission assignment enforces the limit after owner acceptance, before any grant check', async () => {
  const env = planEnvironment();
  const id = await beginReview(env);
  await toReview(env, id);
  await acceptReview(env, id);
  const record = env.state.conductorRuns![0];
  record.workflow!.activeCommand = { id: randomUUID(), until: new Date(Date.now() + 60000).toISOString() };
  record.deadline = record.workflow!.activeCommand.until;
  const collector = (toolIds: string[], splitOps?: { first: string[]; second: string[] }) => [...record.run.agents, { id: 'agent-1', name: 'Collector', task: 'Collect the report', expertise: [], toolIds, ...(splitOps ? { splitOps } : {}), status: 'assigned' }];
  await assert.rejects(() => env.store.conductorAssign(ownerCaller, id, record.token, collector(tools(16))), (error: Error & { status?: number }) => error.status === 403 && /at most 15 MCP tools in a run/.test(error.message));
  await assert.rejects(() => env.store.conductorAssign(ownerCaller, id, record.token, collector(tools(20), { first: tools(20).slice(0, 10), second: tools(20).slice(10) })), (error: Error & { status?: number }) => error.status === 403 && /replicas 1 to 16 hold 15 tools/.test(error.message));
  const split = allocateAgentTools(needs(tools(20))).splitOps!;
  await assert.rejects(() => env.store.conductorAssign(ownerCaller, id, record.token, collector(tools(20), split)), (error: Error & { status?: number }) => error.status === 403 && /exact tool grant is unavailable/.test(error.message));
  assert.equal(env.calls, 0);
});
