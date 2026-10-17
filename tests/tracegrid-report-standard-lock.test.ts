import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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
  'lib/tracegrid/deliverable-export.ts': 'ffdbd3b65f0c577269140d34f4b6d7e391dae50d5ed75201c98ff17e21bb349f',
  'lib/tracegrid/report-logo.ts': 'a1ccbae25be61af05666c5568cde9c5d9b2df663aed71986776552d2915c80ef',
  'lib/tracegrid/report-pdf.ts': '01f3c3c55615f91e5dc6d8df69adb95abc8f86f69237455db03605e594ad0580',
  'lib/tracegrid/pdf-protection.ts': '3594c68538c2698e5e26b59e9517e59ec9b4b870609de7ce7dcd2dba0b69055d',
  'lib/tracegrid/report-compose.ts': '5365dd48754de11138736512a7c48123535de99018c1e6be58158d002b202854',
  'lib/tracegrid/report-file.ts': '66a036d2f3cf4e3d2c9fdba3be2b9205e7caf9ad152a20cc18efe4e2094f69e4',
  'app/api/reports/document/route.ts': '6f4af71ee3c2098afe02c742c1438e1e6b73d6d9815c83fbcf5f22e6bb960378',
  'app/api/reports/pdf/route.ts': '0799585e3a1c54b3a1077ca9ea72c6002675b4104ad2b46ee5a78da919cc77e0',
  'components/tracegrid/ReportDocument.tsx': 'fe95c658546a6cbac939f5a227775f7072c23502418436b56765429d4613c5a9',
  'tests/tracegrid-deliverables.test.ts': '1245c4393afc9924dfe88e0a7d4ab57ba6c609477172c15f1a307bc246d547a0',
  'docs/governance/report-standard-lock.md': '6962b86ab9ee8b198350146eac5a26058fb26b5f62c2967b945ede76b19c7db8',
};

const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
const hash = (path: string) => createHash('sha256').update(readFileSync(join(REPO_ROOT, path))).digest('hex');
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Every source file under the given folders. */
function sources(...folders: string[]): string[] {
  const found: string[] = [];
  const walk = (folder: string) => {
    for (const entry of readdirSync(join(REPO_ROOT, folder), { withFileTypes: true })) {
      const path = `${folder}/${entry.name}`;
      if (entry.isDirectory()) { if (entry.name !== 'node_modules') walk(path); }
      else if (/\.(?:[cm]?[jt]sx?)$/.test(entry.name)) found.push(path);
    }
  };
  for (const folder of folders) walk(folder);
  return found;
}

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
  assert.match(read('app/(analyst)/analyst/information-domain/InformationDomain.tsx'), /<ReportDocument source=\{\{ pdf: result\.report \}\}/);
  assert.match(read('app/(analyst)/analyst/entity-search/EntitySearch.tsx'), /<ReportDocument source=\{\{ pdf: result\.report \}\}/);
  assert.match(read('app/(analyst)/analyst/social-research/SocialResearch.tsx'), /<ReportDocument source=\{\{ pdf: result\.report \}\}/);
  for (const path of ['lib/tracegrid/conductor/qa-handoff.ts', 'lib/tracegrid/conductor/service.ts']) assert.match(read(path), /^import '\.\.\/deliverable-templates';$/m, path);
  assert.match(read('lib/tracegrid/intelligence-execution.ts'), /^import '\.\/deliverable-templates';$/m);
  assert.match(read('lib/tracegrid/intake/axiom.ts'), /reportStructure:deliverableIntent\(mission\.expectedDeliverable,/);
  for (const path of ['lib/tracegrid/deliverable-templates.ts', 'lib/tracegrid/deliverable-export.ts', 'lib/tracegrid/report-logo.ts', 'lib/tracegrid/report-pdf.ts', 'lib/tracegrid/pdf-protection.ts', 'lib/tracegrid/report-compose.ts']) assert.match(read(path), /^import 'server-only';$/m, path);
  assert.equal(existsSync(join(REPO_ROOT, 'components/tracegrid/FormattedReportSections.tsx')), false);
});

