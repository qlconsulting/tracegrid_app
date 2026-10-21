import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** Built from parts so this file does not itself name the separated application. */
const SEPARATED_APP = new RegExp(['strat', '[ _-]?s?[ _-]?', 'sight'].join(''), 'i');

test('TraceGrid code, tests and documents never mention the separated application', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: REPO_ROOT }).toString('utf8').split('\0').filter(Boolean);
  assert(files.length > 100, 'the tracked file list is available');
  const mentions = files.filter(path => SEPARATED_APP.test(path) || existsSync(join(REPO_ROOT, path)) && SEPARATED_APP.test(readFileSync(join(REPO_ROOT, path), 'latin1')));
  assert.deepEqual(mentions, []);
});

test('the removed mission receiver, provider worker and external Netlify site stay removed', () => {
  for (const path of ['app/api/conductor/route.ts', 'lib/tracegrid/conductor/handler.ts', 'lib/tracegrid/conductor/path.ts', 'lib/tracegrid/runtime/worker-transport.ts', 'worker', 'lib/tracegrid/netlify-client.ts', 'app/api/netlify/route.ts']) assert.equal(existsSync(join(REPO_ROOT, path)), false, path);
  for (const path of ['lib/tracegrid/provider-catalog.ts', 'lib/tracegrid/runtime/adapters.ts', 'lib/tracegrid/runtime/credentials.ts']) assert.equal(/netlify\.app|x-[a-z]+-signature|WORKER_URL/i.test(readFileSync(join(REPO_ROOT, path), 'utf8')), false, path);
});
