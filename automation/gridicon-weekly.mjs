#!/usr/bin/env node
/**
 * Weekly GRIDICON regeneration.  Runs the Python convergence engine, records
 * the convergence receipt, and *never* auto-promotes the new lexicon.  A
 * changed ``src/localization_sandbox/gridicon_production_lexicon.json`` is
 * reported for human review only; the automation exits without staging or
 * committing anything.
 *
 * Do not add write logic to this script without explicit owner approval per
 * ``docs/governance/gridicon-lock.md``.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PRODUCTION_LEXICON = join(REPO_ROOT, 'src/localization_sandbox/gridicon_production_lexicon.json');
const RECEIPT_DIR = join(REPO_ROOT, 'docs/verification');
const RECEIPT_NAME = `gridicon-weekly-${new Date().toISOString().slice(0, 10)}.json`;

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

const beforeHash = safeHash(PRODUCTION_LEXICON);
console.log(`[gridicon-weekly] baseline hash ${beforeHash ?? '(missing)'}`);

const start = Date.now();
const result = spawnSync('python3', ['src/localization_sandbox/gridicon_optimizer.py'], {
  cwd: REPO_ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: process.env,
});
const stdout = result.stdout?.toString('utf-8') ?? '';
const stderr = result.stderr?.toString('utf-8') ?? '';
const elapsedMs = Date.now() - start;
const afterHash = safeHash(PRODUCTION_LEXICON);
const changed = beforeHash !== afterHash;

if (result.status !== 0) {
  console.error(`[gridicon-weekly] convergence failed with exit ${result.status}`);
  console.error(stderr.split('\n').slice(-20).join('\n'));
}

mkdirSync(RECEIPT_DIR, { recursive: true });
const receiptPath = join(RECEIPT_DIR, RECEIPT_NAME);
writeFileSync(
  receiptPath,
  JSON.stringify(
    {
      generated_at: new Date().toISOString(),
      convergence_exit_code: result.status,
      elapsed_ms: elapsedMs,
      before_hash: beforeHash,
      after_hash: afterHash,
      lexicon_changed: changed,
      stdout_tail: stdout.split('\n').slice(-40),
      stderr_tail: stderr.split('\n').slice(-40),
    },
    null,
    2,
  ) + '\n',
  { encoding: 'utf-8' },
);
console.log(`[gridicon-weekly] wrote ${receiptPath}`);
console.log(`[gridicon-weekly] lexicon changed: ${changed}`);
if (changed) {
  console.log('[gridicon-weekly] Human review required: the lexicon changed but auto-promotion is disabled.');
  console.log(`[gridicon-weekly]   before: ${beforeHash}`);
  console.log(`[gridicon-weekly]   after:  ${afterHash}`);
}
console.log(`[gridicon-weekly] done in ${(elapsedMs / 1000).toFixed(1)} s`);

function safeHash(path) {
  try {
    return sha256(path);
  } catch (err) {
    return null;
  }
}
