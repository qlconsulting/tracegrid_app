import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const POLICY = 'docs/governance/agent-specialization-lock.md';

// Frozen SHA-256 values. See docs/governance/agent-specialization-lock.md. Only repository owner Quintin can approve a
// change; the same commit updates the governed file, its value here and the approval ledger.
const GOVERNED_HASHES: Record<string, string> = {
  'lib/tracegrid/analyst/information-domain/specialization.ts': 'b5864a913914e14cd374cdb42a04b2ba3217e29950ca00a694e279fc62d443b3',
  'lib/tracegrid/analyst/entity-search/specialization.ts': '44c29084553f204a41e7b0b56872d4920de50a524deb0e9347ce5d396506af9b',
  'docs/governance/agent-specialization-lock.md': 'c4b80634ab951fa75098e7eb7003e540b369ca87f4178b75ceeaf8b49c957f17',
};

const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
const hash = (path: string) => createHash('sha256').update(readFileSync(join(REPO_ROOT, path))).digest('hex');
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SPECIALIZERS = ['lib/tracegrid/analyst/information-domain/specialization.ts', 'lib/tracegrid/analyst/entity-search/specialization.ts'];
const EXPERTS = ['lib/tracegrid/analyst/information-domain/expert.ts', 'lib/tracegrid/analyst/entity-search/expert.ts'];

test('every governed specialization file matches its owner-approved SHA-256', () => {
  const drifted = Object.entries(GOVERNED_HASHES).filter(([path, expected]) => hash(path) !== expected).map(([path]) => path);
  assert.deepEqual(drifted, [], `The deterministic agent specialization changed without Quintin's recorded approval: ${drifted.join(', ')}. See ${POLICY}.`);
});

test('the system assigns scope deterministically: known-or-broadest, never a narrow guess, capabilities all-on', () => {
  for (const path of SPECIALIZERS) {
    const source = read(path);
    assert.match(source, /^(?:\/\/[^\n]*\n)*import 'server-only';/, `${path} stays on the server`);
    // Pure, system-assigned: specialize() takes only the request and consults no model.
    assert.match(source, /export function specialize\(request: \w+\): Specialization \{/, path);
    // Scope traits known for these intelligence-analysis tools.
    assert.match(source, /domainOfOperation: 'Information',/, path);
    assert.match(source, /missionFunction: 'Intelligence',/, path);
    assert.match(source, /archetype: 'Intelligence Analyst',/, path);
    assert.match(source, /riskProfile: 'Conservative',/, path);
    assert.match(source, /authorityLevel: 'Advisory',/, path);
    // Not reliably inferable -> broadest safe superset, never guess small.
    assert.match(source, /departmentParent: 'Interagency',/, path);
    assert.match(source, /supportedEchelon: 'National Strategic',/, path);
    // Capabilities are additive and default all-on: every facet capability is folded into the core.
    assert.match(source, /core: unique\(\[[\s\S]*\.\.\.Object\.values\(FACET_CAPABILITY\)[\s\S]*\]\),/, `${path} folds every facet capability into the core`);
  }
});

test('both analyst experts carry the system-assigned specialization into the Axiom Forge specification', () => {
  for (const path of EXPERTS) {
    const source = read(path);
    assert.match(source, /import \{ specialize \} from '\.\/specialization';/, path);
    assert.match(source, /const spec = specialize\(request\);/, path);
    // Identity, mission scope and capabilities all come from the system assignment, not the model.
    assert.match(source, /archetype: spec\.archetype, authorityLevel: spec\.authorityLevel, riskProfile: spec\.riskProfile,/, path);
    assert.match(source, /targetAudience: spec\.targetAudience/, path);
    assert.match(source, /domainOfOperation: spec\.domainOfOperation, departmentParent: spec\.departmentParent, supportedEchelon: spec\.supportedEchelon, missionFunction: spec\.missionFunction,/, path);
    assert.match(source, /core: spec\.core,/, path);
    assert.match(source, /secondary: spec\.secondary,/, path);
    // Recipient drives presentation.
    assert.match(source, /justificationLevel: spec\.presentation\.justificationLevel/, path);
    assert.match(source, /rhythm: spec\.presentation\.rhythm/, path);
  }
});

test('the TraceGrid-wide defaults are hardcoded in both experts: human partner and the uncertainty doctrine', () => {
  for (const path of EXPERTS) {
    const source = read(path);
    assert.match(source, /collaboration: \{ workingMode: 'Human partner',/, `${path}: collaboration is a human partnership`);
    assert.match(source, /doctrine: \{ executionStyle: 'Outcome-first', constraintHandling: 'Adaptive based on context', ambiguityResponse: 'Flag and request clarification', errorTolerance: 'Zero tolerance', escalationBehavior: 'Always defer to human', assumptionPolicy: 'Never assume', additionalContext: METHOD \},/, `${path}: the operational doctrine default is hardcoded`);
  }
});

test('the lock document lists every governed file and records the owner approval', () => {
  const policy = read(POLICY);
  for (const path of Object.keys(GOVERNED_HASHES)) if (path !== POLICY) assert(policy.includes(`\`${path}\``), path);
  assert.match(policy, /\*\*Only repository owner Quintin can approve a change to it\.\*\*/);
  assert.match(policy, /explicit written approval/);
  assert.match(policy, /## Approval ledger\n\n- \d{4}-\d{2}-\d{2}\. Quintin: "/);
  assert(policy.includes('Ensure these changes are locked and only able to be change with my approval'));
});

test('owner review, agent rules and CI carry the lock', () => {
  const owners = read('.github/CODEOWNERS'), workflow = read('.github/workflows/governance-locks.yml');
  for (const path of [...SPECIALIZERS, 'tests/tracegrid-agent-specialization-lock.test.ts']) assert.match(owners, new RegExp(`^/${escape(path)} @qlconsulting$`, 'm'), path);
  assert.match(owners, /^\/docs\/governance\/ @qlconsulting$/m);
  for (const path of ['tests/tracegrid-agent-specialization-lock.test.ts', 'tests/tracegrid-analyst-specialization.test.ts']) assert(workflow.includes(path), path);
  for (const path of ['.cursor/rules/owner-governance-locks.mdc', 'teable.md', 'axiom-forge/teable.md']) assert(read(path).includes(POLICY), path);
  assert.match(JSON.parse(read('package.json')).scripts['test:agent-specialization-lock'], /tests\/tracegrid-agent-specialization-lock\.test\.ts tests\/tracegrid-analyst-specialization\.test\.ts/);
});
