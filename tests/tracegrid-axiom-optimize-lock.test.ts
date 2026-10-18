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
  'tests/tracegrid-mission-optimize.test.ts': '1cd992840feaaf67599f79a72a893db2dab7f158e584f48eecd198b0ba873988',
  'tests/tracegrid-mission-optimize-million.test.ts': 'be49317bd1af8e7c89f5781030b3135bb61c1265216ce2c5546a2ca9917a033f',
  'tests/tracegrid-mission-optimize-ab.test.ts': 'e91b7008e7873513fd2bbf171599a920924ac6b2e279b9a5d453766065bebbd9',
  'docs/governance/axiom-forge-optimize-lock.md': '2506d4eeb071d4f080457e4cbe58fc7f2ebc6e9dc75a38014cc72c0886da1ff4',
  '.cursor/rules/owner-governance-locks.mdc': 'ce240f899ba217eeec828689bdf16a13f3f10c126b06fcf7f611578d52d9e1a6',
  '.github/CODEOWNERS': '514b859bd3070ace1f9cd0a67cadc240a78c4da311960da5f1d5ac5dbc4387ba',
  '.github/workflows/governance-locks.yml': '81625d2ee7f3be4475456a79f8c4f12a224594f04f168cdb6c983525792001f1',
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
