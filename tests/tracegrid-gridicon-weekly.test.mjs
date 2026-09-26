import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { lexiconContentHash, runWeekly, validateConvergence } from '../automation/gridicon-weekly.mjs';

const candidate = JSON.parse(readFileSync(new URL('../src/localization_sandbox/gridicon_production_lexicon.json', import.meta.url)));
const report = JSON.parse(readFileSync(new URL('../src/localization_sandbox/reports/gridicon_convergence.json', import.meta.url)));
const clone = (value) => JSON.parse(JSON.stringify(value));

function fixture(t, script) {
  const root = mkdtempSync(join(tmpdir(), 'gridicon-test-'));
  const sandbox = join(root, 'src/localization_sandbox');
  mkdirSync(join(sandbox, 'reports'), { recursive: true });
  writeFileSync(join(sandbox, 'gridicon_optimizer.py'), script);
  writeFileSync(join(sandbox, 'gridicon_production_lexicon.json'), JSON.stringify(candidate));
  // Stale success must not be accepted if this run fails to produce output.
  writeFileSync(join(sandbox, 'reports/gridicon_convergence.json'), JSON.stringify(report));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return { root, outputDir: join(root, 'out'), python: process.execPath };
}

function outputScript(value = candidate, receipt = report) {
  return `const fs = require('node:fs');
const path = require('node:path');
const dir = path.dirname(process.argv[1]);
fs.mkdirSync(path.join(dir, 'reports'), { recursive: true });
fs.writeFileSync(path.join(dir, 'reports/gridicon_convergence.json'), ${JSON.stringify(JSON.stringify(receipt))});
fs.writeFileSync(path.join(dir, 'gridicon_production_lexicon.json'), ${JSON.stringify(JSON.stringify(value))});`;
}

test('real baseline receipt passes all required thresholds', () => {
  assert.equal(validateConvergence(report, candidate).coverage_rate, 1);
});

test('invalid reports, thresholds, missing metrics and boundary values fail closed', () => {
  for (const change of [
    (r) => { r.converged = false; },
    (r) => { r.thresholds.variance_ceiling = 0.04; },
    (r) => { r.final_history.at(-1).fail_flag = true; },
    (r) => { delete r.final_history.at(-1).runtime_failures; },
    (r) => { r.final_history.at(-1).english_regression_count = 1; },
    (r) => { r.final_history.at(-1).variance_run_max = 0.02; },
    (r) => { r.final_history.at(-1).variance_worst_sigma = NaN; },
    (r) => { r.final_history.at(-1).coverage_rate = 0.98; },
    (r) => { r.final_history.at(-1).coverage_rate = Infinity; },
    (r) => { r.final_history.at(-1).perturbation_oob = 1; },
  ]) {
    const r = clone(report);
    change(r);
    assert.throws(() => validateConvergence(r, candidate));
  }
  const bad = clone(candidate);
  bad.gridicon.final_metrics.runtime_exceptions = 1;
  assert.throws(() => validateConvergence(report, bad));
});

test('run timestamps do not falsely report lexicon changes', () => {
  const other = clone(candidate);
  other.gridicon.converged_at = new Date().toISOString();
  assert.equal(lexiconContentHash(candidate), lexiconContentHash(other));
  other.entries[0].valence += 0.1;
  assert.notEqual(lexiconContentHash(candidate), lexiconContentHash(other));
});

test('successful generation leaves production intact and retains distinct receipts', (t) => {
  const config = fixture(t, outputScript());
  const first = runWeekly(config);
  const second = runWeekly(config);
  assert.equal(first.receipt.status, 'success');
  assert.equal(first.receipt.production_unchanged, true);
  assert.equal(first.receipt.candidate_content_changed, false);
  assert.equal(first.receipt.auto_promoted, false);
  assert.notEqual(first.runDir, second.runDir);
  assert.equal(JSON.parse(readFileSync(join(first.runDir, 'receipt.json'))).status, 'success');
});

test('changed candidate is retained for review without promotion', (t) => {
  const changed = clone(candidate);
  changed.entries[0].valence += 0.1;
  const { receipt } = runWeekly(fixture(t, outputScript(changed)));
  assert.equal(receipt.status, 'success');
  assert.equal(receipt.review_required, true);
  assert.equal(receipt.production_unchanged, true);
  assert.equal(receipt.auto_promoted, false);
});

test('Python failure cannot become a successful run', (t) => {
  const { receipt } = runWeekly(fixture(t, 'console.error("failed"); process.exit(7);'));
  assert.equal(receipt.status, 'failed');
  assert.equal(receipt.convergence_exit_code, 7);
  assert.equal(receipt.production_unchanged, true);
  assert.match(receipt.error, /exit 7/);
  assert.ok(receipt.stderr_tail.includes('failed'));
});

test('successful child with missing artifacts cannot reuse prior receipts', (t) => {
  const { receipt } = runWeekly(fixture(t, 'process.exit(0);'));
  assert.equal(receipt.status, 'failed');
  assert.equal(receipt.convergence_exit_code, 0);
  assert.equal(receipt.metrics, null);
});

test('missing Python and timeouts create failure receipts and release the lock', (t) => {
  const config = fixture(t, 'setInterval(() => {}, 1000);');
  const missing = runWeekly({ ...config, python: join(config.root, 'missing-python') });
  assert.equal(missing.receipt.status, 'failed');
  const timedOut = runWeekly({ ...config, timeoutMs: 100 });
  assert.equal(timedOut.receipt.status, 'failed');
  assert.match(timedOut.receipt.error, /ETIMEDOUT/);
  assert.equal(timedOut.receipt.production_unchanged, true);
});

test('overlapping invocation is rejected without deleting the active lock', (t) => {
  const config = fixture(t, outputScript());
  mkdirSync(join(config.outputDir, '.running'), { recursive: true });
  assert.throws(() => runWeekly(config), /already in progress/);
  assert.throws(() => runWeekly(config), /already in progress/);
});
