import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Frozen hashes. See docs/governance/intake-gates-lock.md. Any edit to a governed
// file changes its SHA-256 and this test fails. Bumping a hash here requires
// explicit owner approval per the same document.
const GOVERNED_HASHES: Record<string, string> = {
  'lib/tracegrid/intake/human-intent.ts':'917810f1695b93b73b5fdc583397da55e538a091e4aebec3d483cc2de3cc7e15',
  'lib/tracegrid/intake/question-cues.ts':'2e9b0c4f4ea3d3ff6c2cbdaef65799d5146c628bc743dc9eaf16b8dddddbe554',
  'lib/tracegrid/intake/readiness.ts':'329ab58b33524ba16ebdd097e9e3f7a24f9b8a71bdcd045596a8fa446557bc2f',
  'lib/tracegrid/intake/progressive.ts':'87afc5ca12d2c15c31d1ba23c363f4c64902e440149901a9086fc044c9abc600',
  'lib/tracegrid/intake/suggestion-labels.ts':'2c32d6a76576bf87e80b3756ed76a90ffd34e0c24cda731152de4c32e9eaef51',
  'lib/tracegrid/intake/contracts.ts':'413ae27d986f2a5e70b948798dae029f6b706435ec2596147a36b4b0ea62050c',
  'lib/tracegrid/intake/coherence.ts':
    'daeffab4fa373cdc7fc7f0d468543d7115a18d0f05472077b6e701d6f783d8d2',
  'lib/tracegrid/intake/unsupported-claims.ts':
    '6b59c5c8da87329e47968e0bf9932b3b1ae8c088582752c8a30213373da68c82',
  'lib/tracegrid/intake/intake-gates.ts':
    'f4fb016829cdacba6b16a41b774ac7f9661aa8d5336956996d97e636bc3f471d',
  'lib/tracegrid/intake/qualification.ts':
    'c3ed4f398f4310afb5b3229027a331dfff30c19e2f5a7f36f5d0d397ab5c7e6d',
  'lib/tracegrid/intake/description.ts':
    'b2be6dcb34f81f2db86fde250fcdc09a2e0f18119406bc791587d352e71df6ef',
  'lib/tracegrid/intake/ingestion-analysis.ts':
    'b3e0d667ecb4cc4b013408c7809d8642757f6a2b24f172c942a3b8dc551449b7',
  'lib/tracegrid/intake/suggestion-grounding.ts':
    '080c817dc0750c7e91d0cb86624a117d019547beca6be5e579ce601daa532491',
  'lib/tracegrid/intake/prefill.ts':
    '695244b6aa9907f8b632409e1f2b2be02e9e53da422f39aeb56e7fd0e2a4ff4f',
  'lib/tracegrid/intake/chat-prefill.ts':
    '604b3e3230331845bc475a576ca12ec82c23d16695dd7105a4d4e8b471cb2138',
  'lib/tracegrid/intake/suggestion-completion.ts':
    'f79713ca4fa1d42875edc66c078e4d56c3ff533160343ae13553aa1fcc5d177e',
  'lib/tracegrid/intake/prefill-contracts.ts':
    'f7c327568100488789f5cd15e3b2166d53e1e503ca96ba52589e3d963dcbbf3a',
  'lib/tracegrid/intake/mission-anchor.ts':
    '4522a9d9533edc523fb8a87f84071a90d176e472ea76aa0d415319a2b6d49579',
};

function hashFile(relPath: string): string {
  return createHash('sha256').update(readFileSync(join(REPO_ROOT, relPath))).digest('hex');
}

function source(relPath: string): string {
  return readFileSync(join(REPO_ROOT, relPath), 'utf8');
}

test('intake gate files are hash-locked', () => {
  const drifted: string[] = [];
  for (const [relPath, expected] of Object.entries(GOVERNED_HASHES)) {
    const actual = hashFile(relPath);
    if (actual !== expected) {
      drifted.push(`  ${relPath}\n    expected sha256:${expected}\n    actual   sha256:${actual}`);
    }
  }
  if (drifted.length > 0) {
    assert.fail(
      'Intake gate governance lock violated. The following files drifted from their frozen SHA-256:\n' +
        drifted.join('\n') +
        '\n\nUpdating a governed file requires explicit owner approval and a matching hash update ' +
        'in this test file. See docs/governance/intake-gates-lock.md.',
    );
  }
});

test('intake gate lock document lists every governed file and requires owner approval', () => {
  const doc = source('docs/governance/intake-gates-lock.md');
  for (const relPath of Object.keys(GOVERNED_HASHES)) {
    assert.ok(doc.includes(relPath), `governance doc must list ${relPath}`);
  }
  assert.ok(doc.includes('explicit written approval'), 'governance doc must require explicit written approval');
  assert.ok(doc.includes('authorized administrator'), 'governance doc must limit human-lock changes to an authorized administrator');
  assert.ok(doc.includes('untoggles, deletes, or alters'), 'governance doc must lock human edits, clears, and untoggles');
  assert.match(source('lib/tracegrid/intake/prefill.ts'), /conductorMayFill/);
  assert.match(source('lib/tracegrid/intake/qualification.ts'), /meetsThreeOfFive/);
  assert.ok(doc.includes('Teable'), 'governance doc must cover Teable automations');
  assert.ok(doc.includes('not factual'), 'governance doc must keep ingested text from being treated as fact');
  assert.ok(doc.includes('validation'), 'governance doc must keep references available for validation');
});

test('mission start, prefill, qualification, reports, and conductor generation keep the intake gates', () => {
  assert.match(source('lib/tracegrid/conductor/local-input.ts'), /coherentSpan/);
  assert.match(source('lib/tracegrid/intake/prefill.ts'), /mayAugmentIntake/);
  assert.match(source('lib/tracegrid/intake/qualification.ts'), /coherentSpan/);
  assert.match(source('lib/tracegrid/deliverables.ts'), /fabricatedClaimExpression/);
  assert.match(source('lib/tracegrid/conductor/clients.ts'), /dynamicIntakeDirective/);
  assert.match(source('lib/tracegrid/conductor/clients.ts'), /contextJson\(\{agent:context\.agent[\s\S]*payload/);
});
