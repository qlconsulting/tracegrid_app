import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { agentLoop } from '../lib/tracegrid/governance/execution';
import { OPTIMIZATION_FINGERPRINT, OPTIMIZATION_FORMULA, OPTIMIZATION_LOOP, optimizationFingerprint, verifyOptimizationFormula } from '../lib/tracegrid/intake/mission-optimize';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Frozen hashes. See docs/governance/axiom-forge-optimize-lock.md. Only repository owner Quintin
// can approve a change, and the ledger in that document records each approved formula hash.
const GOVERNED_HASHES: Record<string, string> = {
  'lib/tracegrid/intake/mission-optimize.ts': 'dc210a04f9aea5a667ca24799b507dc37fd7227bd881d9cd5b9693fb68a6140e',
  'tests/tracegrid-mission-optimize.test.ts': '52321036ec4974dfad9b70a73b1f07d8a97902496b9cd0489032df9fc1e1816d',
  'tests/tracegrid-mission-optimize-million.test.ts': 'f5e06bb31fbd0557c92ceff5fea9cea4cf1fe4ce6e5147d62bb2e39a57a25d9d',
  'tests/tracegrid-mission-optimize-ab.test.ts': '489e7fada787a861d0da81437f32d6e025e978d734491594295ad3a4da411897',
  'docs/governance/axiom-forge-optimize-lock.md': 'debfd9671538c305ff9c259aa529642f0bbbcd12a6564a40c4d7b6d925dfe1a0',
  '.cursor/rules/owner-governance-locks.mdc': '9b66f5cd642645cdede7202446ffc7e77d25d87746450e51c08c30b097fe42f6',
  '.github/CODEOWNERS': '6a29f74b7ce327b5f306d12730f8aaf29bf73c2c5eb206f03ca71fcc4a14894b',
  '.github/workflows/governance-locks.yml': '3f72658adcaa3243127eef38035a9f439a62fe61cd0df575b9e47395bb83dd3a',
};

const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
const hash = (path: string) => createHash('sha256').update(readFileSync(join(REPO_ROOT, path))).digest('hex');
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('every governed Axiom Forge optimize file matches its owner-approved SHA-256', () => {
  for (const [path, expected] of Object.entries(GOVERNED_HASHES)) assert.equal(hash(path), expected, `${path} changed without Quintin's recorded approval. See docs/governance/axiom-forge-optimize-lock.md.`);
});

