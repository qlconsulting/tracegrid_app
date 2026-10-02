import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { agentCapabilities } from '../lib/tracegrid/agent-contracts';
import { planningCatalog } from '../lib/tracegrid/conductor/service';
import { DOCTRINAL_REFERENCES_DIRECTIVE, DOCTRINAL_REFERENCES_PATH, DOCTRINAL_REFERENCES_TABLE, lookupDoctrinalReference, mapDoctrinalReferences } from '../lib/tracegrid/doctrinal-references';
import { memoryToolMap } from '../lib/tracegrid/gridlock/binding';
import { runSimulation, SIMULATION_CASES, snapshotToolMap } from '../lib/tracegrid/gridlock/simulation';
import { executionGuidance } from '../lib/tracegrid/governance/execution';
import { NATIVE_DOCTRINE_LOOKUP, nativeDoctrineRows } from '../lib/tracegrid/native-doctrine';
import { nativeWegRows } from '../lib/tracegrid/native-weg';
import type { RuntimeState } from '../lib/tracegrid/runtime/persistence-types';

const HOLDINGS = ['dod-dictionary', 'jp-2-0', 'jp-3-13', 'jp-3-13-3', 'jp-3-13-4', 'dodi-3115-12', 'dod-osint-strategy'];

test('Doctrinal References is one table of every source publication, including operations security and military deception', () => {
  const table = JSON.parse(readFileSync(DOCTRINAL_REFERENCES_PATH, 'utf8')) as { table: string; documents: { key: string; pdf: string; sha256: string; agentIds: string[]; abstractCategory: string }[] };
  assert.equal(table.table, DOCTRINAL_REFERENCES_TABLE);
  assert.equal(table.table, 'Doctrinal References');
  assert.deepEqual(table.documents.map(document => document.key), HOLDINGS);
  assert.equal(new Set(table.documents.map(document => document.pdf)).size, HOLDINGS.length, 'one PDF row per publication, not one table per publication');
  for (const document of table.documents) {
    assert.equal(document.abstractCategory, 'REFERENCE_HOLDINGS');
    assert.deepEqual(document.agentIds, ['a1', 'a2', 'a10', 'a11']);
    const bytes = readFileSync(document.pdf);
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.equal(createHash('sha256').update(bytes).digest('hex'), document.sha256);
  }
  const raw = readFileSync(DOCTRINAL_REFERENCES_PATH, 'utf8').toLowerCase();
  assert.equal(/deception story|feints|planning methodology|operations security cycle/.test(raw), false);
  const deception = lookupDoctrinalReference('military deception');
  assert.equal(deception.some(hit => hit.key === 'jp-3-13-4' && hit.page === 2 && hit.pdf.endsWith('jp-3-13-4-military-deception.pdf')), true);
  assert.equal(deception.some(hit => hit.key === 'military-deception' && hit.page === 119 && /Also called MILDEC/.test(hit.text)), true);
  const opsec = lookupDoctrinalReference('operations security');
  assert.equal(opsec.some(hit => hit.key === 'jp-3-13-3' && hit.page === 3), true);
  assert.equal(opsec.some(hit => hit.key === 'operations-security' && hit.page === 134 && /Also called OPSEC/.test(hit.text)), true);
  assert.equal(lookupDoctrinalReference('invented doctrine term').length, 0);
  const mapped = mapDoctrinalReferences(['REFERENCE_HOLDINGS'], 'a1');
  assert.deepEqual(mapped.map(document => document.key), HOLDINGS);
  assert.equal(mapDoctrinalReferences(['OPEN_WEB_INTEL'], 'a11').length, 0);
});

test('the conductor, planner, technical analyst, and QA agent consult the one Doctrinal References table', () => {
  for (const id of ['a1', 'a2', 'a10', 'a11']) {
    assert.equal(agentCapabilities[id].includes(DOCTRINAL_REFERENCES_DIRECTIVE), true, id);
    assert.equal(executionGuidance(id).role.includes(DOCTRINAL_REFERENCES_DIRECTIVE), true, id);
  }
  assert.equal(agentCapabilities.a3.includes('## DOCTRINAL REFERENCES'), false);
  assert.match(agentCapabilities.a10, /## BASELINE TECHNICAL ANALYSIS COGNITIVE MATRIX \(TraceGrid WEG\)/);
  const row = nativeDoctrineRows()[0];
  assert.deepEqual([row.key, row.name, row.abstractCategory, row.effect, row.agentIds, row.renderable], ['native:doctrinal_references_lookup', 'Doctrinal References Lookup', 'REFERENCE_HOLDINGS', 'read', ['a1', 'a2', 'a10', 'a11'], true]);
  assert.equal(row.capability, NATIVE_DOCTRINE_LOOKUP.capability);
  assert.deepEqual(nativeWegRows()[0].agentIds, ['a10']);
});

test('GRIDLOCK binds the Doctrinal References lookup beside the WEG lookup without moving mission 21', async () => {
  const map = snapshotToolMap();
  assert.equal(map.filter(row => row.key === 'native:doctrinal_references_lookup' && row.category === 'REFERENCE_HOLDINGS' && row.agentIds.includes('a1') && row.agentIds.includes('a11')).length, 1);
  assert.equal(map.some(row => row.key === 'native:technical_analysis_weg_lookup' && row.agentIds.length === 1 && row.agentIds[0] === 'a10'), true);
  const [outcome] = await runSimulation(memoryToolMap(map), map, SIMULATION_CASES.filter(item => item.id === 21));
  assert.deepEqual(outcome.failures, []);
  const state = {
    agents: [
      { id: 'a2', name: 'Planning', role: 'Planning', enabled: true, missionIds: [], configuration: {} },
      { id: 'a10', name: 'Technical Analysis', role: 'Technical analysis', enabled: true, missionIds: [], configuration: {} },
    ],
    connections: [],
    tools: [],
    grants: [],
  } as unknown as RuntimeState;
  const catalog = planningCatalog(state, 8, {
    rows: [
      { toolId: nativeWegRows()[0].toolId, agentIds: ['a10'], capability: nativeWegRows()[0].capability, category: 'REFERENCE_HOLDINGS', rank: 0 },
      { toolId: NATIVE_DOCTRINE_LOOKUP.toolId, agentIds: ['a1', 'a2', 'a10', 'a11'], capability: NATIVE_DOCTRINE_LOOKUP.capability, category: 'REFERENCE_HOLDINGS', rank: 1 },
    ],
    gridlock: { status: 'PASS', source: 'test', categories: [], excluded: [], notes: [] },
  });
  assert.equal(catalog.tools.filter(tool => tool.id === NATIVE_DOCTRINE_LOOKUP.toolId && tool.category === 'REFERENCE_HOLDINGS').length, 1);
  assert.equal(catalog.agents.find(agent => agent.id === 'a2')?.toolIds.includes(NATIVE_DOCTRINE_LOOKUP.toolId), true);
  assert.equal(catalog.agents.find(agent => agent.id === 'a10')?.toolIds.includes(NATIVE_DOCTRINE_LOOKUP.toolId), true);
  assert.equal(catalog.agents.some(agent => agent.id === 'a1' || agent.id === 'a11'), false);
});
