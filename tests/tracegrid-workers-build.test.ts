import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { installWranglerWorkersBin } from '../scripts/install-wrangler-workers-bin.mjs';
import { prepareWranglerArgs } from '../scripts/wrangler-workers-bin.mjs';

test('Workers deploy and preview use the worker config and Pages commands do not', () => {
  assert.deepEqual(prepareWranglerArgs(['deploy']).args.slice(0, 2), ['--config', 'wrangler.worker.toml']);
  assert.deepEqual(prepareWranglerArgs(['preview']).args.slice(0, 2), ['--config', 'wrangler.worker.toml']);
  assert.deepEqual(prepareWranglerArgs(['versions', 'upload']).args.slice(0, 2), ['--config', 'wrangler.worker.toml']);
  assert.deepEqual(prepareWranglerArgs(['deploy', '--config', 'wrangler.toml']).args, ['deploy', '--config', 'wrangler.toml']);
  assert.deepEqual(prepareWranglerArgs(['pages', 'dev']).args, ['pages', 'dev']);
});

test('the installer does not rewrite wrangler.js when the bin is a symlink', () => {
  const root = mkdtempSync(join(tmpdir(), 'wrangler-bin-'));
  const real = join(root, 'node_modules/wrangler/bin/wrangler.js');
  mkdirSync(join(root, 'node_modules/wrangler/bin'), { recursive: true });
  mkdirSync(join(root, 'node_modules/.bin'), { recursive: true });
  writeFileSync(real, '#!/usr/bin/env node\nreal-wrangler\n');
  symlinkSync(real, join(root, 'node_modules/.bin/wrangler'));
  assert.equal(installWranglerWorkersBin(root), true);
  assert.match(readFileSync(real, 'utf8'), /real-wrangler/);
  assert.match(readFileSync(join(root, 'node_modules/.bin/wrangler'), 'utf8'), /wrangler-workers-bin\.mjs/);
});
