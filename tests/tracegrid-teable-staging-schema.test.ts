import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contradictionFieldSpecs, contradictionFields, type OperationalContradiction } from '../lib/tracegrid/intelligence/contradictions';
import { activeDirectoryRows, directoryLink } from '../lib/tracegrid/intelligence/doctrinal-directory';

const LIVE_CONTRADICTION_COLUMNS = ['Contradiction ID', 'Mission/Run Identifier', 'Target Table Reference', 'Field/Key Contradicted', 'Existing Baseline Value', 'Proposed Contradictory Value', 'Sourcing Agent/Task ID', 'Date and Time', 'Review Status'];

const row: OperationalContradiction = {
  id: 'oc_test', tenantId: 'tracegrid', organizationId: 'tracegrid', missionId: 'run-1', documentVersion: 'doctrinal-directory:USA', tenantHash: 'tenant-hash',
  targetTable: 'Doctrinal Reference Directory', fieldKey: 'USA', existingBaseline: 'https://old.example/us', proposedValue: 'https://new.example/us National strategy',
  sourceAgent: 'a7', taskId: 'task-1', observedAt: '2026-10-03T00:00:00.000Z', reviewStatus: 'Pending Review', criterion: 'official-documentation', criteriaLabel: 'New/More Recent Official Documentation Identified',
};

test('contradiction staging matches the live nine-column Operational Contradictions table', () => {
  assert.deepEqual(contradictionFieldSpecs().map(spec => spec.name), LIVE_CONTRADICTION_COLUMNS);
  assert.equal(contradictionFieldSpecs()[0].type, 'autoNumber');
});

test('a staged row writes eight live columns and never the auto-numbered ID or the tenant values', () => {
  const fields = Object.fromEntries(LIVE_CONTRADICTION_COLUMNS.map((name, index) => [name, `fld${index}`]));
  const written = contradictionFields(fields, row);
  assert.equal(written.fld0, undefined);
  assert.deepEqual(Object.keys(written).sort(), LIVE_CONTRADICTION_COLUMNS.slice(1).map((_, index) => `fld${index + 1}`).sort());
  for (const value of [row.tenantHash, row.documentVersion, row.criteriaLabel, row.id]) assert.ok(!Object.values(written).includes(value), value);
});

test('doctrinal promotion finds saved rows by the live column names and the earlier ones', () => {
  const rows = activeDirectoryRows([
    { id: 'rec1', fields: { 'Country Code': 'usa', 'Reference URL / Source Link': 'https://doc.example/us', 'Operational Status': 'Active Baseline' } },
    { id: 'rec2', fields: { Country_Code: 'GB', Document_Link: 'https://doc.example/gb', Operational_Status: 'Active Baseline' } },
  ]);
  assert.equal(rows.get('USA')?.id, 'rec1');
  assert.equal(rows.get('GBR')?.id, 'rec2');
  assert.equal(directoryLink(rows.get('USA')!.fields), 'https://doc.example/us');
});
