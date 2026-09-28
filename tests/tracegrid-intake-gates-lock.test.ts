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
  'lib/tracegrid/intake/coherence.ts':
    '5ceb2a9b0b20d343e9f2aaebc5f5a4748119c9a3c5788408054c35303213ee8e',
  'lib/tracegrid/intake/unsupported-claims.ts':
    '6b59c5c8da87329e47968e0bf9932b3b1ae8c088582752c8a30213373da68c82',
  'lib/tracegrid/intake/intake-gates.ts':
    '7e8e3c203d4c7b2fba693c022db54f4ec0c37b4679e5c4ce362230b9feea328f',
  'lib/tracegrid/intake/qualification.ts':
    'fc7e11555e7f46cc694f7051e4a9afa327650c2827080084b062d18c72a49ae5',
  'lib/tracegrid/intake/description.ts':
    'b2be6dcb34f81f2db86fde250fcdc09a2e0f18119406bc791587d352e71df6ef',
  'lib/tracegrid/intake/ingestion-analysis.ts':
    'b3e0d667ecb4cc4b013408c7809d8642757f6a2b24f172c942a3b8dc551449b7',
  'lib/tracegrid/intake/suggestion-grounding.ts':
    'f9b8d40472b4989cf9b2890b009e91355a8e6affb15db9c00bf85f92e05b4461',
  'lib/tracegrid/intake/prefill.ts':
    '68a6dff1f788c25b352f60b6b825941cf4fc62b713b9d217356dd65b4492ba7b',
  'lib/tracegrid/intake/chat-prefill.ts':
    '07733d20a8b592bff4ca5b4775f33637028a42b41455655e24f7c014a1e3a0e8',
  'lib/tracegrid/intake/suggestion-completion.ts':
    '59d1e915c6590bf422955eecb9b851662ad9bc6fe6dbd61cef0b5d085784005f',
  'lib/tracegrid/intake/prefill-contracts.ts':
    '46b0dd9807e326aa7f32793a669cc1f6f58068d3b509f7997e8d22947bb2b7cf',
  'lib/tracegrid/intake/mission-anchor.ts':
    'b64090c2f3d48cf8872afa65dbfc16b2fd31b1e82576f63548efe2cfe0b6bf26',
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
  assert.match(source('lib/tracegrid/conductor/clients.ts'), /JSON\.stringify\(\{agent:context\.agent[\s\S]*payload/);
});
