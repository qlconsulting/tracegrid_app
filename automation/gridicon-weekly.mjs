#!/usr/bin/env node
/**
 * Weekly GRIDICON regeneration.  Runs the Python convergence engine and, by
 * approved exception to the governance lock, MAY auto-promote a changed
 * lexicon without human review.  The automation records every promotion in a
 * receipt at ``docs/verification/gridicon-weekly-YYYY-MM-DD.json`` and updates
 * the SHA-256 hashes inside ``tests/tracegrid-gridicon-lock.test.ts`` so the
 * lock test stays green.
 *
 * The exception is scoped strictly to this script.  No other automation, no
 * Teable workflow, and no Cursor agent may write governed GRIDICON files.
 * See ``docs/governance/gridicon-lock.md``.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GOVERNED_PATHS = [
  'src/localization_sandbox/gridicon_production_lexicon.json',
  'lib/tracegrid/vader/gridicon-lexicon.ts',
  'lib/tracegrid/vader/gridicon-score.ts',
  'lib/tracegrid/vader/gridicon-handoff.ts',
  'lib/tracegrid/vader/gridicon-deliverables.ts',
  'components/tracegrid/GridiconBadge.tsx',
  'automation/gridicon-weekly.mjs',
  'docs/governance/gridicon-lock.md',
  'tests/tracegrid-gridicon-behavior.test.ts',
];
// The weekly automation may auto-promote only the lexicon JSON.  Any change
// detected on any other governed file is a boundary violation: promotion is
// refused and the anomaly is documented in the receipt.  See
// docs/governance/gridicon-lock.md.
const AUTO_PROMOTABLE_PATHS = [
  'src/localization_sandbox/gridicon_production_lexicon.json',
];
const LOCK_TEST = 'tests/tracegrid-gridicon-lock.test.ts';
const RECEIPT_DIR = 'docs/verification';

function sha256(relPath) {
  return createHash('sha256').update(readFileSync(join(REPO_ROOT, relPath))).digest('hex');
}

function safeHash(relPath) {
  try {
    return sha256(relPath);
  } catch (err) {
    return null;
  }
}

function readGovernedHashes() {
  const snapshot = {};
  for (const rel of GOVERNED_PATHS) snapshot[rel] = safeHash(rel);
  return snapshot;
}

function diffHashes(before, after) {
  const changes = [];
  for (const rel of GOVERNED_PATHS) {
    if (before[rel] !== after[rel]) {
      changes.push({ path: rel, before: before[rel], after: after[rel] });
    }
  }
  return changes;
}

function updateLockTest(hashes) {
  const lockPath = join(REPO_ROOT, LOCK_TEST);
  let source = readFileSync(lockPath, 'utf-8');
  for (const [rel, hash] of Object.entries(hashes)) {
    if (!hash) continue;
    const pattern = new RegExp(
      `('${rel.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}':\\s*\\n\\s*)'sha256:[0-9a-f]{64}'`,
      'm',
    );
    if (!pattern.test(source)) continue;
    source = source.replace(pattern, `$1'sha256:${hash}'`);
  }
  // The current lock-test format stores hex only.  Replace both permitted
  // shapes: 'sha256:...' or plain hex string.
  for (const [rel, hash] of Object.entries(hashes)) {
    if (!hash) continue;
    const legacy = new RegExp(
      `('${rel.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}':\\s*\\n\\s*)'[0-9a-f]{64}'`,
      'm',
    );
    source = source.replace(legacy, `$1'${hash}'`);
  }
  writeFileSync(lockPath, source, { encoding: 'utf-8' });
}

function writeReceipt(payload) {
  const dir = join(REPO_ROOT, RECEIPT_DIR);
  mkdirSync(dir, { recursive: true });
  const receiptPath = join(dir, `gridicon-weekly-${new Date().toISOString().slice(0, 10)}.json`);
  writeFileSync(receiptPath, JSON.stringify(payload, null, 2) + '\n', { encoding: 'utf-8' });
  return receiptPath;
}

const startedAt = new Date().toISOString();
const before = readGovernedHashes();
console.log(`[gridicon-weekly] start ${startedAt}`);
console.log(`[gridicon-weekly] baseline hashes captured for ${GOVERNED_PATHS.length} governed files`);

const startMs = Date.now();
const result = spawnSync('python3', ['src/localization_sandbox/gridicon_optimizer.py'], {
  cwd: REPO_ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: process.env,
});
const stdout = result.stdout?.toString('utf-8') ?? '';
const stderr = result.stderr?.toString('utf-8') ?? '';
const elapsedMs = Date.now() - startMs;
const convergenceOk = result.status === 0;

if (!convergenceOk) {
  console.error(`[gridicon-weekly] convergence engine exited ${result.status}`);
  console.error(stderr.split('\n').slice(-20).join('\n'));
}

const after = readGovernedHashes();
const changes = diffHashes(before, after);
const outOfScopeChanges = changes.filter(change => !AUTO_PROMOTABLE_PATHS.includes(change.path));
const inScopeChanges = changes.filter(change => AUTO_PROMOTABLE_PATHS.includes(change.path));
const promoted = convergenceOk && inScopeChanges.length > 0 && outOfScopeChanges.length === 0;
const anomaly = outOfScopeChanges.length > 0;

if (anomaly) {
  console.error(`[gridicon-weekly] BOUNDARY VIOLATION: ${outOfScopeChanges.length} governed file(s) changed outside AUTO_PROMOTABLE_PATHS:`);
  for (const change of outOfScopeChanges) {
    console.error(`  - ${change.path}`);
    console.error(`      before: ${change.before ?? '(missing)'}`);
    console.error(`      after:  ${change.after ?? '(missing)'}`);
  }
  console.error('[gridicon-weekly] refusing to auto-promote. Owner approval required.');
} else if (promoted) {
  console.log(`[gridicon-weekly] promoting ${inScopeChanges.length} governed file change(s):`);
  for (const change of inScopeChanges) {
    console.log(`  - ${change.path}`);
    console.log(`      before: ${change.before ?? '(missing)'}`);
    console.log(`      after:  ${change.after ?? '(missing)'}`);
  }
  updateLockTest(after);
  console.log(`[gridicon-weekly] rewrote ${LOCK_TEST} with new hashes`);
}

const receiptPath = writeReceipt({
  generated_at: startedAt,
  convergence_exit_code: result.status,
  elapsed_ms: elapsedMs,
  hashes_before: before,
  hashes_after: after,
  changes,
  in_scope_changes: inScopeChanges,
  out_of_scope_changes: outOfScopeChanges,
  auto_promoted: promoted,
  boundary_violation: anomaly,
  lock_test_updated: promoted,
  exception_documented: 'docs/governance/gridicon-lock.md#weekly-automation-exception',
  auto_promotable_paths: AUTO_PROMOTABLE_PATHS,
  governed_paths: GOVERNED_PATHS,
  stdout_tail: stdout.split('\n').slice(-40),
  stderr_tail: stderr.split('\n').slice(-40),
});

console.log(`[gridicon-weekly] wrote receipt ${receiptPath}`);
console.log(
  `[gridicon-weekly] done in ${(elapsedMs / 1000).toFixed(1)} s | ` +
    `convergence=${convergenceOk} promoted=${promoted} anomaly=${anomaly} changes=${changes.length}`,
);
process.exit(convergenceOk && !anomaly ? 0 : 1);
