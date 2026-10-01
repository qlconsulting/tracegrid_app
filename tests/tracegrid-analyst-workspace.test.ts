import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { test } from 'node:test';
import { searchFactChecks } from '../lib/tracegrid/analyst/fact-checker/service';
import { analyzeSentiment } from '../lib/tracegrid/analyst/sentiment/service';
import { draftIntelligenceReport } from '../lib/tracegrid/analyst/intelligence-report/service';
import { applyIirUpdates, emptyIirDraft, iirMarkdown } from '../lib/tracegrid/analyst/intelligence-report/template';
import type { IirChatRequest } from '../lib/tracegrid/analyst/intelligence-report/contract';
import { translateRequestSchema } from '../lib/tracegrid/analyst/translator/contract';
import { socialSearchSchema } from '../lib/tracegrid/analyst/social-research/contract';
import { informationDomainRequestSchema } from '../lib/tracegrid/analyst/information-domain/contract';
import { GRIDICON_BOUNDARY_NOTICE } from '../lib/tracegrid/vader/gridicon-handoff';

const requestDraft = () => emptyIirDraft('2026-10-01') as IirChatRequest['draft'];
const TOOLS = ['fact-checker', 'sentiment', 'intelligence-report', 'translator', 'social-research', 'information-domain'] as const;
const PLATFORM = ['@/lib/tracegrid/runtime/contracts', '@/lib/tracegrid/runtime/engine', '@/lib/tracegrid/runtime/identity', '@/lib/tracegrid/runtime/identity-scope', '@/lib/tracegrid/runtime/request-policy'];
const GRIDICON = ['@/lib/tracegrid/vader/score', '@/lib/tracegrid/vader/gridicon-handoff', '@/lib/tracegrid/vader/gridicon-lexicon', '@/components/tracegrid/GridiconBadge'];
const files = (folder: string): string[] => !existsSync(folder) ? [] : readdirSync(folder).flatMap(name => {
  const path = join(folder, name);
  return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
});
const folders = (tool: string) => [`lib/tracegrid/analyst/${tool}`, `app/api/analyst/${tool}`, `app/(analyst)/analyst/${tool}`];
const imports = (path: string) => [...readFileSync(path, 'utf8').matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)].map(match => match[1]);

test('each analyst tool is siloed: no other tool, no mission workspace, only platform sign-in and its own code', () => {
  for (const tool of TOOLS) {
    const own = folders(tool);
    const sources = own.flatMap(files);
    assert(sources.length >= 3, `${tool} has a library, route and page`);
    for (const source of sources) {
      for (const specifier of imports(source)) {
        if (specifier.startsWith('.')) {
          const target = normalize(join(dirname(source), specifier));
          assert(own.some(folder => target.startsWith(folder)), `${source} reaches outside ${tool}: ${specifier}`);
        } else if (specifier.startsWith('@/')) {
          const allowed = specifier.startsWith(`@/lib/tracegrid/analyst/${tool}/`) || PLATFORM.includes(specifier) || tool === 'sentiment' && GRIDICON.includes(specifier);
          assert(allowed, `${relative('.', source)} imports ${specifier}`);
        }
      }
      assert.doesNotMatch(readFileSync(source, 'utf8'), /WorkspaceProvider|useWorkspace|missionCommand|runtimeCommand|durableStore/, source);
    }
  }
  const frame = readFileSync('app/(analyst)/analyst/layout.tsx', 'utf8');
  assert.match(frame, /verifiedIdentity\(\)/);
  assert.doesNotMatch(frame, /WorkspaceProvider|RuntimeRegistryProvider|bootstrap/);
});

test('Analyst Workspace lists every tool, and each has a page and an API route', () => {
  const sidebar = readFileSync('components/tracegrid/components/layout/Sidebar.jsx', 'utf8');
  const section = sidebar.slice(sidebar.indexOf("label: 'Analyst Workspace'"), sidebar.indexOf("label: 'Settings'"));
  for (const [tool, label] of [['fact-checker', 'Fact Checker'], ['sentiment', 'Sentiment Analysis'], ['intelligence-report', 'Intelligence Information Report'], ['translator', 'Translator'], ['social-research', 'Social Research'], ['information-domain', 'Information Domain Analysis']]) {
    assert(section.includes(`{ path: '/analyst/${tool}', label: '${label}'`), label);
    assert(existsSync(`app/(analyst)/analyst/${tool}/page.tsx`), `${tool} page`);
    assert(existsSync(`app/api/analyst/${tool}/route.ts`), `${tool} route`);
  }
  for (const tool of ['translator', 'social-research', 'information-domain']) assert.match(readFileSync(`app/api/analyst/${tool}/route.ts`, 'utf8'), /status: 501/);
});

test('Fact Checker sends the key only in its header and keeps only HTTPS reviews', async () => {
  const original = globalThis.fetch;
  let request: { url: string; headers: Headers } | undefined;
  globalThis.fetch = async (input, options) => {
    request = { url: String(input), headers: new Headers(options?.headers) };
    return Response.json({ claims: [
      { text: 'The bridge closed in 2024.', claimant: 'A post', claimReview: [{ publisher: { name: 'Checker', site: 'checker.example' }, url: 'https://checker.example/review', textualRating: 'False', reviewDate: '2025-01-02T00:00:00Z' }, { publisher: { name: 'Insecure' }, url: 'http://insecure.example/review', textualRating: 'True' }] },
      { text: 'A claim with no usable review.', claimReview: [{ url: 'javascript:alert(1)' }] },
    ] });
  };
  try {
    const result = await searchFactChecks({ query: 'bridge closed', languageCode: 'en' }, 'controlled-key');
    assert.equal(new URL(request!.url).origin + new URL(request!.url).pathname, 'https://factchecktools.googleapis.com/v1alpha1/claims:search');
    assert.equal(request!.headers.get('X-Goog-Api-Key'), 'controlled-key');
    assert(!request!.url.includes('controlled-key'));
    assert.deepEqual(result.claims.map(claim => [claim.text, claim.reviews.map(review => review.url)]), [['The bridge closed in 2024.', ['https://checker.example/review']]]);
    await assert.rejects(() => searchFactChecks({ query: 'bridge closed' }, ''), (error: { status?: number; code?: string }) => error.status === 503 && error.code === 'not_configured');
  } finally { globalThis.fetch = original; }
});

