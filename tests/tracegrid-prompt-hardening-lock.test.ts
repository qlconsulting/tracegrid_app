import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const POLICY = 'docs/governance/prompt-hardening-lock.md';

// Frozen SHA-256 values. See docs/governance/prompt-hardening-lock.md. Only repository owner Quintin can approve a
// change; the same commit updates the governed file, its value here and the approval ledger.
const GOVERNED_HASHES: Record<string, string> = {
  'lib/tracegrid/governance/output-leak-guard.ts': '72f86ef5cdf74cea8487ef7535922c3afc83df03954bfce89d13d6930d2118d0',
  'tests/tracegrid-output-leak-guard.test.ts': 'c38ef8edd2f78a3b8d1e0ab052db819950bf1b21286573b7e84d06204a22be73',
  'docs/governance/prompt-hardening-lock.md': '26cef7b88b8cce31f26d037882a9b2f0dc0d86379c64e70610058d805d87ca39',
  'scripts/publish-cloudflare-pages.mjs': '462e89bd38cab4160128e6ab7e5435cf999ea9594b9b6af6157b66aa19fe9a36',
};

const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
const hash = (path: string) => createHash('sha256').update(readFileSync(join(REPO_ROOT, path))).digest('hex');

test('every governed prompt-hardening file matches its owner-approved SHA-256', () => {
  const drifted = Object.entries(GOVERNED_HASHES).filter(([path, expected]) => hash(path) !== expected).map(([path]) => path);
  assert.deepEqual(drifted, [], `The output leak-guard changed without Quintin's recorded approval: ${drifted.join(', ')}. See ${POLICY}.`);
});

test('the leak-guard is called on intake generation and mission answers', () => {
  const ai = read('lib/tracegrid/ai.ts');
  const questions = read('lib/tracegrid/conductor/question-client.ts');
  assert.match(ai, /import \{ assertNoFoundationLeak, protectedFoundationShingles \} from '\.\/governance\/output-leak-guard'/);
  assert.match(ai, /assertNoFoundationLeak\(result, leakShingles\)/);
  assert.match(questions, /import \{ assertNoFoundationLeak, protectedFoundationShingles \} from '\.\.\/governance\/output-leak-guard'/);
  assert.match(questions, /assertNoFoundationLeak\(answer, protectedFoundationShingles\(record\.foundationVersion\?\?'1'\)\)/);
  assert.doesNotMatch(questions, /foundationPackage/);
});

test('the lock document records the owner approval and the agent rules name it', () => {
  const policy = read(POLICY);
  assert.match(policy, /\*\*Only repository owner Quintin can approve a change to this guard\.\*\*/);
  assert.match(policy, /Quintin directed Cursor to apply Code 01/);
  assert.match(policy, /Quintin — in-session approval, 14 Oct 2026/);
  const publish = read('scripts/publish-cloudflare-pages.mjs');
  const gate = publish.indexOf('enforceGovernanceLocks()');
  const deploy = publish.indexOf("[wrangler, 'deploy'");
  assert(gate > 0 && deploy > gate, 'the lock gate runs before wrangler deploy');
  assert.match(publish, /process\.exit\(1\)/);
  assert.match(publish, /test:prompt-hardening-lock/);
  assert.match(read('.cursor/rules/owner-governance-locks.mdc'), /prompt-hardening-lock\.test\.ts/);
  assert.match(read('.github/workflows/governance-locks.yml'), /tests\/tracegrid-prompt-hardening-lock\.test\.ts/);
  assert.match(read('.github/workflows/governance-locks.yml'), /tests\/tracegrid-output-leak-guard\.test\.ts/);
});
