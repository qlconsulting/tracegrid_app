import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const source = (path: string) => readFileSync(path, 'utf8');
const policy = 'docs/governance/intake-ingestion-lock.md';
const paths = [...source(policy).matchAll(/^- `([^`]+)`/gm)].map(match => match[1]);
const approvalFingerprint = 'c12536c0b7fb345e6748a79182aac360b37c67da1abf8b794eb41f665794cb00';
test('native intake, generation recovery and their wiring require the approved administrator fingerprint', () => {
  const hash = createHash('sha256');
  for (const path of [...paths, policy]) hash.update(path + '\0').update(readFileSync(path)).update('\0');
  assert.equal(hash.digest('hex'), approvalFingerprint, "Intake ingestion requires Quintin's exact written approval and a matching ledger/fingerprint update.");
  assert.equal(paths.length, 26);
  assert.match(source(policy), /2026-09-28/);
  assert.match(source(policy), /MCPs should not be needed until a mission is executed/);
});
test('no run reads or saves learning while under way, and the owner development hold drops outcomes at the learning boundary', () => {
  const store = source('lib/tracegrid/runtime/durable-store.ts'), boundary = source('lib/tracegrid/runtime/learning-io.ts');
  assert.doesNotMatch(store, /beforeLearning|reviewMethod\(|learningDeferred|conductorLearning\(/);
  assert.doesNotMatch(source('lib/tracegrid/conductor/interactive.ts'), /conductorLearning\(|reviewedDefinitionRevision\(|reviewedPlanningRevision\(/);
  assert.match(store, /const agent = deferredLearningReview\(context\.agent\.id, method\);/);
  assert.match(store, /const review=deferredLearningReview\(agentId,method\);/);
  assert.match(store, /const learningStage=Boolean\(stage&&force&&/);
  assert.match(boundary, /import \{ RUN_PUBLICATION_HELD \} from '\.\.\/governance\/run-publication';/);
  assert.match(boundary, /if\(RUN_PUBLICATION_HELD\)return;\n[^\n]*\n const \{ enqueueDeferredTeable \}/);
  assert.match(source('docs/governance/run-publication-hold.md'), /\*\*2026-10-03 — Quintin, development hold:\*\*/);
});
test('all intake source entry points use native services and app-credit models without MCP dispatch', () => {
  const route = source('app/api/intake/route.ts'), conductor = source('lib/tracegrid/conductor/service.ts'), native = source('lib/tracegrid/source-retrieval/native-service.ts'), ai = source('lib/tracegrid/ai.ts');
  assert.match(route, /createNativeSourceRetrievalService\(\{store:durableStore\}\)/);
  assert.doesNotMatch(route, /externalAdapters|createSourceRetrievalService/);
  assert.match(conductor, /retrieveSource:createNativeSourceRetrievalService\(\{store\}\)\.retrieve/);
  assert.doesNotMatch(native, /createAgentRuntime|sourceTask\(|\.execute\(|selectPublicReader|sourceDispatched\(/);
  assert.match(ai, /models\.filter\(model => model\.isInstance\)/);
  assert.match(ai, /AbortSignal\.any\(\[AbortSignal\.timeout\(150000\),\.\.\.\(context\.signal/);
  assert.match(source('app/api/intake-recovery/route.ts'), /withIdentityScope/);
  assert.match(source('app/api/intake-recovery/route.ts'), /platformIdentity\.authenticate/);
  assert.doesNotMatch(source('components/tracegrid/pages/MissionIntake.jsx'), /setPreflight|preflight\?\.blockers/);
});
test('CODEOWNERS, agent rules and CI protect native intake alongside all existing locks', () => {
  const owners = source('.github/CODEOWNERS'), workflow = source('.github/workflows/governance-locks.yml');
  for (const path of paths) assert(owners.includes(`/${path} @qlconsulting`), path);
  for (const file of ['.cursor/rules/owner-governance-locks.mdc', 'teable.md', 'axiom-forge/teable.md']) assert(source(file).includes(policy), file);
  for (const name of ['axiom-optimize', 'command-tool-authority', 'intake-gates', 'gridicon', 'mission-tool-containment', 'split-ops', 'intake-context', 'intake-ingestion']) assert(workflow.includes(`tests/tracegrid-${name}-lock.test.ts`), name);
  for (const file of ['tests/tracegrid-native-intake.test.ts', 'tests/tracegrid-intake-generation-recovery.test.ts']) assert(workflow.includes(file), file);
  assert(source('package.json').includes('tests/tracegrid-intake-ingestion-lock.test.ts'));
});
