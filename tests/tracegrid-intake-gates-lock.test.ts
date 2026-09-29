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
  'lib/tracegrid/intake/question-cues.ts':'d1a31d9ccb3112f9c6fce1ccb5b1dc9569f32b71500ed0f5521a971df479c38f',
  'lib/tracegrid/intake/readiness.ts':'ea6b980f96bffb4d89c100d78493b4e77925af1ed23d112500b8812d9f14a4d0',
  'lib/tracegrid/intake/progressive.ts':'4140e7790a2cab6dd04d9dbef6536868ba7bbb4f49daa6e435e1b99c9b124a49',
  'lib/tracegrid/intake/suggestion-labels.ts':'2c32d6a76576bf87e80b3756ed76a90ffd34e0c24cda731152de4c32e9eaef51',
  'lib/tracegrid/intake/contracts.ts':'413ae27d986f2a5e70b948798dae029f6b706435ec2596147a36b4b0ea62050c',
  'lib/tracegrid/intake/coherence.ts':
    '5ceb2a9b0b20d343e9f2aaebc5f5a4748119c9a3c5788408054c35303213ee8e',
  'lib/tracegrid/intake/unsupported-claims.ts':
    '6b59c5c8da87329e47968e0bf9932b3b1ae8c088582752c8a30213373da68c82',
  'lib/tracegrid/intake/intake-gates.ts':
    '7e8e3c203d4c7b2fba693c022db54f4ec0c37b4679e5c4ce362230b9feea328f',
  'lib/tracegrid/intake/qualification.ts':
    'cd852a63578b56dc0bcf51689351c51512365e2b4a4a2ebf7383580a59acc588',
  'lib/tracegrid/intake/description.ts':
    'b2be6dcb34f81f2db86fde250fcdc09a2e0f18119406bc791587d352e71df6ef',
  'lib/tracegrid/intake/ingestion-analysis.ts':
    'b3e0d667ecb4cc4b013408c7809d8642757f6a2b24f172c942a3b8dc551449b7',
  'lib/tracegrid/intake/suggestion-grounding.ts':
    'f9b8d40472b4989cf9b2890b009e91355a8e6affb15db9c00bf85f92e05b4461',
  'lib/tracegrid/intake/prefill.ts':
    'd9110d0539f62475fe59be31ef61f7b10c4541f37dad1eb80a03e59d7408f7e5',
  'lib/tracegrid/intake/chat-prefill.ts':
    '20c157db548aca8d6dbe89b84480914bb60af62709f623497f4123cfcf184481',
  'lib/tracegrid/intake/suggestion-completion.ts':
    '164311e46041b567e34ca090bdc10c1bba5db94d92ed5d08f5a078dd5a9ace14',
  'lib/tracegrid/intake/prefill-contracts.ts':
    '9d4e21a83a3c6e466aa822466ac598780b867217d1f20a5333b38b1e4d3bbe6e',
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
