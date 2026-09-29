import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { validGrant } from '../lib/tracegrid/conductor/store';
import { executionGuidance } from '../lib/tracegrid/governance/execution';
import { assignmentAllowed, COMMAND_TOOL_RULE, commandAgentSkillIds, commandMapAgentIds, conductorMaySelfAssign } from '../lib/tracegrid/governance/command-tool-authority';
import type { RuntimeState } from '../lib/tracegrid/runtime/persistence-types';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const GOVERNED_HASHES: Record<string, string> = {
  'lib/tracegrid/governance/command-tool-authority.ts': 'c0613c0bdf7e165b21c8a86e16041547d693a1c845666c8261bc84b9284b79df',
};

function hashFile(relPath: string): string {
  return createHash('sha256').update(readFileSync(join(REPO_ROOT, relPath))).digest('hex');
}

function source(relPath: string): string {
  return readFileSync(join(REPO_ROOT, relPath), 'utf8');
}

test('command tool authority is hash-locked', () => {
  const drifted: string[] = [];
  for (const [relPath, expected] of Object.entries(GOVERNED_HASHES)) {
    const actual = hashFile(relPath);
    if (actual !== expected) drifted.push(`  ${relPath}\n    expected sha256:${expected}\n    actual   sha256:${actual}`);
  }
  if (drifted.length) {
    assert.fail(
      'Command tool authority lock violated. The following files drifted from their frozen SHA-256:\n' +
        drifted.join('\n') +
        '\n\nUpdating the governed file requires strict written approval from the repository owner and a matching hash update in this test. See docs/governance/command-tool-authority-lock.md.',
    );
  }
});

