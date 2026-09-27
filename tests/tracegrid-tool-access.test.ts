import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validGrant } from '../lib/tracegrid/conductor/store';
import { createDurableStore as durableStore } from '../lib/tracegrid/runtime/durable-store';
import type { Commit, Journal } from '../lib/tracegrid/runtime/persistence-types';
import { agentMayUse } from '../lib/tracegrid/tool-access';
import { administrator } from './runtime-fixtures';
import { controlledLearning } from './learning-fixtures';
import { seedCommit } from './storage-fixtures';

const createDurableStore = (journal: Journal) => durableStore(journal, controlledLearning());

test('the Mission Commander may assign itself a connected MCP tool, the Planning Agent starts blank, and specialists stay inside their domain', () => {
  assert.equal(agentMayUse('rtrvr-mcp', 'a1'), true);
  assert.equal(agentMayUse('search1api-mcp', 'a2'), false);
  assert.equal(agentMayUse('rtrvr-mcp', 'a1', [{ scope: 'rtrvr-mcp', agentId: 'a1', enabled: false }]), false);
  assert.equal(agentMayUse('rtrvr-api', 'a1'), false);
  assert.equal(agentMayUse('rtrvr-mcp', 'a7'), false);
  assert.equal(agentMayUse('exa-mcp', 'a3'), true);
  assert.equal(agentMayUse('exa-mcp', 'a6'), true);
  assert.equal(agentMayUse('exa-mcp', 'a12'), false);
  assert.equal(agentMayUse('cred1-mcp', 'a2'), true);
  assert.equal(agentMayUse('libgen-mcp', 'a7'), false);
  assert.equal(agentMayUse('libgen-mcp', 'a1'), false);
  assert.equal(agentMayUse('connection:custom', 'a7', [], true), false);
  assert.equal(agentMayUse('connection:custom', 'a1', [], true), true);
  assert.equal(agentMayUse('connection:custom', 'a7', [{ scope: 'connection:custom', agentId: 'a7', enabled: true }], true), true);
});

test('validation inherits collector tools and an administrator can change later access', async () => {
  assert.equal(agentMayUse('rtrvr-mcp', 'a6'), true);
  assert.equal(agentMayUse('rtrvr-api', 'a6'), true);
  assert.equal(agentMayUse('notte-mcp', 'a6'), true);
  assert.equal(agentMayUse('rtrvr-mcp', 'a7'), false);
  assert.equal(agentMayUse('tracetify-mcp', 'a6'), false);
  assert.equal(agentMayUse('rtrvr-mcp', 'a6', [{ scope: 'rtrvr-mcp', agentId: 'a6', enabled: false }]), false);
  assert.equal(agentMayUse('tracetify-mcp', 'a3', [{ scope: 'tracetify-mcp', agentId: 'a3', enabled: true }]), true);
  assert.equal(agentMayUse('tracetify-mcp', 'a6', [{ scope: 'tracetify-mcp', agentId: 'a3', enabled: true }]), true);
  assert.equal(agentMayUse('rtrvr-mcp', 'a6', [{ scope: 'rtrvr-mcp', agentId: 'a3', enabled: false }]), false);

  const rows: Commit[] = [seedCommit()];
  const journal: Journal = {
    async head() { return structuredClone(rows.at(-1)!); },
    async append(commit) { if (rows.some(row => row.version === commit.version)) throw new Error('Unique key conflict'); rows.push(structuredClone(commit)); },
    async completions() { return []; },
  };
  const state = rows[0].state;
  state.agents.push(
    { id: 'a3', name: 'Collector', role: 'Collection', enabled: true, missionIds: [], configuration: {} },
    { id: 'a6', name: 'Validation', role: 'Validation', enabled: true, missionIds: [], configuration: {} },
    { id: 'a7', name: 'Research', role: 'Research', enabled: true, missionIds: [], configuration: {} },
  );
  state.connections[0].providerId = 'rtrvr-mcp';
  const store = createDurableStore(journal);
  const toolId = state.tools[0].id;
  assert.equal(validGrant(state, 'a6', toolId), true);
  assert.equal(validGrant(state, 'a7', toolId), false);
  assert.equal(validGrant(state, 'a3', toolId), true);
  await store.setToolAccess({ scope: 'rtrvr-mcp', agentId: 'a7', enabled: true }, administrator);
  const added = (await journal.head()).state;
  assert.equal(validGrant(added, 'a7', toolId), true);
  assert.equal(validGrant(added, 'a6', toolId), true);
  const registry = await store.registry(administrator);
  assert.equal(registry.providerAccess?.find(item => item.scope === 'rtrvr-mcp')?.agentIds.includes('a7'), true);
  assert.equal(registry.providerAccess?.find(item => item.scope === 'rtrvr-mcp')?.toolTitles.includes('Lookup'), true);
  await store.setToolAccess({ scope: 'rtrvr-mcp', agentId: 'a6', enabled: false }, administrator);
  assert.equal(validGrant((await journal.head()).state, 'a6', toolId), false);
  assert.equal(validGrant((await journal.head()).state, 'a3', toolId), true);
  await assert.rejects(() => store.setToolAccess({ scope: 'not-a-provider', agentId: 'a6', enabled: true }, administrator));
});
