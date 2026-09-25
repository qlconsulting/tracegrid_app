import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyExternalSearchDirective, identifiedSources, queueSourceReplicas, searchesExternal, SOURCE_REPLICA_LIMIT } from '../lib/tracegrid/conductor/source-handoff';

test('web and social searches queue a replica for each new source and leave other work unchanged', () => {
  assert.equal(searchesExternal(['web']), true);
  assert.equal(searchesExternal(['x']), true);
  assert.equal(searchesExternal(['academic']), false);
  const parent = applyExternalSearchDirective([{ agentId: 'a3', toolId: 'rtrvr-mcp', task: 'Search only these mediums: web.', sources: ['web'] as const }])[0];
  assert.equal(parent.duty, 'search');
  assert.match(parent.task, /Search only for signals and sources/);
  const found = identifiedSources({ signals: ['https://example.org/a', { url: 'https://example.org/b' }, 'https://example.org/a'] });
  const queued = queueSourceReplicas([parent], 0, found);
  assert.equal(queued.added, 2);
  assert.equal(queued.tasks[1].duty, 'extract');
  assert.equal(queued.tasks[1].agentId, 'a3');
  assert.equal(queued.tasks[1].toolId, 'rtrvr-mcp');
  assert.equal(queued.tasks[1].sourceRef, 'https://example.org/a');
  assert.match(queued.tasks[1].task, /applied Axiom Forge specification/);
  const again = queueSourceReplicas(queued.tasks, 0, found);
  assert.equal(again.added, 0);
  const academic = queueSourceReplicas([{ agentId: 'a7', toolId: 'paper', task: 'Search academic records for the named report.', sources: ['academic'] }], 0, found);
  assert.equal(academic.added, 0);
  const overflow = queueSourceReplicas([parent], 0, Array.from({ length: SOURCE_REPLICA_LIMIT + 2 }, (_, index) => `https://example.org/${index}`));
  assert.equal(overflow.added, SOURCE_REPLICA_LIMIT);
  assert.equal(overflow.overflow, 2);
});
