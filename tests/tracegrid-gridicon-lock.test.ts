import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Frozen hashes.  See docs/governance/gridicon-lock.md.  Any edit to a governed
// file changes its SHA-256 and this test fails.  Bumping a hash here requires
// explicit owner approval per the same document.  The one exception is
// automation/gridicon-weekly.mjs, which may bump the lexicon JSON hash inside
// this file when it auto-promotes; every other bump is owner-approved.
const GOVERNED_HASHES: Record<string, string> = {
  'src/localization_sandbox/gridicon_production_lexicon.json':
    '7f6448e33d054b7dcd41657d7072a644adc63ed0038208399c7ece01c4b4d5ba',
  'lib/tracegrid/vader/gridicon-lexicon.ts':
    '0977375e18c8ff64775baf1fc47d38a9bdb9e21efcf35aa25699260d84af0093',
  'lib/tracegrid/vader/gridicon-score.ts':
    '570901f86fbd66e04de72d198fa8323841fbd60d7c498baccc0dc32d8656e6d3',
  'lib/tracegrid/vader/gridicon-handoff.ts':
    '7400229dd2d2e50532d60631a288306828bb55d0d4cc1176d04a9262d97cd68e',
  'lib/tracegrid/vader/gridicon-deliverables.ts':
    'e6e53f66db7aa7cf56523fce191d2f289357111ff06e4245a94af8420c0b2e6b',
  'components/tracegrid/GridiconBadge.tsx':
    '3bb9282999c6158815c4dbe92bc5228661b2682f6af78bc881ec371601677837',
  'automation/gridicon-weekly.mjs':
    '9ea8bef5283bf5652b448ead0e428a380344a30f2cf3fe4b3fdb5783bf96bd12',
  'docs/governance/gridicon-lock.md':
    'f8d22e64498224f3690efac633344d034635220067e1f9975930e7528963ba89',
  'tests/tracegrid-gridicon-behavior.test.ts':
    'dcaa0616466e7ee5070825d137ef362c79ae6508b73b51d80f8f5b5ad244ba82',
};

function hashFile(relPath: string): string {
  return createHash('sha256').update(readFileSync(join(REPO_ROOT, relPath))).digest('hex');
}

test('GRIDICON governed files are hash-locked', () => {
  const drifted: string[] = [];
  for (const [relPath, expected] of Object.entries(GOVERNED_HASHES)) {
    const actual = hashFile(relPath);
    if (actual !== expected) {
      drifted.push(`  ${relPath}\n    expected sha256:${expected}\n    actual   sha256:${actual}`);
    }
  }
  if (drifted.length > 0) {
    assert.fail(
      'GRIDICON governance lock violated. The following files drifted from their frozen SHA-256:\n' +
        drifted.join('\n') +
        '\n\nUpdating a governed file requires explicit owner approval and a matching hash update ' +
        'in this test file. See docs/governance/gridicon-lock.md.',
    );
  }
});

test('GRIDICON lock document exists and lists every governed file', () => {
  const doc = readFileSync(join(REPO_ROOT, 'docs/governance/gridicon-lock.md'), 'utf-8');
  for (const relPath of Object.keys(GOVERNED_HASHES)) {
    assert.ok(doc.includes(relPath), `governance doc must list ${relPath}`);
  }
  assert.ok(doc.includes('explicit written approval'), 'governance doc must require explicit written approval');
  assert.ok(doc.includes('automation/gridicon-weekly.mjs'), 'weekly script must be governed');
});
