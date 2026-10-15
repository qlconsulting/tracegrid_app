import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { RUN_PUBLICATION_HELD } from '../lib/tracegrid/governance/run-publication';

const read = (path: string) => readFileSync(path, 'utf8');

test('the owner development hold stays on until Quintin lifts it in the ledger', () => {
  assert.equal(RUN_PUBLICATION_HELD, true, 'Lifting the hold needs a written owner entry in docs/governance/run-publication-hold.md');
  const ledger = read('docs/governance/run-publication-hold.md');
  assert.match(ledger, /\*\*2026-10-03 — Quintin, development hold:\*\*/);
  assert.match(ledger, /do not create new tables in teable for runs unless I specify otherwise/);
});

test('staged contradictions are neither queued nor written while the hold is on', () => {
  const source = read('lib/tracegrid/intelligence/contradictions.ts');
  assert.match(source, /import \{ RUN_PUBLICATION_HELD \} from '\.\.\/governance\/run-publication';/);
  assert.match(source, /if \(!RUN_PUBLICATION_HELD && [^\n]*keepAlive\(enqueueContradiction\(row\)\)/);
  assert.match(source, /export async function writeStagedContradiction\(row: OperationalContradiction\) \{\n\s+if \(RUN_PUBLICATION_HELD\) return;/);
});

test('Information Domain Analysis STIX observations are neither queued nor written while the hold is on', () => {
  const source = read('lib/tracegrid/intelligence/stix-learning.ts');
  assert.match(source, /import \{ RUN_PUBLICATION_HELD \} from '\.\.\/governance\/run-publication';/);
  // The first statement of each entry point is the hold.
  assert.match(source, /export function queueInformationDomainLearning\([^)]*\): void \{\n(?:\s*\/\/[^\n]*\n)*\s+if \(RUN_PUBLICATION_HELD\) return;/);
  assert.match(source, /export async function writeStixObservations\([^)]*\) \{\n\s+if \(RUN_PUBLICATION_HELD\) return;/);
  // The drain reaches this table only through that writer, and TraceGrid never creates the table.
  assert.match(read('lib/tracegrid/intelligence/deferred-teable.ts'), /if \(job\.kind === 'stix'\) \{\n\s+const \{ writeStixObservations \} = await import\('\.\/stix-learning'\);/);
  assert.doesNotMatch(source, /method: 'POST'/);
  const ledger = read('docs/governance/run-publication-hold.md');
  assert.match(ledger, /\*\*2026-10-15 — Quintin, Information Domain Analysis learning:\*\*/);
  assert.match(ledger, /It does not lift the hold: the hold is on/);
});

test('the hold switch is a constant with no environment, flag or override path', () => {
  const source = read('lib/tracegrid/governance/run-publication.ts');
  assert.match(source, /^export const RUN_PUBLICATION_HELD = true;$/m);
  assert.equal(/process\.env|Netlify\.env|export (?:function|let)/.test(source), false);
});