test('every TraceGrid document is issued on the server as a protected PDF', () => {
  // The viewer shows the issued PDF and nothing else: no markup, no shadow root, no text export.
  const viewer = read('components/tracegrid/ReportDocument.tsx');
  assert.match(viewer, />Download PDF</);
  assert.match(viewer, /requestReportPdf\(`\/api\/reports\/document\?\$\{query\}`/);
  assert.match(viewer, /<iframe src=\{url\}/);
  const markup = /innerHTML|InnerHTML|insertAdjacentHTML|srcdoc|srcDoc|attachShadow/;
  assert.doesNotMatch(viewer, markup);
  assert.doesNotMatch(viewer, /Copy body text/);
  const files = read('lib/tracegrid/report-file.ts');
  assert.match(files, /startsWith\('application\/pdf'\)/);
  assert.doesNotMatch(files, markup);
  assert.doesNotMatch(files, /text\/html|\.print\(/);

  // Printed by Browser Run (recorded first), protected, then fingerprinted before release; unrecorded means not issued.
  const issuing = read('lib/tracegrid/report-pdf.ts');
  assert.match(issuing, /withApiCoordination\('cloudflare-browser-run', 'report-pdf',/);
  assert.match(issuing, /await protectPdf\(printed, \{/);
  assert.match(issuing, /(?:const|let) document = printable\(/, 'printing allows no active content');
  assert.match(issuing, /await registry\.create\(FINGERPRINT_TABLE, \{ fingerprint,/);
  assert.match(issuing, /if \(!recorded\.ok\) throw/);
  const documents = read('app/api/reports/document/route.ts');
  assert.match(documents, /new Response\(pdf\.pdf, \{ headers: pdfHeaders\(pdf\) \}\)/);
  assert.doesNotMatch(documents, /html: report\.html|text: report\.text|Response\.json\(\s*(?:report|rendered|\{\s*(?:html|text|report)\b)/);
  const composed = read('app/api/reports/pdf/route.ts');
  assert.match(composed, /issueReportPdf\(\{ \.\.\.composedDocument\(input\),/);
  assert.match(composed, /new Response\(pdf\.pdf, \{ headers: pdfHeaders\(pdf\) \}\)/);

  // Documents composed from what the browser holds are laid out and issued on the server.
  const grid = read('components/tracegrid/grid/GridMediaStudio.tsx');
  assert.match(grid, /composeReportPdf\(\{ kind: 'grid-media-review'/);
  assert.doesNotMatch(grid, /review\.txt/);
  const studio = read('vendor/writing-studio/components/writing-report.tsx');
  assert.match(studio, /composeReportPdf\(\{ kind: "writing-studio", report: preview \}\)/);
  assert.doesNotMatch(studio, /Export self-contained HTML|downloadGovernedReport|DocumentPrintLayout|window\.print/);
  for (const path of ['vendor/writing-studio/lib/writing-report.ts', 'vendor/writing-studio/lib/governed-report.ts']) {
    const source = read(path);
    assert.match(source, /composeReportPdf\(\{ kind: "writing-studio", report: input \}\)/, path);
    assert.doesNotMatch(source, /downloadDocumentWithArchive/, path);
  }
  assert.match(read('vendor/writing-studio/lib/customjs-pdf.ts'), /issueReportPdf\(\{ document: writingStudioPrint\(html\),/);
  // Information Domain Analysis streams its outcome only: the issued PDF and a run summary.
  assert.match(read('app/api/analyst/information-domain/route.ts'), /analyzeInformationDomain\(input, \{ emit, signal, issuedBy: actor\.subject \}\)\.then\(outcomeOf\)/);
  // Entity Search streams its outcome only, the same server-issued way.
  assert.match(read('app/api/analyst/entity-search/route.ts'), /analyzeEntitySearch\(input, \{ emit, signal, issuedBy: actor\.subject \}\)\.then\(outcomeOf\)/);
  // Social Research streams its outcome only, the same server-issued way, under a surface of its own.
  assert.match(read('app/api/analyst/social-research/route.ts'), /analyzeSocialResearch\(input, \{ emit, signal, issuedBy: actor\.subject \}\)\.then\(outcomeOf\)/);
  assert.match(read('lib/tracegrid/analyst/social-research/service.ts'), /issueReportPdf\(document, SOCIAL_RESEARCH_SURFACE, \{ signal \}\)/);

  // No browser print path remains, and anyone can verify a document.
  assert.equal(existsSync(join(REPO_ROOT, 'lib/tracegrid/print-pdf.ts')), false);
  for (const path of sources('app', 'components', 'lib', 'vendor')) assert.doesNotMatch(read(path), /\bprintPdf\(|tracegrid\/print-pdf|plainPdfDocument\(/, path);
  const proxy = read('proxy.ts');
  for (const path of ['/verify', '/api/reports/verify']) assert(proxy.includes(`"${path}"`), path);
  assert.match(read('app/api/reports/verify/route.ts'), /await verifyReportPdf\(/);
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
