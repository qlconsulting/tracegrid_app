import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareWranglerArgs } from '../scripts/wrangler-workers-bin.mjs';

test('Workers deploy and preview use the worker config and Pages commands do not', () => {
  assert.deepEqual(prepareWranglerArgs(['deploy']).args.slice(0, 2), ['--config', 'wrangler.worker.toml']);
  assert.deepEqual(prepareWranglerArgs(['preview']).args.slice(0, 2), ['--config', 'wrangler.worker.toml']);
  assert.deepEqual(prepareWranglerArgs(['versions', 'upload']).args.slice(0, 2), ['--config', 'wrangler.worker.toml']);
  assert.deepEqual(prepareWranglerArgs(['deploy', '--config', 'wrangler.toml']).args, ['deploy', '--config', 'wrangler.toml']);
  assert.deepEqual(prepareWranglerArgs(['pages', 'dev']).args, ['pages', 'dev']);
});
