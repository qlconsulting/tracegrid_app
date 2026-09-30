import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gridlockRoutedGrant, GRIDLOCK_EXECUTION_RULE } from '../lib/tracegrid/conductor/gridlock-grants';
import { executionGuidance } from '../lib/tracegrid/governance/execution';
import { MISSION_TOOL_CONTAINMENT_NAME } from '../lib/tracegrid/governance/mission-tool-containment';
import { abstractCategoryFor } from '../lib/tracegrid/gridlock/taxonomy';
import { candidateAgentIds, MCP_REGISTRY } from '../lib/tracegrid/mcp-registry';
import type { Identity, ToolAdapter } from '../lib/tracegrid/runtime/contracts';
import { authorizeTask } from '../lib/tracegrid/runtime/engine';
import { providerApiTools, providerDefinition } from '../lib/tracegrid/provider-catalog';
import { digest, toolGrantSchema } from '../lib/tracegrid/runtime/validation';
import { acceptReview, beginReview, owner, ownerCaller, planEnvironment, reviewMission, toReview } from './plan-review-fixtures';
import { administrator, taskContext } from './runtime-fixtures';

const worker = (context: ReturnType<typeof taskContext>): Identity => ({ subject: administrator.subject, email: '', role: 'worker', taskId: context.task.id, missionId: context.mission.id });
const unknown = () => { const context = taskContext(); context.tool = { ...context.tool, effect: 'unknown', approvedForHarmlessTest: false }; return context; };

test('a collection task on a tool GRIDLOCK routed for the run needs no approval; any other non-read task still does', () => {
  const routed = { ...unknown(), gridlockRouted: true };
  assert.doesNotThrow(() => authorizeTask(routed, worker(routed)));
  const unrouted = unknown();
  assert.throws(() => authorizeTask(unrouted, worker(unrouted)), (error: { code?: string }) => error.code === 'approval_required');
  const probe = { ...unknown(), gridlockRouted: true };
  probe.task = { ...probe.task, purpose: 'harmless-test' };
  assert.throws(() => authorizeTask(probe, worker(probe)), (error: { code?: string }) => error.code === 'approval_required', 'a connection test still needs a reviewed read-only tool');
});