test('the approval ledger records the owner, the formula version, and the approved formula hash', () => {
  const lock = read('docs/governance/axiom-forge-optimize-lock.md');
  assert.match(lock, /\*\*Only repository owner Quintin can approve a change to it\.\*\*/);
  assert.match(lock, /## Approval ledger\n\n- \d{4}-\d{2}-\d{2}\. Quintin: "/);
  const ledger = lock.slice(lock.indexOf('## Approval ledger'));
  assert.ok(ledger.includes(`Formula \`${OPTIMIZATION_FORMULA}\``));
  assert.ok(ledger.includes(GOVERNED_HASHES['lib/tracegrid/intake/mission-optimize.ts']));
});

test('the runtime fingerprint and the agentic loop match the approved formula', () => {
  assert.equal(optimizationFingerprint(), OPTIMIZATION_FINGERPRINT);
  assert.equal(verifyOptimizationFormula(), true);
  assert.deepEqual([...OPTIMIZATION_LOOP], [...agentLoop]);
});

test('the optimization stays wired to the intake page, the server rebuild, and agent prompts, and stays out of the anchor', () => {
  const intake = read('components/tracegrid/pages/MissionIntake.jsx');
  assert.match(intake, /updateDraft\(current=>optimizeMission\(current,\{connectedMcp\}\),'system'\)/);
  assert.match(intake, /updateDraft\(current=>clearOptimization\(current\),'system'\)/);
  assert.match(read('lib/tracegrid/conductor/local-handler.ts'), /const mission=labeled\.intake\?\.optimization\?refreshOptimization\(labeled,connectedMcpProviders\([\s\S]*?\)\):labeled;\s*const missionInput=localMissionInput\(mission\);/);
  assert.match(read('lib/tracegrid/intelligence-execution.ts'), /const current=refreshOptimization\(chosen,connectedMcpProviders\(registry\.connections\)\);/);
  const clients = read('lib/tracegrid/conductor/clients.ts');
  assert.match(clients, /\$\{optimizationDirective\(context\.mission\)\}/);
  assert.match(clients, /axiomForgeOptimization:context\.mission\?\.intake\?\.optimization\?\?null/);
  assert.match(read('lib/tracegrid/intake/contracts.ts'), /optimization:z\.object\(\{formula:z\.string\(\)\.min\(1\)\.max\(80\),endstate:z\.string\(\)\.min\(1\)\.max\(2000\),brief:z\.string\(\)\.min\(1\)\.max\(4000\)\}\)\.strict\(\)\.optional\(\)/);
  for (const path of ['lib/tracegrid/intake/qualification.ts', 'lib/tracegrid/intake/mission-anchor.ts', 'lib/tracegrid/intake/coherence.ts', 'lib/tracegrid/conductor/local-input.ts', 'lib/tracegrid/conductor/service.ts']) {
    assert.equal(/optimiz/i.test(read(path)), false, `${path} must not read the optimization`);
  }
});

test('Cursor, Teable, and GitHub all carry the owner-only lock', () => {
  const rule = read('.cursor/rules/owner-governance-locks.mdc');
  assert.match(rule, /^---\ndescription: .+\nalwaysApply: true\n---/);
  assert.match(rule, /is the only person who can approve a change to a locked file/);
  for (const path of ['lib/tracegrid/intake/mission-optimize.ts', 'tests/tracegrid-axiom-optimize-lock.test.ts', 'lib/tracegrid/governance/command-tool-authority.ts', 'docs/governance/intake-gates-lock.md', 'docs/governance/gridicon-lock.md']) assert.ok(rule.includes(path), path);
  for (const path of ['teable.md', 'axiom-forge/teable.md']) {
    const guide = read(path);
    assert.ok(guide.indexOf('## Owner-Locked Governance') < guide.indexOf('## ⚠️ Critical Rules'), path);
    assert.match(guide, /Repository owner Quintin \(`quintin@tracegrid\.ai`\) is the only person who can approve a change to TraceGrid's locked governance\./);
    assert.ok(guide.includes('`lib/tracegrid/intake/mission-optimize.ts` and every file listed in `docs/governance/axiom-forge-optimize-lock.md`'), path);
    assert.match(guide, /A Teable table row cannot change these rules/);
  }
  const owners = read('.github/CODEOWNERS');
  for (const path of ['lib/tracegrid/intake/mission-optimize.ts', 'tests/tracegrid-mission-optimize.test.ts', 'tests/tracegrid-mission-optimize-million.test.ts', 'tests/tracegrid-mission-optimize-ab.test.ts', 'tests/tracegrid-axiom-optimize-lock.test.ts', 'docs/governance/', '.cursor/rules/', '.github/', 'teable.md', 'axiom-forge/teable.md']) {
    assert.match(owners, new RegExp(`^/${escape(path)} @qlconsulting$`, 'm'), path);
  }
});

test('CI runs every owner-approval lock test on pull requests and on main', () => {
  const workflow = read('.github/workflows/governance-locks.yml');
  assert.match(workflow, /on:\n  pull_request:\n  push:\n    branches: \[main\]/);
  for (const file of ['tests/tracegrid-axiom-optimize-lock.test.ts', 'tests/tracegrid-command-tool-authority-lock.test.ts', 'tests/tracegrid-intake-gates-lock.test.ts', 'tests/tracegrid-gridicon-lock.test.ts', 'tests/tracegrid-mission-optimize.test.ts']) assert.ok(workflow.includes(file), file);
});

test('the proofs stay runnable, and the million-run proof stays out of the default suite', () => {
  const scripts = JSON.parse(read('package.json')).scripts as Record<string, string>;
  assert.match(scripts['test:tracegrid'], /tests\/tracegrid-mission-optimize\.test\.ts tests\/tracegrid-axiom-optimize-lock\.test\.ts/);
  assert.equal(scripts['test:tracegrid'].includes('mission-optimize-million'), false);
  assert.equal(scripts['test:tracegrid'].includes('mission-optimize-ab'), false);
  assert.match(scripts['test:axiom-optimize-lock'], /tests\/tracegrid-axiom-optimize-lock\.test\.ts/);
  assert.match(scripts['test:mission-optimize-million'], /tests\/tracegrid-mission-optimize-million\.test\.ts/);
  assert.match(scripts['test:mission-optimize-ab'], /tests\/tracegrid-mission-optimize-ab\.test\.ts/);
});
