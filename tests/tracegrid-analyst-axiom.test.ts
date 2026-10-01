import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createAnalystAxiomHandler } from '../lib/analyst-axiom';
import { type IdentitySource } from '../lib/tracegrid/runtime/contracts';
import { POST as originalPost } from '../vendor/axiom-forge/app/api/ai/route';

const platformIdentity: IdentitySource = { authenticate: async () => null };
const POST = createAnalystAxiomHandler({ authenticate: request => platformIdentity.authenticate(request), execute: originalPost });

const read = (path: string) => readFileSync(path, 'utf8');
const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

const brandingFiles = new Set([
  'app/axiom/App.jsx',
  'app/axiom/components/RightPanel.jsx',
  'app/axiom/components/PromptAnalysis.jsx',
  'app/axiom/components/PromptReverseEngineering.jsx',
  'app/axiom/components/agent/AgentReview.jsx',
  'app/axiom/components/prompt/PromptReview.jsx',
  'app/axiom/components/ui/AutoGenerateButton.jsx',
  'app/axiom/components/ui/ReportLogo.jsx',
  'app/axiom/utils/teableAi.js',
]);

test('the original app remains byte-identical after reversing only the approved wording and logo URL substitutions', () => {
  const manifest = JSON.parse(read('vendor/axiom-forge-source.json'));
  assert.equal(manifest.appId, 'appShWQa1KB8GTxHpE1');
  assert.equal(Object.keys(manifest.files).length, manifest.fileCount);
  assert.equal(manifest.fileCount, 153);
  for (const [path, digest] of Object.entries(manifest.files)) {
    const file = `vendor/axiom-forge/${path}`;
    if (brandingFiles.has(path)) {
      const source = read(file);
      assert.doesNotMatch(source, /Teable AI/);
      const original = source.replaceAll('Axiom Forge', 'Teable AI')
        .replaceAll('/axiomforge-logo-purple.png', '/axiomforge-report-logo.jpg');
      assert.equal(createHash('sha256').update(original).digest('hex'), digest, `A change beyond branding was made: ${path}`);
    } else {
      assert.equal(sha(file), digest, `Original Axiom Forge source changed: ${path}`);
    }
  }
  assert.equal(sha('public/axiomforge-report-logo.jpg'), manifest.files['public/axiomforge-report-logo.jpg']);
});

test('analyst entry has no mission workspace, execution, or externally hosted app dependency', () => {
  const entry = read('app/(analyst)/axiom-forge/page.tsx');
  assert.match(entry, /src="\/axiom-forge\/studio"/);
  assert.match(entry, /platformIdentity\.authenticate/);
  assert.match(entry, /clipboard-write/);
  assert.doesNotMatch(entry, /WorkspaceProvider|RuntimeRegistryProvider|runtimeCommand|createMission|https:\/\//);
  const studio = read('app/(analyst)/axiom-forge/studio/studio.tsx');
  assert.match(studio, /@\/vendor\/axiom-forge\/app\/axiom\/App/);
  assert.doesNotMatch(read('app/api/ai/route.ts'), /withConductor|runOrganicAxiom|runCognitive|createMission|dispatch/);
});

test('standalone AI rejects unauthenticated and worker requests before reading input or spending credits', async () => {
  const authenticate = platformIdentity.authenticate;
  const fetch = globalThis.fetch;
  let reads = 0;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('Unexpected provider call'); };
  const request = { json: async () => { reads++; return { action: 'analysis' }; } } as Request;
  try {
    platformIdentity.authenticate = async () => null;
    assert.equal((await POST(request)).status, 401);
    platformIdentity.authenticate = async () => ({ subject: 'worker', email: '', role: 'worker' });
    assert.equal((await POST(request)).status, 403);
    assert.equal(reads, 0);
    assert.equal(calls, 0);
  } finally {
    platformIdentity.authenticate = authenticate;
    globalThis.fetch = fetch;
  }
});

test('an ordinary signed-in analyst can call every original AI action without a mission', async () => {
  const authenticate = platformIdentity.authenticate;
  const fetch = globalThis.fetch;
  const base = process.env.TEABLE_AI_API_BASE_URL;
  const key = process.env.TEABLE_AI_API_KEY;
  const calls: { url: string; body?: Record<string, unknown> }[] = [];
  platformIdentity.authenticate = async () => ({ subject: 'analyst', email: 'analyst@example.test', role: 'user' });
  process.env.TEABLE_AI_API_BASE_URL = 'https://analyst-ai.example.test';
  process.env.TEABLE_AI_API_KEY = 'test-analyst-credit-key';
  globalThis.fetch = async (input, options) => {
    const url = String(input);
    assert.equal(new URL(url).host, 'analyst-ai.example.test');
    calls.push({ url, body: options?.body ? JSON.parse(String(options.body)) : undefined });
    if (url.endsWith('/models')) return Response.json({ models: [{ model: 'credit-model', isInstance: true }], defaults: { lg: 'credit-model' } });
    return Response.json({ content: [{ type: 'text', text: JSON.stringify({ preserved: 'upstream response' }) }] });
  };
  try {
    for (const body of [
      { action: 'section', mode: 'agent', section: 'mission', state: { identity: { region: 'Global/Multi-Regional', country: '' }, mission: { purpose: '' } } },
      { action: 'final', mode: 'prompt', state: { intent: { objective: 'Independent research' } } },
      { action: 'final', mode: 'agent', state: { identity: { region: 'Europe', country: '' } } },
      { action: 'analysis', promptText: 'Assess public reporting.', settings: { depth: 'Standard' } },
      { action: 'reverse', promptText: 'Write a structured research brief.', settings: { mode: 'Standard' } },
    ]) {
      const response = await POST(new Request('https://tracegrid.example.test/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      assert.deepEqual((await response.json()).data, { preserved: 'upstream response' });
    }
    const generationCalls = calls.filter(call => call.body);
    assert.equal(generationCalls.length, 5);
    assert.match(JSON.stringify(generationCalls[2].body), /Country is optional/);
    assert.doesNotMatch(JSON.stringify(calls), /missionId|workspaceSessionId|conductor|\/api\/missions/);
  } finally {
    platformIdentity.authenticate = authenticate;
    globalThis.fetch = fetch;
    if (base === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = base;
    if (key === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = key;
  }
});