test('command tool authority stays wired and the lock document requires strict owner approval', () => {
  const doc = source('docs/governance/command-tool-authority-lock.md');
  for (const relPath of Object.keys(GOVERNED_HASHES)) assert.ok(doc.includes(relPath), `governance doc must list ${relPath}`);
  assert.match(doc, /strict written approval/);
  assert.match(doc, /circumvent/);
  assert.match(doc, /Mission Commander/);
  assert.match(doc, /Teable/);
  assert.match(doc, /## Approval ledger\n\n- \d{4}-\d{2}-\d{2}\. Quintin: "/);
  assert.match(source('lib/tracegrid/tool-access.ts'), /conductorMaySelfAssign/);
  assert.match(source('lib/tracegrid/tool-map.ts'), /commandMapAgentIds/);
  assert.match(source('lib/tracegrid/skills.ts'), /commandAgentSkillIds/);
  assert.match(source('lib/tracegrid/conductor/store.ts'), /assignmentAllowed/);
  assert.match(source('lib/tracegrid/governance/execution.ts'), /COMMAND_TOOL_RULE/);
  assert.match(source('lib/tracegrid/conductor/service.ts'), /COMMAND_TOOL_RULE/);
  assert.match(executionGuidance('a1').toolSelection, /strict written approval/);
  assert.equal(executionGuidance('a1').tools.some(tool => tool.id === 'rtrvr-mcp'), true);
  assert.equal(executionGuidance('a2').tools.some(tool => tool.id === 'search1api-mcp'), true);
  assert.equal(executionGuidance('a1').tools.some(tool => tool.id === 'rtrvr-api'), true);
  assert.equal(executionGuidance('a1').tools.some(tool => tool.id === 'fuse-api'), true);
  assert.equal(executionGuidance('a7').tools.some(tool => tool.id === 'rtrvr-mcp'), false);
  assert.match(COMMAND_TOOL_RULE, /deems that necessary/);
  assert.match(COMMAND_TOOL_RULE, /administrator-only/);
  assert.match(source('lib/tracegrid/runtime/engine.ts'), /providerAccountTool/);
  assert.match(source('lib/tracegrid/runtime/adapters.ts'), /providerAccountTool\(actual\)/);
});

test('every agent starts blank; the commander assigns itself, then the Planning Agent, and specialists wait for plan acceptance inside their domain', () => {
  assert.equal(conductorMaySelfAssign('a1', true), true);
  assert.equal(conductorMaySelfAssign('a1', false), false);
  assert.equal(conductorMaySelfAssign('a2', true), true);
  assert.deepEqual(commandMapAgentIds(['a3'], ['a1', 'a2', 'a3', 'a7']), ['a3', 'a1']);
  assert.deepEqual(commandMapAgentIds(['a3', 'a1'], ['a2', 'a3']), ['a3']);
  assert.equal(assignmentAllowed(true, false, 'a1', false), true);
  assert.equal(assignmentAllowed(true, false, 'a2', false), true);
  assert.equal(assignmentAllowed(false, false, 'a2', false), false);
  assert.equal(assignmentAllowed(true, false, 'a7', false), false);
  assert.equal(assignmentAllowed(true, true, 'a7', false), true);
  assert.equal(assignmentAllowed(false, true, 'a7', false), false);
  assert.equal(assignmentAllowed(true, true, 'a7', true), false);
  assert.equal(assignmentAllowed(true, true, 'a1', true), false);
  assert.deepEqual(commandAgentSkillIds('a3', ['refract', 'notte'], ['refract']), ['refract']);
  assert.deepEqual(commandAgentSkillIds('a1', ['refract', 'notte'], ['refract']), ['refract', 'notte']);

  const state = {
    agents: [
      { id: 'a1', name: 'Mission Conductor', role: 'Command', enabled: true, missionIds: [], configuration: {} },
      { id: 'a2', name: 'Planning Agent', role: 'Planning', enabled: true, missionIds: [], configuration: {} },
      { id: 'a7', name: 'Entity Research', role: 'Research', enabled: true, missionIds: [], configuration: {} },
    ],
    connections: [{ id: 'provider_rtrvr-mcp', providerId: 'rtrvr-mcp', name: 'rtrvr MCP', kind: 'mcp', transport: 'streamable-http', endpoint: 'https://mcp.rtrvr.ai/', enabled: true, revision: 1, credential: { kind: 'worker', alias: 'RTRVR_API_KEY', audience: 'https://mcp.rtrvr.ai/', provider: 'rtrvr-mcp' }, health: 'Connected', lastCheckedAt: '2026-09-24T00:00:00.000Z', error: null }],
    tools: [
      { id: 'cloud', connectionId: 'provider_rtrvr-mcp', connectionRevision: 1, remoteName: 'cloud_scrape', title: 'Cloud scrape', inputSchema: { type: 'object', properties: {} }, schemaDigest: 'a', effect: 'unknown', approvedForHarmlessTest: false, available: true, source: 'mcp-discovery' },
      { id: 'chrome', connectionId: 'provider_rtrvr-mcp', connectionRevision: 1, remoteName: 'act_on_tab', title: 'Act on the signed-in tab', inputSchema: { type: 'object', properties: {} }, schemaDigest: 'b', effect: 'unknown', approvedForHarmlessTest: false, available: true, source: 'mcp-discovery' },
    ],
    grants: [{ agentId: 'a1', connectionId: 'provider_rtrvr-mcp', toolId: 'cloud', enabled: false }],
    toolAccess: [{ scope: 'rtrvr-mcp', agentId: 'a1', enabled: false }],
  } as unknown as RuntimeState;
  assert.equal(validGrant(state, 'a1', 'cloud'), false);
  assert.equal(validGrant(state, 'a1', 'chrome'), false);
  assert.equal(validGrant(state, 'a7', 'cloud'), false);
  const open = { ...state, grants: [], toolAccess: [] } as unknown as RuntimeState;
  assert.equal(validGrant(open, 'a1', 'cloud'), true);
  assert.equal(validGrant(open, 'a1', 'chrome'), false);
  assert.equal(validGrant(open, 'a2', 'cloud'), true);
  assert.equal(validGrant(open, 'a7', 'cloud'), false);
});
