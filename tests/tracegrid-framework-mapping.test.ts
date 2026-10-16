import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadReviewedMappings, tagsForReferences, MAPPING_TABLE_ID, type MappingPage } from '../lib/tracegrid/intelligence/framework-mapping';

// A page-reader fixture over name-keyed rows, paging in 100s like the real transport.
function pageReaderOf(rows: Record<string, unknown>[]): MappingPage {
  return async ({ tableId, skip }) => {
    assert.equal(tableId, MAPPING_TABLE_ID, 'reads the mapping table');
    return { records: rows.slice(skip, skip + 100).map(fields => ({ fields })) };
  };
}

const reviewed = {
  'Mapping Key': 'TGM-D1.6.1-T0143.002', 'Curation Status': 'Reviewed',
  'DISARM Technique': [{ id: 'recA', title: 'T0143.002 Fabricated Persona' }],
  'ATT&CK Technique': [], 'Relation Type': 'One-sided (DISARM only)', 'Mapping Confidence': 'High',
  'Report Sections': ['Entity Authenticity & Content Reliability'], 'Mapping Purpose': 'Both',
  // Server-only overlay fields that MUST NOT appear in any projection:
  'Collectors': ['a5 Entity discovery', 'a7'], 'GRIDLOCK Categories': ['PEOPLE_SOURCING'],
  'Primary GRIDLOCK Category': 'PEOPLE_SOURCING', 'Notes': 'internal routing note',
  'Observables / Evidence': 'claimed credentials vs record', 'Abstention Conditions': 'abstain if uncorroborated',
};
const approvedCrosswalk = {
  'Mapping Key': 'TGM-D1.6.1-T0089+A20.0', 'Curation Status': 'Approved',
  'DISARM Technique': 'T0089 Obtain Private Documents',
  'ATT&CK Technique': [{ id: 'recB', title: 'T1566 Phishing' }],
  'Relation Type': 'Related', 'Mapping Confidence': 'Low', 'Report Sections': ['IDA Information Integrity', 'IDA Cyber'],
  'Mapping Purpose': 'Report-enrichment',
};
const draft = {
  'Mapping Key': 'TGM-D1.6.1-T0003', 'Curation Status': 'Draft',
  'DISARM Technique': [{ id: 'recC', title: 'T0003 Leverage Existing Narratives' }],
  'Relation Type': 'One-sided (DISARM only)', 'Report Sections': ['IDA Narratives'],
};

test('only Reviewed/Approved rows load; Draft is inert', async () => {
  const mappings = await loadReviewedMappings(pageReaderOf([reviewed, approvedCrosswalk, draft]));
  assert.deepEqual(mappings.map(m => m.key).sort(), ['TGM-D1.6.1-T0089+A20.0', 'TGM-D1.6.1-T0143.002']);
  const persona = mappings.find(m => m.key === 'TGM-D1.6.1-T0143.002')!;
  assert.equal(persona.disarmId, 'T0143.002');
  assert.equal(persona.confidence, 'High');
  assert.deepEqual(persona.reportSections, ['Entity Authenticity & Content Reliability']);
  const cross = mappings.find(m => m.key === 'TGM-D1.6.1-T0089+A20.0')!;
  assert.equal(cross.disarmId, 'T0089');
  assert.deepEqual(cross.attackIds, ['T1566']);
});

test('the projection is public-safe: no collectors, categories, notes or curation longtext survive', async () => {
  const mappings = await loadReviewedMappings(pageReaderOf([reviewed]));
  const blob = JSON.stringify(mappings);
  for (const leak of ['a5 Entity discovery', 'a7', 'PEOPLE_SOURCING', 'internal routing note', 'claimed credentials vs record', 'abstain if uncorroborated']) {
    assert.equal(blob.includes(leak), false, `server-only field leaked: ${leak}`);
  }
  assert.deepEqual(Object.keys(mappings[0]).sort(), ['attackIds', 'confidence', 'disarmId', 'key', 'purpose', 'relationType', 'reportSections']);
});

test('a technique is tagged only when it is live in the run (Active Baseline references); name/summary come from the reference', async () => {
  const mappings = await loadReviewedMappings(pageReaderOf([reviewed, approvedCrosswalk]));
  // Run references contain the persona technique but NOT T0089/T1566 (simulating not-activated / not-relevant).
  const references = [{ framework: 'DISARM Red' as const, version: '1.6.1', id: 'T0143.002', name: 'Fabricated Persona', summary: 'An actor presents a fabricated persona.' }];
  const tags = tagsForReferences(mappings, references);
  assert.equal(tags.length, 1, 'only the live technique is tagged; the crosswalk whose technique is absent yields no tag');
  assert.equal(tags[0].id, 'T0143.002');
  assert.equal(tags[0].name, 'Fabricated Persona');          // from the reference
  assert.equal(tags[0].summary, 'An actor presents a fabricated persona.');
  assert.equal(tags[0].relationType, 'One-sided (DISARM only)'); // from the mapping
  assert.equal(tags[0].confidence, 'High');
});

test('an Active-Baseline ATT&CK reference lets a crosswalk tag attach', async () => {
  const mappings = await loadReviewedMappings(pageReaderOf([approvedCrosswalk]));
  const references = [
    { framework: 'DISARM Red' as const, version: '1.6.1', id: 'T0089', name: 'Obtain Private Documents', summary: 'Procuring non-public documents.' },
    { framework: 'ATT&CK Enterprise' as const, version: '20.0', id: 'T1566', name: 'Phishing', summary: 'Adversaries may send phishing messages.' },
  ];
  const tags = tagsForReferences(mappings, references).sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(tags.map(t => `${t.framework}:${t.id}`), ['DISARM Red:T0089', 'ATT&CK Enterprise:T1566']);
  assert.ok(tags.every(t => t.reportSections.includes('IDA Cyber')));
});

test('pagination: reads across multiple pages', async () => {
  const many = Array.from({ length: 150 }, (_, i) => ({ 'Mapping Key': `K${i}`, 'Curation Status': 'Reviewed', 'DISARM Technique': `T${1000 + i} Example` }));
  const mappings = await loadReviewedMappings(pageReaderOf(many));
  assert.equal(mappings.length, 150);
});
