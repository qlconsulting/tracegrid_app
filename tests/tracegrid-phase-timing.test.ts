import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conductorRunKey, recentPhases, resetPhasesForTests, timePhase, timedMethods } from '../lib/tracegrid/runtime/phase-timing';

test('timed methods return the original results and errors while recording each phase', async () => {
  resetPhasesForTests();
  const store = {
    calls: 0,
    async save(_caller: unknown, id: string) { this.calls += 1; return `saved ${id}`; },
    async fail() { throw new Error('boom'); },
    label() { return 'sync'; },
  };
  const timed = timedMethods(store, 'store', (_method, args) => ({ key: conductorRunKey(args) }));
  assert.equal(await timed.save({}, 'conductor_1'), 'saved conductor_1');
  assert.equal(store.calls, 1);
  await assert.rejects(timed.fail(), /boom/);
  assert.equal(timed.label(), 'sync');
  const phases = recentPhases();
  assert.deepEqual(phases.map(sample => [sample.phase, sample.key, sample.ok]), [['store.save', 'conductor_1', true], ['store.fail', undefined, false]]);
  assert.deepEqual(recentPhases('conductor_1').map(sample => sample.phase), ['store.save']);
});

test('timePhase records named phases and keeps only a bounded window', async () => {
  resetPhasesForTests();
  for (let index = 0; index < 1005; index += 1) await timePhase('teable.agentContracts', async () => index);
  const phases = recentPhases();
  assert.equal(phases.length, 1000);
  assert.ok(phases.every(sample => sample.ok && sample.ms >= 0 && !Number.isNaN(Date.parse(sample.startedAt))));
});
