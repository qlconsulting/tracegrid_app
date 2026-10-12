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
  'lib/tracegrid/intake/mission-optimize.ts': 'f7f2815a8ebd828fd7a2a8a8c831e86220b367f5e7a4664587afcd8694c4f34a',
  'tests/tracegrid-mission-optimize.test.ts': 'be2d760711f49874f4f711d11f88975176067f1aaf8a99c885103d5964d47477',
  'tests/tracegrid-mission-optimize-million.test.ts': 'be49317bd1af8e7c89f5781030b3135bb61c1265216ce2c5546a2ca9917a033f',
  'tests/tracegrid-mission-optimize-ab.test.ts': '35dac4953dc388f0bc3f021fda66e78da5f93eda7f05498766ca4f3c42be3265',
  'docs/governance/axiom-forge-optimize-lock.md': '7f853d2417ddb5d13cc8b921da6010d1917e85bf572577a573a89a4348abef06',
  '.cursor/rules/owner-governance-locks.mdc': '3d748320895b9b88950e943d67f1e789762facb7d253d21ac482405af8aef3ea',
  '.github/CODEOWNERS': 'b0a2e67c985eccd4ce2af93417ad110132a4e086f806ab4879a5f12022cc7d10',
  '.github/workflows/governance-locks.yml': '990aa23a3644d2295043186569a6d41085c932f5325dd6652786b7025719bf7b',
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
  assert.match(intake, /operation:'accept-refinement'/);
  assert.match(intake, /const next=optimizeMission\(\{\.\.\.proposal\.mission,intake:\{\.\.\.proposal\.mission\.intake,refinementAcceptance:receipt\}\},\{connectedMcp\}\);updateDraft\(next,'system'\)/);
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