test('mission tool containment still refuses a GRIDLOCK-routed automation before approval is considered', () => {
  const context = { ...unknown(), gridlockRouted: true };
  context.tool = { ...context.tool, remoteName: 'create_monitor', title: 'Create monitor', effect: 'write' };
  assert.throws(() => authorizeTask(context, worker(context)), (error: { code?: string; message?: string }) => error.code === 'permission_denied' && Boolean(error.message?.startsWith(MISSION_TOOL_CONTAINMENT_NAME)));
  const engine = readFileSync('lib/tracegrid/runtime/engine.ts', 'utf8');
  const authorize = engine.slice(engine.indexOf('export function authorizeTask'), engine.indexOf('export function createAgentRuntime'));
  assert.ok(authorize.indexOf('missionToolContainmentViolation(') < authorize.indexOf('const gridlockRouted'), 'containment runs before the GRIDLOCK exemption');
  assert.match(authorize, /const gridlockRouted = task\.purpose === "collection" && context\.gridlockRouted === true;\n  if \(\(tool\.effect !== "read" \|\| mediaApprovalRequired\(connection,tool,task\.arguments\)\) && !reviewedRead && !gridlockRouted\) \{/);
});

test('only a mission grant from GRIDLOCK routing carries the mark; a standing grant cannot', () => {
  const grant = { agentId: 'a7', connectionId: 'c1', toolId: 't1', enabled: true, schemaDigest: 'd', connectionRevision: 1 };
  assert.equal(gridlockRoutedGrant([{ ...grant, gridlock: true }], 'a7', 't1', 'c1'), true);
  assert.equal(gridlockRoutedGrant([grant], 'a7', 't1', 'c1'), false);
  assert.equal(gridlockRoutedGrant([{ ...grant, gridlock: true, enabled: false }], 'a7', 't1', 'c1'), false);
  assert.equal(gridlockRoutedGrant([{ ...grant, gridlock: true }], 'a7', 't1', 'other'), false);
  assert.equal(toolGrantSchema.safeParse({ agentId: 'a7', connectionId: 'c1', toolId: 't1', enabled: true, gridlock: true }).success, false, 'the administrator grant route cannot set the mark');
  const durable = readFileSync('lib/tracegrid/runtime/durable-store.ts', 'utf8');
  assert.match(durable, /const gridlockRouted = Boolean\(conductor && task\.purpose === 'collection' && gridlockRoutedGrant\(conductor\.toolGrants, agent\.id, tool\.id, connection\.id\)\);/);
});

test('assignment marks the tools GRIDLOCK routed, keeps marks when no routing is given, and clears them when routing drops a tool', async () => {
  const env = planEnvironment();
  const id = await beginReview(env);
  await toReview(env, id);
  await acceptReview(env, id);
  const record = env.state.conductorRuns![0];
  record.workflow!.activeCommand = { id: randomUUID(), until: new Date(Date.now() + 60000).toISOString() };
  record.deadline = record.workflow!.activeCommand.until;
  const tool = env.state.tools[0];
  const agents = [...record.run.agents, { id: 'agent-1', name: 'Collector', task: 'Collect the report', expertise: [], toolIds: [tool.id], status: 'assigned' }];
  const marks = () => env.state.conductorRuns![0].toolGrants!.map(grant => [grant.toolId, grant.gridlock ?? false]);
  await env.store.conductorAssign(ownerCaller, id, record.token, agents, [tool.id]);
  assert.deepEqual(marks(), [[tool.id, true]]);
  await env.store.conductorAssign(ownerCaller, id, record.token, agents);
  assert.deepEqual(marks(), [[tool.id, true]], 'a step without routing keeps the mark');
  await env.store.conductorAssign(ownerCaller, id, record.token, agents, []);
  assert.deepEqual(marks(), [[tool.id, false]]);
});

test('the conductor, planner and agents follow one rule: GRIDLOCK routing replaces the owner approval', () => {
  const interactive = readFileSync('lib/tracegrid/conductor/interactive.ts', 'utf8');
  assert.match(interactive, /if\(tool\.effect!=='read'&&!gridlockRoutedGrant\(record\.toolGrants,task\.agentId,tool\.id,tool\.connectionId\)\) \{\n          flow\.awaitingApproval=true;/);
  assert.match(interactive, /run=await store\.conductorAssign\(caller,id,record\.token,run\.agents,gridlockRoutedIds\(catalog\)\);\n        finish\('planning',/);
  assert.match(interactive, /run=await store\.conductorAssign\(caller,id,record\.token,run\.agents,current\?gridlockRoutedIds\(current\):undefined\);/);
  for (const agentId of ['a3', 'a7']) assert.match(executionGuidance(agentId).toolSelection, /A listed tool GRIDLOCK routed for this run may be called without a separate approval, whatever its effect/);
  assert.match(GRIDLOCK_EXECUTION_RULE, /^A tool GRIDLOCK routed for this run executes without a separate owner approval, whatever its effect\./);
});

test('end to end: GRIDLOCK-routed MCP and API tools run without a pause, and an API tool GRIDLOCK did not route is never offered', async () => {
  const corporate = MCP_REGISTRY.servers.filter(server => (candidateAgentIds(server.id) ?? []).includes('a7') && abstractCategoryFor({ key: `registry:${server.id}`, providerId: server.id, provider: server.name, name: server.name, capability: server.summary ?? '' }).category === 'CORPORATE_REGISTRY');
  assert.ok(corporate.length >= 6);
  const routedTool = `provider_${corporate[0].id}:search_records`, apiTool = 'provider_miromiro-api:brand', unroutedTool = 'controlled-api:generate_report';
  const env = planEnvironment((phase, payload) => {
    if (phase === 'plan') return { tasks: [
      { agentId: 'a7', toolId: routedTool, task: 'Research the company records for the mission.', sources: ['web'] },
      { agentId: 'a8', toolId: apiTool, task: 'Extract the brand image for the mission.', sources: ['web'] },
    ], gaps: [], blockers: [] };
    if (phase === 'arguments') {
      const required = (payload as { tool?: { inputSchema?: { required?: string[] } } }).tool?.inputSchema?.required ?? [];
      return { arguments: required.includes('url') ? { url: 'https://evidence.example.org/report' } : { query: 'public research program' } };
    }
  });
  const seed = env.state;
  seed.agents.push({ id: 'a7', name: 'Entity and record research', role: 'Research', enabled: true, missionIds: [], configuration: {} }, { id: 'a8', name: 'Artifact extraction', role: 'Extraction', enabled: true, missionIds: [], configuration: {} });
  (env.learning.agentIds as string[]).push('a7', 'a8');
  for (const server of corporate) {
    const connectionId = `provider_${server.id}`;
    seed.connections.push({ ...structuredClone(seed.connections[0]), id: connectionId, providerId: server.id, name: server.name, endpoint: `https://${server.id}.example.test/mcp` });
    seed.tools.push({ ...structuredClone(seed.tools[0]), id: `${connectionId}:search_records`, connectionId, remoteName: 'search_records', title: `${server.name} records search`, effect: server === corporate[0] ? 'unknown' : 'read' });
  }
  const miromiro = providerDefinition('miromiro-api')!, declared = providerApiTools('miromiro-api').find(item => item.remoteName === 'brand')!;
  const api = (id: string, providerId: string, name: string, endpoint: string) => ({ ...structuredClone(seed.connections[0]), id, providerId, name, kind: 'api' as const, transport: 'https-json' as const, endpoint });
  seed.connections.push(api('controlled-api', 'controlled-api', 'Controlled report API', 'https://controlled-api.example.test'), api('provider_miromiro-api', 'miromiro-api', 'MiroMiro API', miromiro.endpoint));
  seed.tools.push({ ...declared, id: apiTool, connectionId: 'provider_miromiro-api', connectionRevision: 1, schemaDigest: digest(declared.inputSchema), source: 'registered-api' as const, available: true });
  seed.tools.push({ ...structuredClone(seed.tools[0]), id: unroutedTool, connectionId: 'controlled-api', remoteName: 'generate_report', title: 'Generate company report', effect: 'unknown', source: 'registered-api' });
  const calls: string[] = [];
  const adapter: ToolAdapter = { async check() { throw Error('No discovery'); }, async execute(_connection, tool, _args, permit) { await permit.beforeDispatch(); calls.push(tool.id); return { data: { url: 'https://evidence.example.org/report', text: 'The public research program launched in September.' } }; } };
  env.adapters.mcp = adapter; env.adapters.api = adapter;
  const id = await beginReview(env, { ...reviewMission, focus: ['Corporate'], description: 'Assess the company executive people, Beneficial Owners, Corporate Registry records and Stock Prices, and extract the image and screenshot of the public brand, to inform the team decision.' });
  await toReview(env, id);
  const offered = (env.generations.find(item => item.phase === 'plan' && item.agentId === 'a1')!.payload as { tools: { id: string; category?: string }[] }).tools;
  assert.equal(offered.find(tool => tool.id === apiTool)?.category, 'MEDIA_EXTRACTION', 'GRIDLOCK routes the reviewed API tool like an MCP tool');
  assert.equal(offered.some(tool => tool.id === unroutedTool), false, 'an API tool that is not a reviewed catalog operation is not offered');
  await acceptReview(env, id);
  let view = await env.service.view(ownerCaller, id);
  for (let step = 0; step < 80 && view.execution === 'ready' && !calls.includes(apiTool); step++) view = await env.service.advance(ownerCaller, id, randomUUID());
  assert.notEqual(view.execution, 'approval');
  assert.ok(calls.includes(routedTool) && calls.includes(apiTool), 'both unknown-effect tools ran without an approval');
  assert.equal(env.state.tasks.filter(item => [routedTool, apiTool].includes(item.toolId)).every(item => item.writeApproval === null), true);
  const grants = env.state.conductorRuns![0].toolGrants!;
  assert.deepEqual(grants.filter(grant => grant.agentId === 'a7' && grant.gridlock).map(grant => grant.toolId).sort(), corporate.map(server => `provider_${server.id}:search_records`).sort());
  assert.equal(grants.find(grant => grant.toolId === apiTool)?.gridlock, true);
});

test('without any GRIDLOCK routing, an unknown-effect task still waits for exact-task approval', async () => {
  const env = planEnvironment();
  env.state.tools[0].effect = 'unknown';
  const id = await beginReview(env);
  await toReview(env, id);
  await acceptReview(env, id);
  let view = await env.service.view(ownerCaller, id);
  for (let step = 0; step < 20 && view.execution === 'ready'; step++) view = await env.service.advance(ownerCaller, id, randomUUID());
  assert.equal(view.execution, 'approval');
  assert.equal(env.state.conductorRuns![0].toolGrants!.some(grant => grant.gridlock), false);
});
