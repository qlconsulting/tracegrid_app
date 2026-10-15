import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const POLICY = 'docs/governance/report-standard-lock.md';

// Frozen SHA-256 values. See docs/governance/report-standard-lock.md. Only repository owner Quintin can approve a
// change; the same commit updates the governed file, its value here and the approval ledger.
const GOVERNED_HASHES: Record<string, string> = {
  'lib/tracegrid/deliverables.ts': '3686112e1f614a8b018873e455f0572be9b9ccb7176d95dca5b5a64fe3abe306',
  'lib/tracegrid/deliverable-structure.ts': 'd3162ca3ad86d7ba2f265b59e53e30b8fe5523b8b6d9d29a5b1e45bcf15c24ff',
  'lib/tracegrid/deliverable-templates.ts': '7a594e1e45ab1e7e69d1d0e4b5804e6678d19bd47a5e9a387ca98defad73ad17',
  'lib/tracegrid/deliverable-export.ts': '2266681987d7589603e8d72ce00c9d3a498f6f4e705229274334de1b492a38b2',
  'lib/tracegrid/report-logo.ts': 'a1ccbae25be61af05666c5568cde9c5d9b2df663aed71986776552d2915c80ef',
  'lib/tracegrid/print-pdf.ts': '8486d1544577e38ad331e4b7983a34750a5da365865c01004d7e3f8a6463aad7',
  'app/api/reports/document/route.ts': 'e27c1203d8703800efbc5befef2dcd66e16d6897418759aa295ef8cc17bfe22b',
  'components/tracegrid/ReportDocument.tsx': 'b3dd833bcc47df18788690180fc9661b1dfa2197fdf082b44ae93819717d368d',
  'tests/tracegrid-deliverables.test.ts': '0283a42108530c7c2fd2cdd8e96ed05e44e39601f53e292f6b11f626793e0c99',
  'docs/governance/report-standard-lock.md': 'cba3f8509e3152b07428ecea162b607688cc95a0bb5aa892a60124d050663e21',
};

const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
const hash = (path: string) => createHash('sha256').update(readFileSync(join(REPO_ROOT, path))).digest('hex');
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('every governed TraceGrid Report Standard file matches its owner-approved SHA-256', () => {
  const drifted = Object.entries(GOVERNED_HASHES).filter(([path, expected]) => hash(path) !== expected).map(([path]) => path);
  assert.deepEqual(drifted, [], `The TraceGrid Report Standard changed without Quintin's recorded approval: ${drifted.join(', ')}. See ${POLICY}.`);
});

test('the lock document lists every governed file and records the owner approval', () => {
  const policy = read(POLICY);
  for (const path of Object.keys(GOVERNED_HASHES)) if (path !== POLICY) assert(policy.includes(`\`${path}\``), path);
  assert.match(policy, /\*\*Only repository owner Quintin can approve a change to it\.\*\*/);
  assert.match(policy, /explicit written approval/);
  assert.match(policy, /## Approval ledger\n\n- \d{4}-\d{2}-\d{2}\. Quintin: "/);
});

test('every report surface uses the standard and the guidance stays wired', () => {
  assert.match(read('components/tracegrid/MissionReport.tsx'), /<ReportDocument source=\{\{runId:run\.id\}\}/);
  assert.match(read('components/tracegrid/GeneratedBriefing.tsx'), /<ReportDocument source=\{\{ workspace: true \}\}/);
  for (const path of ['lib/tracegrid/conductor/qa-handoff.ts', 'lib/tracegrid/conductor/service.ts']) assert.match(read(path), /^import '\.\.\/deliverable-templates';$/m, path);
  assert.match(read('lib/tracegrid/intelligence-execution.ts'), /^import '\.\/deliverable-templates';$/m);
  assert.match(read('lib/tracegrid/intake/axiom.ts'), /reportStructure:deliverableIntent\(mission\.expectedDeliverable,/);
  for (const path of ['lib/tracegrid/deliverable-templates.ts', 'lib/tracegrid/deliverable-export.ts', 'lib/tracegrid/report-logo.ts']) assert.match(read(path), /^import 'server-only';$/m, path);
  assert.match(read('components/tracegrid/ReportDocument.tsx'), /attachShadow\(\{ mode: 'closed' \}\)/);
  assert.equal(existsSync(join(REPO_ROOT, 'components/tracegrid/FormattedReportSections.tsx')), false);
});

test('generated reports export as PDF only', () => {
  const viewer = read('components/tracegrid/ReportDocument.tsx');
  assert.match(viewer, />Download PDF</);
  assert.doesNotMatch(viewer, /Copy body text|createObjectURL|\.download\s*=/);
  assert.doesNotMatch(read('app/api/reports/document/route.ts'), /text: report\.text/);
  const iir = read('app/(analyst)/analyst/intelligence-report/IntelligenceReport.tsx');
  assert.match(iir, /printPdf\(plainPdfDocument\(IIR_TITLE/);
  assert.doesNotMatch(iir, /text\/plain|\.txt`/);
  const grid = read('components/tracegrid/grid/GridMediaStudio.tsx');
  assert.match(grid, /printPdf\(plainPdfDocument\(asset\.title/);
  assert.doesNotMatch(grid, /review\.txt/);
  assert.doesNotMatch(read('vendor/writing-studio/components/writing-report.tsx'), /Export self-contained HTML|downloadGovernedReport/);
  for (const path of ['vendor/writing-studio/lib/writing-report.ts', 'vendor/writing-studio/lib/governed-report.ts']) {
    const source = read(path);
    assert.match(source, /printPdf\(html, filename/, path);
    assert.doesNotMatch(source, /downloadDocumentWithArchive/, path);
  }
  assert.match(read('components/tracegrid/WorkspaceHistory.tsx'), /workspace:\{\.\.\.record\.workspace,briefing:null\}/);
});

test('owner review, agent rules and CI carry the lock', () => {
  const owners = read('.github/CODEOWNERS'), workflow = read('.github/workflows/governance-locks.yml');
  for (const path of [...Object.keys(GOVERNED_HASHES).filter(path => path !== POLICY), 'tests/tracegrid-report-standard-lock.test.ts']) assert.match(owners, new RegExp(`^/${escape(path)} @qlconsulting$`, 'm'), path);
  assert.match(owners, /^\/docs\/governance\/ @qlconsulting$/m);
  assert(workflow.includes('tests/tracegrid-report-standard-lock.test.ts'));
  for (const path of ['.cursor/rules/owner-governance-locks.mdc', 'teable.md', 'axiom-forge/teable.md']) assert(read(path).includes(POLICY), path);
  assert.match(JSON.parse(read('package.json')).scripts['test:report-standard-lock'], /tests\/tracegrid-report-standard-lock\.test\.ts/);
});