test('Sentiment Analysis scores the text and each sentence and attaches GRIDICON only through its handoff', () => {
  const result = analyzeSentiment({ text: 'The relief convoy arrived safely and residents were grateful. The shelling destroyed the hospital.', language: 'eng' });
  assert.equal(result.sentences.length, 2);
  assert(result.sentences[0].polarity.compound > 0.05);
  assert(result.sentences[1].polarity.compound < -0.05);
  assert.equal(result.gridicon?.boundary_notice, GRIDICON_BOUNDARY_NOTICE);
  assert.equal(result.gridicon?.english_regression_certified, true);
  assert.match(result.notice, /not evidence/);
});

test('the IIR draft keeps analyst edits, rejects invalid grades and renders the unclassified report format', () => {
  const draft = { ...emptyIirDraft('2026-10-01'), subject: 'Analyst subject' };
  const { draft: next, applied } = applyIirUpdates(draft, { subject: 'Assistant subject', country: 'Jordan', sourceReliability: 'Z', informationCredibility: '2', text: [' First paragraph. ', ''] }, new Set(['subject'] as const));
  assert.equal(next.subject, 'Analyst subject');
  assert.equal(next.country, 'Jordan');
  assert.equal(next.sourceReliability, '');
  assert.deepEqual(next.text, ['First paragraph.']);
  assert.deepEqual(applied.sort(), ['country', 'informationCredibility', 'text']);
  const report = iirMarkdown(next);
  assert.match(report, /^UNCLASSIFIED\n\nINTELLIGENCE INFORMATION REPORT\nTHIS IS UNEVALUATED INFORMATION/);
  assert.match(report, /TEXT:\n1\. First paragraph\./);
  assert.match(report, /UNCLASSIFIED$/);
});

test('the IIR assistant uses the app credit model, sends only the analyst conversation and validates its reply', async () => {
  const original = globalThis.fetch, base = process.env.TEABLE_AI_API_BASE_URL, key = process.env.TEABLE_AI_API_KEY;
  const calls: { url: string; body?: { model?: string; system?: string; messages?: unknown[]; tool_choice?: unknown } }[] = [];
  process.env.TEABLE_AI_API_BASE_URL = 'https://analyst-ai.example.test';
  process.env.TEABLE_AI_API_KEY = 'controlled-credit-key';
  globalThis.fetch = async (input, options) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, body: options?.body ? JSON.parse(String(options.body)) : undefined });
    if (url.endsWith('/models')) return Response.json({ models: [{ model: 'byok-model', isInstance: false }, { model: 'credit-model', isInstance: true }], defaults: { md: 'credit-model' } });
    return Response.json({ id: 'msg_1', type: 'message', role: 'assistant', model: 'credit-model', stop_reason: 'tool_use', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'tool_use', id: 'tool_1', name: 'propose_iir_update', input: { reply: 'I filled the subject and country.', updates: { subject: 'Port closure', country: 'Jordan' }, questions: ['When did it happen?'] } }] });
  };
  try {
    const reply = await draftIntelligenceReport({ messages: [{ role: 'user', content: 'The port in Aqaba, Jordan closed for repairs.' }], draft: requestDraft() });
    assert.deepEqual(reply.updates, { subject: 'Port closure', country: 'Jordan' });
    const message = calls.find(call => call.url.endsWith('/v1/messages'));
    assert.equal(message?.body?.model, 'credit-model');
    assert.deepEqual(message?.body?.messages, [{ role: 'user', content: 'The port in Aqaba, Jordan closed for repairs.' }]);
    assert.match(message?.body?.system ?? '', /classification line is fixed at UNCLASSIFIED/);
    assert.match(message?.body?.system ?? '', /Never invent facts/);
    delete process.env.TEABLE_AI_API_KEY;
    await assert.rejects(() => draftIntelligenceReport({ messages: [{ role: 'user', content: 'Hello' }], draft: requestDraft() }), (error: { status?: number }) => error.status === 503);
  } finally {
    globalThis.fetch = original;
    if (base === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = base;
    if (key === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = key;
  }
});

test('the template tools define the contracts their services will implement', () => {
  assert.equal(translateRequestSchema.parse({ text: 'مرحبا', targetLanguage: 'en' }).sourceLanguage, 'auto');
  assert.throws(() => translateRequestSchema.parse({ text: 'hello', targetLanguage: 'english' }));
  assert.equal(socialSearchSchema.parse({ query: 'port strike', platforms: ['x', 'reddit'] }).timeframeDays, 7);
  assert.throws(() => socialSearchSchema.parse({ query: 'port strike', platforms: [] }));
  assert.equal(informationDomainRequestSchema.parse({ subject: 'Aqaba port', facets: ['narratives'] }).timeframeDays, 30);
});
