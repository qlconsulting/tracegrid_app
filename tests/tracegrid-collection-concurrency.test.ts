import assert from 'node:assert/strict';
import { test } from 'node:test';
import { admitCollectionWave, collectionKey } from '../lib/tracegrid/conductor/collection-concurrency';
import { AGENT_REPLICA_COUNT } from '../lib/tracegrid/governance/split-ops';

const search = (agentId: string, toolId = 'tool') => ({ agentId, toolId, duty: 'search' as const, task: `Search ${agentId}`, sources: ['web'] as const });
const extract = (agentId: string, sourceRef: string, toolId = 'tool') => ({ agentId, toolId, duty: 'extract' as const, sourceRef, task: `Own only this source: ${sourceRef}.`, sources: ['web'] as const });

test('independent collectors start together and each agent stays inside its replica room', () => {
  const tasks = [search('a3'), search('a4'), search('a5'), ...Array.from({ length: AGENT_REPLICA_COUNT + 2 }, (_, index) => extract('a3', `https://example.test/${index}`))];
  const admitted = admitCollectionWave({ tasks, done: new Set(), inFlight: new Set(), splitOps: () => undefined });
  assert.deepEqual(admitted.slice(0, 3), [0, 1, 2]);
  const a3 = admitted.filter(index => tasks[index].agentId === 'a3');
  // The parent search holds one of the agent's 32 replicas, so 31 extracts start beside it.
  assert.equal(a3.length, AGENT_REPLICA_COUNT);
  assert.equal(a3.filter(index => tasks[index].duty === 'search').length, 1);
  assert.equal(a3.filter(index => tasks[index].duty === 'extract').length, AGENT_REPLICA_COUNT - 1);
});

test('a search already in flight counts toward its agent\'s replica room', () => {
  const tasks = [search('a3'), ...Array.from({ length: AGENT_REPLICA_COUNT + 4 }, (_, index) => extract('a3', `https://example.test/x/${index}`))];
  const admitted = admitCollectionWave({ tasks, done: new Set(), inFlight: new Set([collectionKey(tasks[0])]), splitOps: () => undefined });
  assert.equal(admitted.length, AGENT_REPLICA_COUNT - 1);
  assert(admitted.every(index => tasks[index].duty === 'extract'));
});

test('a finished replica is not started again and a second search waits behind the first', () => {
  const tasks = [search('a3'), search('a3', 'other'), extract('a3', 'https://example.test/a')];
  const done = new Set([collectionKey(tasks[2])]);
  const admitted = admitCollectionWave({ tasks, done, inFlight: new Set([collectionKey(tasks[0])]), splitOps: () => undefined });
  assert.deepEqual(admitted, []);
});

test('split ops gives each tool half its own 16 replicas', () => {
  const tasks = [...Array.from({ length: 20 }, (_, index) => extract('a3', `https://example.test/a/${index}`, 'first')), ...Array.from({ length: 20 }, (_, index) => extract('a3', `https://example.test/b/${index}`, 'second'))];
  const admitted = admitCollectionWave({ tasks, done: new Set(), inFlight: new Set(), splitOps: () => ({ first: ['first'], second: ['second'] }) });
  assert.equal(admitted.filter(index => tasks[index].toolId === 'first').length, 16);
  assert.equal(admitted.filter(index => tasks[index].toolId === 'second').length, 16);
});
