import assert from 'node:assert/strict';
import test from 'node:test';
import { conductorPackage, QA_REPLICA_LIMIT, QA_SEQUENCE, qaReplicaQueue } from '../lib/tracegrid/conductor/qa-handoff';
import { executionGuidance } from '../lib/tracegrid/governance/execution';

test('QA replicas take waiting sources and the conductor package keeps the original material', () => {
  const sources = Array.from({ length: QA_REPLICA_LIMIT + 2 }, (_, index) => ({ id: `source-${index}` }));
  const queued = qaReplicaQueue(sources);
  assert.equal(queued.length, sources.length);
  assert.deepEqual(QA_SEQUENCE, ['consolidate', 'review', 'package', 'conductor-review']);
  const intelligence = { summary: 'Validated finding', evidence: sources };
  const reports = [{ extractionEvidenceIds: ['source-1'], note: 'meets the image request' }];
  const packaged = conductorPackage({ intelligence, sources, artifacts: reports, reports, deliverable: { format: 'Executive Brief', specifics: '' } });
  assert.equal(packaged.result, intelligence);
  assert.equal(packaged.sources, sources);
  assert.equal(packaged.reports, reports);
  assert.match(packaged.format, /Executive Brief/);
  assert.match(packaged.directive, /dynamic reporting/);
  assert.match(executionGuidance('a11').role, /Independently|independently/);
  assert.match(executionGuidance('a11').role, /doctrinally regulated format/);
  assert.match(executionGuidance('a1').role, /dynamic reporting/);
});
