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
    '0eaa7d7180fbea994ae1ee5d5008c20db6eb48fefaba2e335639ee38aba40213',
  'lib/tracegrid/intake/unsupported-claims.ts':
    '6b59c5c8da87329e47968e0bf9932b3b1ae8c088582752c8a30213373da68c82',
  'lib/tracegrid/intake/intake-gates.ts':
    'a184d56aca5fae0d5727e92933230d7a76542356514874c99e806ba3afefd0c7',
  'lib/tracegrid/intake/qualification.ts':
    'ad7875f0c530e5b463ebb8dae5b270c91c547732b7d7aa33df2c05fb0f85ad3f',
  'lib/tracegrid/intake/ingestion-analysis.ts':
    'f544f7a0100be4025b8590edfb35197d096d973fd7033bcd66cf0c8c7ee80b99',
  'lib/tracegrid/intake/suggestion-grounding.ts':
    'f9b8d40472b4989cf9b2890b009e91355a8e6affb15db9c00bf85f92e05b4461',
  'lib/tracegrid/intake/prefill.ts':
    '8f84746ab084378fc0119270f1c8ed74dbcdcf29c7d834104e4f6a67d705a6e6',
  'lib/tracegrid/intake/chat-prefill.ts':
    '92ca3431416b19c2d9d1dd57b5d1872e3f0277c3c634e938cb2c8b90c731ebb5',
  'lib/tracegrid/intake/suggestion-completion.ts':
    '59d1e915c6590bf422955eecb9b851662ad9bc6fe6dbd61cef0b5d085784005f',
  'lib/tracegrid/intake/prefill-contracts.ts':
    'e7a048896320ba8c701ab565350708dca06ad493d0d3f061a2a68fa7dd1a707e',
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
