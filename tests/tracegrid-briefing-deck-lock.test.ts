import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const POLICY = 'docs/governance/briefing-deck-lock.md';

// Frozen SHA-256 values. See docs/governance/briefing-deck-lock.md. Only repository owner Quintin can approve a
// change; the same commit updates the governed file, its value here and the approval ledger.
const GOVERNED_HASHES: Record<string, string> = {
  'lib/tracegrid/briefing-deck/assets.ts': '9c1778da395689470afa0703bde21089e83c2f16974921427ecc75d26a9e96d4',
  'lib/tracegrid/briefing-deck/spec.ts': '6f09607ea047867cb15f9eb9c4cb2ae3c887e22fdeb4fbb00babd76d5dbc6535',
  'lib/tracegrid/briefing-deck/measure.ts': 'c96dccef7f6a3a7d46acc2c072915fb98fb046b2afa1a70981b7dddb80c2fa07',
  'lib/tracegrid/briefing-deck/theme.ts': '555b93d0e28abbcc3249e5c184d81cac0a541ed5f3b9bf2646232bd3fec06f67',
  'lib/tracegrid/briefing-deck/blocks.ts': 'e4dffff8a3a0472d74de20ee21b8b51055fb30cc5162eb1bd60b83673f761b88',
  'lib/tracegrid/briefing-deck/render.ts': '1edf11f9268fd9ad9ca9d2f7fde332a5b830911c346ebdc16656f9b0c0280b71',
  'lib/tracegrid/briefing-deck/issue.ts': 'b4657e6556cebf406c6a2820769dd9762db4bc6ab526c6df6e2ef403fd62ff2b',
  'scripts/generate-briefing-deck-assets.py': '7108a49ab5533dc63feca44615ac72be9330b30b0ca5a88731dae5864884f294',
  'tests/tracegrid-briefing-deck.test.ts': '1a8747e422914b12f879f4b3a63b44b0ed7b718e66751bda350e638b2b3a2137',
  'docs/governance/briefing-deck-lock.md': 'b77ee0e880f6a322ea3e155d9a318635dade290080e8a5412ec36ea4005a5b2b',
};

const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
const hash = (path: string) => createHash('sha256').update(readFileSync(join(REPO_ROOT, path))).digest('hex');
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TEMPLATE = readdirSync(join(REPO_ROOT, 'lib/tracegrid/briefing-deck')).filter(name => name.endsWith('.ts')).map(name => `lib/tracegrid/briefing-deck/${name}`);

test('every governed briefing deck file matches its owner-approved SHA-256', () => {
  const drifted = Object.entries(GOVERNED_HASHES).filter(([path, expected]) => hash(path) !== expected).map(([path]) => path);
  assert.deepEqual(drifted, [], `The TraceGrid briefing deck template changed without Quintin's recorded approval: ${drifted.join(', ')}. See ${POLICY}.`);
});

test('the template is exactly the governed files, plus the flags it vets', () => {
  assert.deepEqual(TEMPLATE.sort(), [...Object.keys(GOVERNED_HASHES).filter(path => path.startsWith('lib/tracegrid/briefing-deck/')), 'lib/tracegrid/briefing-deck/flags.ts'].sort());
  for (const path of TEMPLATE) assert.match(read(path), /^(?:\/\/[^\n]*\n)*import 'server-only';/, `${path} stays on the server`);
});

test('the lock document lists every governed file and records the owner approval', () => {
  const policy = read(POLICY);
  for (const path of Object.keys(GOVERNED_HASHES)) if (path !== POLICY) assert(policy.includes(`\`${path}\``), path);
  assert.match(policy, /\*\*Only repository owner Quintin can approve a change to it\.\*\*/);
  assert.match(policy, /explicit written approval/);
  assert.match(policy, /## Approval ledger\n\n- \d{4}-\d{2}-\d{2}\. Quintin: "/);
  assert(policy.includes('Only I should be able to alter the template similarily to the pdf'));
});

test('the locked design: one globe position, the logo, the slogan, CUI purple, no designation block, no gold', () => {
  const theme = read('lib/tracegrid/briefing-deck/theme.ts');
  assert.match(theme, /export const GLOBE = \{ x: 1018, y: 378, r: 244, fade: 0\.16 \} as const;/);
  assert.match(theme, /cui: '#502b85'/);
  assert.match(theme, /deep: '#2e1065', brand: '#7429c6'/);
  assert.match(theme, /class="abs tagline">OBSERVE\. ANALYZE\. UNDERSTAND\.</, 'title page');
  assert.match(theme, /class="abs foot-motto">OBSERVE\. ANALYZE\. UNDERSTAND\.</, 'every footer');
  assert.match(theme, /Overall marking of this brief is/);
  for (const path of TEMPLATE) {
    const source = read(path);
    assert.doesNotMatch(source, /Controlled by|CUI Category|Dissemination Control/, `${path}: the designation block stays removed`);
    assert.doesNotMatch(source.toLowerCase(), /#ffbf3c|#ffc000|#ffd700|#d4af37|#fbbf24/, `${path}: no gold`);
  }
});

test('decks leave TraceGrid only through the single issuing path, checked, on the deck page', () => {
  const issue = read('lib/tracegrid/briefing-deck/issue.ts'), render = read('lib/tracegrid/briefing-deck/render.ts');
  assert.match(issue, /await issueReportPdf\(\{ document: html, filename: deckFilename\(deck\), documentId, [\s\S]*?page: DECK_PAGE \}, options\.surface/);
  assert.match(render, /const deck = withoutImages\(parseDeck\(input\)\);/);
  assert.match(render, /return svg && SAFE_FLAG\.test\(svg\) \? svg : undefined;/);
  assert.match(read('lib/tracegrid/briefing-deck/spec.ts'), /src: z\.string\(\)\.max\(4_000_000\)\.regex\(\/\^data:image/);
  assert.match(read('lib/tracegrid/briefing-deck/theme.ts'), /export const DECK_PAGE: PageSize = \{ widthMm: \(SLIDE\.width \* 25\.4\) \/ 96, heightMm: \(\(SLIDE\.height \+ SLIDE\.strip\) \* 25\.4\) \/ 96 \};/);
});

test('owner review, agent rules and CI carry the lock', () => {
  const owners = read('.github/CODEOWNERS'), workflow = read('.github/workflows/governance-locks.yml');
  for (const path of [...Object.keys(GOVERNED_HASHES).filter(path => path !== POLICY), 'tests/tracegrid-briefing-deck-lock.test.ts']) assert.match(owners, new RegExp(`^/${escape(path)} @qlconsulting$`, 'm'), path);
  assert.match(owners, /^\/docs\/governance\/ @qlconsulting$/m);
  for (const path of ['tests/tracegrid-briefing-deck-lock.test.ts', 'tests/tracegrid-briefing-deck.test.ts']) assert(workflow.includes(path), path);
  for (const path of ['.cursor/rules/owner-governance-locks.mdc', 'teable.md', 'axiom-forge/teable.md']) assert(read(path).includes(POLICY), path);
  assert.match(JSON.parse(read('package.json')).scripts['test:briefing-deck-lock'], /tests\/tracegrid-briefing-deck-lock\.test\.ts tests\/tracegrid-briefing-deck\.test\.ts/);
});
