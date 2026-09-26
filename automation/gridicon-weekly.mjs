#!/usr/bin/env node
/** Owner-approved weekly convergence runner; candidates never replace production. */
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SANDBOX = 'src/localization_sandbox';
const LEXICON = 'gridicon_production_lexicon.json';
const hash = (value) => createHash('sha256').update(value).digest('hex');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));

// Check the actual receipt, even when the child exits successfully. Missing,
// malformed, non-finite and relaxed metrics must never count as convergence.
export function validateConvergence(report, candidate) {
  const metrics = report?.final_history?.at(-1);
  const final = candidate?.gridicon?.final_metrics;
  const thresholds = report?.thresholds;
  if (report?.converged !== true || !metrics || !final || !thresholds) {
    throw new Error('Missing successful convergence report or candidate metrics');
  }
  const expected = {
    english_regression_max_ratio: 0, runtime_failures_max: 0,
    variance_ceiling: 0.02, variance_ceiling_runs: 5,
    coverage_floor: 0.98, perturbation_oob_max: 0,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (thresholds[key] !== value || candidate.gridicon.thresholds?.[key] !== value) {
      throw new Error(`Unexpected convergence threshold: ${key}`);
    }
  }
  if (metrics.fail_flag !== false || metrics.error_context !== '') {
    throw new Error('Convergence report contains a failure');
  }
  for (const values of [metrics, final]) {
    for (const key of ['english_regression_count', 'english_regression_max_abs_delta',
      'runtime_failures', 'runtime_exceptions', 'perturbation_oob']) {
      if (values[key] !== 0) throw new Error(`Convergence threshold failed: ${key}`);
    }
    for (const key of ['variance_run_max', 'variance_worst_sigma']) {
      if (!Number.isFinite(values[key]) || values[key] < 0 || values[key] >= 0.02) {
        throw new Error(`Convergence threshold failed: ${key}`);
      }
    }
    if (!Number.isFinite(values.coverage_rate) || values.coverage_rate <= 0.98 || values.coverage_rate > 1) {
      throw new Error('Convergence threshold failed: coverage_rate');
    }
  }
  if (!Array.isArray(candidate.entries) || candidate.entries.length === 0) {
    throw new Error('Candidate lexicon has no entries');
  }
  return final;
}

export function lexiconContentHash(payload) {
  // Run metadata changes on every execution. Compare the scoring artifact itself.
  const { gridicon: _receipt, ...content } = payload;
  void _receipt;
  const canonical = (value) => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]))
      : value;
  return hash(JSON.stringify(canonical(content)));
}

export function runWeekly({
  root = REPO_ROOT,
  outputDir = join(root, 'docs/verification/gridicon-weekly'),
  python = process.env.GRIDICON_PYTHON || 'python3',
  timeoutMs = 180_000,
} = {}) {
  mkdirSync(outputDir, { recursive: true });
  const lockDir = join(outputDir, '.running');
  try {
    mkdirSync(lockDir);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('GRIDICON run already in progress; do not duplicate it');
    throw error;
  }
  let workDir;
  const receipt = {
    generated_at: new Date().toISOString(), status: 'failed',
    convergence_exit_code: null, elapsed_ms: 0,
    production_before_hash: null, production_after_hash: null,
    production_unchanged: false, candidate_hash: null,
    candidate_content_changed: null, review_required: false,
    auto_promoted: false, metrics: null, error: null,
    stdout_tail: [], stderr_tail: [],
  };
  const runId = `${receipt.generated_at.replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`;
  const runDir = join(outputDir, runId);
  const productionPath = join(root, SANDBOX, LEXICON);
  const start = Date.now();
  try {
    mkdirSync(runDir);
    const baseline = readFileSync(productionPath);
    receipt.production_before_hash = hash(baseline);
    workDir = mkdtempSync(join(tmpdir(), 'gridicon-weekly-'));
    const isolatedSandbox = join(workDir, SANDBOX);
    cpSync(join(root, SANDBOX), isolatedSandbox, {
      recursive: true,
      filter: (path) => !path.split('/').some((part) => part === '__pycache__' || part === 'reports'),
    });
    // Remove the copied baseline so a successful exit cannot reuse stale output.
    rmSync(join(isolatedSandbox, LEXICON));
    receipt.optimizer_hash = hash(readFileSync(join(isolatedSandbox, 'gridicon_optimizer.py')));
    const result = spawnSync(python, [join(SANDBOX, 'gridicon_optimizer.py'), '--max-iterations', '200'], {
      cwd: workDir,
      encoding: 'utf8',
      timeout: timeoutMs,
      killSignal: 'SIGKILL',
      maxBuffer: 4 * 1024 * 1024,
      // No app credentials or LLM environment are passed to the optimizer.
      env: { PATH: process.env.PATH, LANG: 'C.UTF-8', PYTHONNOUSERSITE: '1', PYTHONDONTWRITEBYTECODE: '1' },
    });
    receipt.convergence_exit_code = result.status;
    receipt.stdout_tail = (result.stdout || '').split('\n').slice(-40);
    receipt.stderr_tail = (result.stderr || '').split('\n').slice(-40);
    writeFileSync(join(runDir, 'stdout.log'), result.stdout || '');
    writeFileSync(join(runDir, 'stderr.log'), result.stderr || '');
    const reportPath = join(isolatedSandbox, 'reports/gridicon_convergence.json');
    const candidatePath = join(isolatedSandbox, LEXICON);
    if (existsSync(reportPath)) cpSync(reportPath, join(runDir, 'convergence.json'));
    if (existsSync(candidatePath)) cpSync(candidatePath, join(runDir, 'candidate.json'));
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Python convergence failed (exit ${result.status}, signal ${result.signal})`);
    const candidate = json(candidatePath);
    receipt.metrics = validateConvergence(json(reportPath), candidate);
    receipt.candidate_hash = hash(readFileSync(candidatePath));
    receipt.candidate_content_changed = lexiconContentHash(JSON.parse(baseline.toString())) !== lexiconContentHash(candidate);
    receipt.review_required = receipt.candidate_content_changed;
    receipt.status = 'success';
  } catch (error) {
    receipt.error = error instanceof Error ? error.message : String(error);
  } finally {
    try {
      receipt.production_after_hash = hash(readFileSync(productionPath));
      receipt.production_unchanged = receipt.production_before_hash === receipt.production_after_hash;
      if (!receipt.production_unchanged) {
        receipt.status = 'failed';
        receipt.error = [receipt.error, 'Production hash changed during this run'].filter(Boolean).join('; ');
      }
      receipt.elapsed_ms = Date.now() - start;
      mkdirSync(runDir, { recursive: true });
      writeFileSync(join(runDir, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
    } finally {
      if (workDir) rmSync(workDir, { recursive: true, force: true });
      rmSync(lockDir, { recursive: true, force: true });
    }
  }
  return { receipt, runDir };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--output-dir' || !args[1])) {
      throw new Error('Usage: node automation/gridicon-weekly.mjs [--output-dir <directory>]');
    }
    const { receipt, runDir } = runWeekly(args.length ? { outputDir: resolve(args[1]) } : {});
    console.log(JSON.stringify({ ...receipt, artifact_directory: runDir }, null, 2));
    process.exitCode = receipt.status === 'success' ? 0 : 1;
  } catch (error) {
    console.error(`[gridicon-weekly] ${error.message}`);
    process.exitCode = 1;
  }
}
