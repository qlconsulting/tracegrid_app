import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { agentCapabilities } from '../lib/tracegrid/agent-contracts';
import { planningCatalog } from '../lib/tracegrid/conductor/service';
import { memoryToolMap } from '../lib/tracegrid/gridlock/binding';
import { resolveIntake } from '../lib/tracegrid/gridlock/gateway';
import { runSimulation, SIMULATION_CASES, snapshotToolMap } from '../lib/tracegrid/gridlock/simulation';
import { executionGuidance } from '../lib/tracegrid/governance/execution';
import { NATIVE_WEG_LOOKUP, nativeWegRows } from '../lib/tracegrid/native-weg';
import type { RuntimeState } from '../lib/tracegrid/runtime/persistence-types';
import { WEG_BASELINE_DIRECTIVE, WEG_REGISTRY_PATH, lookupWeg, wegBaseline } from '../lib/tracegrid/weg-baseline';
import { applyWegPmesiiPatch, wegMilitaryCrosswalk, wegPmesiiPatch } from '../lib/tracegrid/weg-pmesii';

const MISSION_21 = 'Technical Analyst: Review the battlefield telemetry and update the target country\'s military matrix for any identified armor variants.';

test('the WEG index cites identification data and does not carry warhead-employment text', () => {
  const baseline = wegBaseline();
  assert.ok(baseline.systems.length >= 20);
  assert.equal(baseline.systems.every(system => system.citation.registry === WEG_REGISTRY_PATH && system.citation.key === system.key && system.citation.page === system.page), true);
  const raw = readFileSync(WEG_REGISTRY_PATH, 'utf8').toLowerCase();
  assert.equal(/chem|biol|nuclear/.test(raw), false);
  const tank = lookupWeg('T-54/55');
  assert.equal(tank[0]?.key, 't-54-55');
  assert.equal(tank[0]?.page, 24);
  assert.equal(tank[0]?.signatures.mainArmament, '100-mm gun');
  assert.equal(lookupWeg('invented railgun').length, 0);
});

test('the Technical Analysis agent is told to consult the WEG registry before it writes', () => {
  assert.match(agentCapabilities.a10, /## BASELINE TECHNICAL ANALYSIS COGNITIVE MATRIX \(TraceGrid WEG\)/);
  assert.match(agentCapabilities.a10, /data\/reference\/weg_baseline\.json/);
  assert.equal(executionGuidance('a10').role.includes(WEG_BASELINE_DIRECTIVE), true);
  const row = nativeWegRows()[0];
  assert.deepEqual([row.key, row.abstractCategory, row.effect, row.agentIds, row.renderable], ['native:technical_analysis_weg_lookup', 'REFERENCE_HOLDINGS', 'read', ['a10'], true]);
  assert.equal(row.capability, NATIVE_WEG_LOOKUP.capability);
});

test('a named armor variant patches one country Military cell with a registry citation and does not invent a firing radius', async () => {
  assert.equal(wegPmesiiPatch(MISSION_21), null, 'mission 21 names no country and no indexed designation');
  assert.equal(wegPmesiiPatch('Compare Iraq and Syria T-54/55 deployments.'), null);
  const patch = wegPmesiiPatch('Technical analysis for Iraq: identified T-54/55 armor variant deployment.');
  assert.equal(patch?.country, 'Iraq');
  assert.equal(patch?.military.key, 'Iraq:Military:Capabilities');
  assert.match(patch?.military.assessment ?? '', /data\/reference\/weg_baseline\.json t-54-55 p\.24/);
  assert.equal(patch?.military.citation.key, 't-54-55');
  assert.match(patch?.infrastructure.note ?? '', /No firing radius is stated/);
  assert.match(patch?.infrastructure.note ?? '', /No threat distance is calculated/);
  const crosswalk = wegMilitaryCrosswalk('Technical analysis for Iraq: identified T-54/55 armor variant deployment.');
  assert.equal(crosswalk?.systems[0]?.inReceiptTable, true);
  const previous = process.env.NODE_TEST_CONTEXT;
  process.env.NODE_TEST_CONTEXT = '1';
  try {
    assert.deepEqual(await applyWegPmesiiPatch('Technical analysis for Iraq: identified T-54/55 armor variant deployment.'), { updated: 0, country: '' });
  } finally {
    if (previous === undefined) delete process.env.NODE_TEST_CONTEXT;
    else process.env.NODE_TEST_CONTEXT = previous;
  }
});

test('GRIDLOCK assigns mission 21 to the Technical Analysis WEG lookup', async () => {
  const routed = resolveIntake({ raw_text_prompt: MISSION_21, ui_feature_scopes: [], ui_collection_focus: [] });
  assert.equal(routed.intents.some(intent => intent.capability === 'TECHNICAL_BASELINE'), true);
  assert.equal(routed.categories.some(entry => entry.category === 'REFERENCE_HOLDINGS' && entry.priority === 'primary'), true);
  const map = snapshotToolMap();
  const [outcome] = await runSimulation(memoryToolMap(map), map, SIMULATION_CASES.filter(item => item.id === 21));
  assert.deepEqual(outcome.failures, []);
  const bound = outcome.binding.categories.find(entry => entry.category === 'REFERENCE_HOLDINGS');
  assert.equal(bound?.active.some(row => row.agentIds.length === 1 && row.agentIds[0] === 'a10'), true);
  const state = {
    agents: [{ id: 'a10', name: 'Technical Analysis', role: 'Technical analysis', enabled: true, missionIds: [], configuration: {} }],
    connections: [],
    tools: [],
    grants: [],
  } as unknown as RuntimeState;
  const catalog = planningCatalog(state, 8, { rows: [{ toolId: NATIVE_WEG_LOOKUP.toolId, agentIds: ['a10'], capability: NATIVE_WEG_LOOKUP.capability, category: 'REFERENCE_HOLDINGS', rank: 0 }], gridlock: { status: 'PASS', source: 'test', categories: [], excluded: [], notes: [] } });
  assert.equal(catalog.tools.some(tool => tool.id === NATIVE_WEG_LOOKUP.toolId && tool.agentIds.includes('a10') && tool.category === 'REFERENCE_HOLDINGS'), true);
  assert.equal(catalog.agents.find(agent => agent.id === 'a10')?.toolIds.includes(NATIVE_WEG_LOOKUP.toolId), true);
});
