import assert from 'node:assert/strict';
import { linkSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

test('the installer wraps wrangler.js in JavaScript and keeps the original file', () => {
  const root = mkdtempSync(join(tmpdir(), 'wrangler-bin-'));
  const real = join(root, 'node_modules/wrangler/bin/wrangler.js');
  mkdirSync(join(root, 'node_modules/wrangler/bin'), { recursive: true });
  writeFileSync(real, '#!/usr/bin/env node\nreal-wrangler\n');
  assert.equal(installWranglerWorkersBin(root), true);
  assert.match(readFileSync(join(root, 'node_modules/wrangler/bin/wrangler.original.js'), 'utf8'), /real-wrangler/);
  const wrapped = readFileSync(real, 'utf8');
  assert.match(wrapped, /^#!\/usr\/bin\/env node/);
  assert.match(wrapped, /wrangler-workers-bin\.mjs/);
  installWranglerWorkersBin(root);
  assert.match(readFileSync(join(root, 'node_modules/wrangler/bin/wrangler.original.js'), 'utf8'), /real-wrangler/);
});

test('the installer breaks an npm hardlink so npx wrangler uses the wrapper', () => {
  const root = mkdtempSync(join(tmpdir(), 'wrangler-bin-'));
  const real = join(root, 'node_modules/wrangler/bin/wrangler.js');
  const linked = join(root, 'node_modules/.bin/wrangler');
  mkdirSync(join(root, 'node_modules/wrangler/bin'), { recursive: true });
  mkdirSync(join(root, 'node_modules/.bin'), { recursive: true });
  writeFileSync(real, '#!/usr/bin/env node\nreal-wrangler\n');
  linkSync(real, linked);
  assert.equal(installWranglerWorkersBin(root), true);
  assert.match(readFileSync(join(root, 'node_modules/wrangler/bin/wrangler.original.js'), 'utf8'), /real-wrangler/);
  assert.doesNotMatch(readFileSync(linked, 'utf8'), /real-wrangler/);
  assert.match(readFileSync(real, 'utf8'), /wrangler-workers-bin\.mjs/);
});
