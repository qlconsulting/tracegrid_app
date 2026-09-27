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
    '7e8e3c203d4c7b2fba693c022db54f4ec0c37b4679e5c4ce362230b9feea328f',
  'lib/tracegrid/intake/qualification.ts':
    'bde4243306058081bc7c3e1320ff5ef7a289c0a17f8a199df229f032625ae2ec',
  'lib/tracegrid/intake/ingestion-analysis.ts':
    'b3e0d667ecb4cc4b013408c7809d8642757f6a2b24f172c942a3b8dc551449b7',
  'lib/tracegrid/intake/suggestion-grounding.ts':
    'f9b8d40472b4989cf9b2890b009e91355a8e6affb15db9c00bf85f92e05b4461',
  'lib/tracegrid/intake/prefill.ts':
    'c0a07d4e1dd473a8d709bcec1b46ef5ebb8090b133cc658c454fcdb7a99ce761',
  'lib/tracegrid/intake/chat-prefill.ts':
    '60155adcc866631a6d0a631b56d408759adeb31a181eb22ef4b0cc95a11fed93',
  'lib/tracegrid/intake/suggestion-completion.ts':
    '59d1e915c6590bf422955eecb9b851662ad9bc6fe6dbd61cef0b5d085784005f',
  'lib/tracegrid/intake/prefill-contracts.ts':
    'e7a048896320ba8c701ab565350708dca06ad493d0d3f061a2a68fa7dd1a707e',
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
