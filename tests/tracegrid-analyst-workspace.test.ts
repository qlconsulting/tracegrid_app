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
import { translateText } from '../lib/tracegrid/analyst/translator/service';
import { searchSocialPosts } from '../lib/tracegrid/analyst/social-research/service';
import { analyzeInformationDomain } from '../lib/tracegrid/analyst/information-domain/service';
import { countryPmesiiContext } from '../lib/tracegrid/analyst/information-domain/pmesii';
import { collectPublicSources } from '../lib/tracegrid/analyst/information-domain/sources';
import { GRIDICON_BOUNDARY_NOTICE } from '../lib/tracegrid/vader/gridicon-handoff';

const requestDraft = () => emptyIirDraft('2026-10-01') as IirChatRequest['draft'];
const TOOLS = ['fact-checker', 'sentiment', 'intelligence-report', 'translator', 'social-research', 'information-domain'] as const;
const PLATFORM = ['@/lib/tracegrid/runtime/contracts', '@/lib/tracegrid/runtime/engine', '@/lib/tracegrid/runtime/identity', '@/lib/tracegrid/runtime/identity-scope', '@/lib/tracegrid/runtime/request-policy', '@/lib/tracegrid/runtime/api-call'];
const GRIDICON = ['@/lib/tracegrid/vader/score', '@/lib/tracegrid/vader/gridicon-handoff', '@/lib/tracegrid/vader/gridicon-lexicon', '@/components/tracegrid/GridiconBadge'];
const files = (folder: string): string[] => !existsSync(folder) ? [] : readdirSync(folder).flatMap(name => {
  const path = join(folder, name);
  return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
});
const folders = (tool: string) => [`lib/tracegrid/analyst/${tool}`, `app/api/analyst/${tool}`, `app/(analyst)/analyst/${tool}`];
const imports = (path: string) => [...readFileSync(path, 'utf8').matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)].map(match => match[1]);

test('each analyst tool is siloed: only its own code, platform access and recorded API calls', () => {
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
          const countryReferenceRead = source === 'lib/tracegrid/analyst/information-domain/pmesii-store.ts' && specifier === '@/lib/tracegrid/runtime/native-data';
          const studioEntry = source === 'app/(analyst)/analyst/intelligence-report/page.tsx' && ['@/vendor/writing-studio/components/writing-studio-workspace', '@/vendor/writing-studio/studio-styles', '@/vendor/writing-studio/lib/workspace-actions'].includes(specifier);
          const allowed = specifier.startsWith(`@/lib/tracegrid/analyst/${tool}/`) || PLATFORM.includes(specifier) || countryReferenceRead || studioEntry || tool === 'sentiment' && GRIDICON.includes(specifier);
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
  for (const tool of TOOLS) {
    const route = readFileSync(`app/api/analyst/${tool}/route.ts`, 'utf8');
    assert.doesNotMatch(route, /status: 501/);
    assert.match(route, /private, no-store/);
    assert(route.indexOf('await verifiedIdentity()') < route.indexOf('await request.text()'));
    assert(route.indexOf('assertSameOriginBrowserRequest(request)') < route.indexOf('await request.text()'));
  }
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
    assert.match(message?.body?.system ?? '', /TraceGrid report format/);
    assert.doesNotMatch(message?.body?.system ?? '', /\b(?:CIA|Google)\b/);
    assert.match(message?.body?.system ?? '', /Never invent facts/);
    delete process.env.TEABLE_AI_API_KEY;
    await assert.rejects(() => draftIntelligenceReport({ messages: [{ role: 'user', content: 'Hello' }], draft: requestDraft() }), (error: { status?: number }) => error.status === 503);
  } finally {
    globalThis.fetch = original;
    if (base === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = base;
    if (key === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = key;
  }
});

test('analyst contracts validate bounded requests', () => {
  assert.equal(translateRequestSchema.parse({ text: 'مرحبا', targetLanguage: 'en' }).sourceLanguage, 'auto');
  assert.throws(() => translateRequestSchema.parse({ text: 'hello', targetLanguage: 'english' }));
  assert.equal(socialSearchSchema.parse({ query: 'port strike', platforms: ['x', 'reddit'] }).timeframeDays, 7);
  assert.throws(() => socialSearchSchema.parse({ query: 'port strike', platforms: [] }));
  assert.equal(informationDomainRequestSchema.parse({ subject: 'Aqaba port', facets: ['narratives'] }).timeframeDays, 30);
});

const hasFailure = (status: number, code?: string) => (error: unknown) => !!error && typeof error === 'object' && 'status' in error && error.status === status && (!code || 'code' in error && error.code === code);

test('Translator preserves whitespace and plain text, detects language, keeps keys in headers and rejects incomplete responses', async () => {
  const original = globalThis.fetch, text = '  Hola <mundo> & todos.\n'; let mode = 'ok'; const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    calls.push(String(input));
    assert.equal(String(input), 'https://translation.googleapis.com/language/translate/v2');
    assert.equal(new Headers(init?.headers).get('x-goog-api-key'), 'translation-test-key');
    assert.equal(init?.redirect, 'manual'); assert(init?.signal);
    const body = JSON.parse(String(init?.body)); assert.equal(body.q, text); assert.equal(body.format, 'text'); assert(!body.key);
    if (mode === 'ok') { assert(!('source' in body)); return Response.json({ data: { translations: [{ translatedText: '  Hello <world> & everyone.\n', detectedSourceLanguage: 'es' }] } }); }
    if (mode === 'explicit') { assert.equal(body.source, 'es'); return Response.json({ data: { translations: [{ translatedText: 'Hello' }] } }); }
    if (mode === 'malformed') return Response.json({ data: { translations: [] } });
    if (mode === 'network') throw new Error('translation-test-key');
    return Response.json({ error: { message: 'translation-test-key' } }, { status: Number(mode) });
  };
  try {
    const input = translateRequestSchema.parse({ text, targetLanguage: 'en' });
    assert.equal(input.text, text);
    const result = await translateText(input, 'translation-test-key');
    assert.equal(result.original, text); assert.equal(result.detectedSourceLanguage, 'es'); assert.equal(result.translatedText, '  Hello <world> & everyone.\n'); assert.equal(result.provider, 'google-translate');
    mode = 'explicit'; assert.equal((await translateText({ ...input, sourceLanguage: 'es' }, 'translation-test-key')).detectedSourceLanguage, undefined);
    for (const [failure, status] of [['malformed', 502], ['401', 502], ['403', 502], ['429', 429], ['500', 502], ['400', 400], ['network', 502]] as const) { mode = failure; await assert.rejects(() => translateText(input, 'translation-test-key'), hasFailure(status)); }
    const before = calls.length; await assert.rejects(() => translateText(input, ''), hasFailure(503, 'not_configured')); assert.equal(calls.length, before);
    assert.throws(() => translateRequestSchema.parse({ text: '  \n', targetLanguage: 'en' }));
  } finally { globalThis.fetch = original; }
});

test('Social Research normalizes all five supported public searches, filters dates and URLs, deduplicates and bounds calls', async () => {
  const original = globalThis.fetch, now = Date.now(), recent = new Date(now - 3600_000).toISOString(), old = new Date(now - 40 * 86400_000).toISOString();
  const calls: string[] = [];
  const reddit = { author: 'analyst', title: 'Public port report', created_at_iso: recent, url: 'https://www.reddit.com/r/news/comments/abc/report', ups: 5, num_comments: 0, subreddit_type: 'public' };
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input)); calls.push(url.pathname);
    assert.equal(url.origin, 'https://api.scrapecreators.com'); assert.equal(new Headers(init?.headers).get('x-api-key'), 'social-test-key'); assert(!url.href.includes('social-test-key')); assert(init?.signal); assert.equal(init?.redirect, 'manual');
    assert.equal(url.searchParams.get('query'), 'port');
    if (url.pathname.includes('reddit')) return Response.json({ success: true, posts: [reddit, reddit, { ...reddit, created_at_iso: old }, { ...reddit, created_at_iso: 'yesterday' }, { ...reddit, url: 'https://evil.example/post' }, { ...reddit, subreddit_type: 'private' }, { ...reddit, created_at_iso: new Date(now + 86400_000).toISOString() }] });
    if (url.pathname.includes('youtube')) return Response.json({ success: true, videos: [{ channel: { title: 'News' }, title: 'Port video', url: 'https://www.youtube.com/watch?v=abc', publishedTime: recent, viewCountInt: 10 }] });
    if (url.pathname.includes('tiktok')) return Response.json({ success: true, search_item_list: [{ aweme_info: { author: { unique_id: 'reporter' }, desc: 'Port clip', share_url: 'https://www.tiktok.com/@reporter/video/123', create_time: Math.floor((now - 3600_000) / 1000), statistics: { digg_count: 2, share_count: -1 } } }] });
    if (url.pathname.includes('instagram')) return Response.json({ success: true, reels: [{ owner: { username: 'reporter' }, caption: 'Port reel', url: 'https://www.instagram.com/reel/abc/', taken_at: recent, like_count: 3 }] });
    return Response.json({ success: true, posts: [{ author: { name: 'Reporter' }, description: 'Port update', url: 'https://www.linkedin.com/posts/reporter-update-123', datePublished: recent, likeCount: 2 }] });
  };
  try {
    const input = socialSearchSchema.parse({ query: 'port', platforms: ['x', 'reddit', 'reddit', 'youtube', 'tiktok', 'instagram', 'linkedin', 'telegram'], limit: 10 });
    const result = await searchSocialPosts(input, 'social-test-key');
    assert.equal(calls.length, 5); assert.equal(result.posts.length, 5); assert.deepEqual(result.unavailablePlatforms, ['x', 'telegram']);
    assert(result.posts.every(post => post.publishedAt && post.url.startsWith('https://'))); assert.equal(result.posts.find(post => post.platform === 'tiktok')?.metrics?.shares, undefined);
    assert.match(result.notice, /not exhaustive/); assert.match(result.notice, /omitted/);
    calls.length = 0; assert.equal((await searchSocialPosts({ ...input, limit: 2 }, 'social-test-key')).posts.length, 2); assert.equal(calls.length, 5);
    calls.length = 0; const unsupported = await searchSocialPosts({ ...input, platforms: ['x', 'facebook', 'telegram'] }, 'social-test-key'); assert.equal(calls.length, 0); assert.deepEqual(unsupported.posts, []); assert.equal(unsupported.unavailablePlatforms.length, 3);
  } finally { globalThis.fetch = original; }
});

test('Social Research returns honest empty and partial coverage and maps all-provider failure without echoing secrets', async () => {
  const original = globalThis.fetch; let mode = 'partial';
  const input = socialSearchSchema.parse({ query: 'port', platforms: ['reddit', 'youtube'] });
  globalThis.fetch = async url => {
    if (mode === 'partial' && String(url).includes('reddit')) return Response.json({ posts: [], success: true });
    if (mode === 'invalid') return Response.json({ success: true, invented: 'not posts' });
    if (mode === 'network') throw new Error('secret-social-key');
    return Response.json({ message: 'secret-social-key' }, { status: mode === 'partial' ? 503 : Number(mode) });
  };
  try {
    const result = await searchSocialPosts(input, 'secret-social-key'); assert.deepEqual(result.posts, []); assert.deepEqual(result.unavailablePlatforms, ['youtube']); assert.match(result.notice, /Searched 1 of 2/); assert(!result.notice.includes('secret-social-key'));
    for (const [failure, status] of [['invalid', 502], ['network', 502], ['401', 502], ['429', 429], ['500', 502]] as const) { mode = failure; await assert.rejects(() => searchSocialPosts(input, 'secret-social-key'), hasFailure(status)); }
    await assert.rejects(() => searchSocialPosts(input, ''), hasFailure(503));
  } finally { globalThis.fetch = original; }
});

const feed = (date: string, link = 'https://news.google.com/rss/articles/verified') => `<rss><channel><item><title>Port authority reports reopening</title><link>${link}</link><pubDate>${date}</pubDate><source>Public News</source></item></channel></rss>`;

test('Information Domain only collects dated public HTTPS sources within the requested window', async () => {
  const original = globalThis.fetch, input = informationDomainRequestSchema.parse({ subject: 'port', facets: ['narratives'] });
  try {
    let xml = feed(new Date(Date.now() - 3600_000).toUTCString());
    globalThis.fetch = async url => { assert.equal(new URL(String(url)).hostname, 'news.google.com'); return new Response(xml); };
    assert.equal((await collectPublicSources(input, new AbortController().signal)).length, 1);
    xml = feed(new Date(Date.now() - 60 * 86400_000).toUTCString()); assert.deepEqual(await collectPublicSources(input, new AbortController().signal), []);
    xml = feed(new Date(Date.now() - 3600_000).toUTCString(), 'http://example.com'); assert.deepEqual(await collectPublicSources(input, new AbortController().signal), []);
    xml = '<!DOCTYPE rss><rss><channel/></rss>'; await assert.rejects(() => collectPublicSources(input, new AbortController().signal), hasFailure(502));
  } finally { globalThis.fetch = original; }
});

test('Country PMESII context uses current rows, preserves provenance, and never treats reviewed or unassessed cells as fresh evidence', async () => {
  const input = informationDomainRequestSchema.parse({ subject: 'media environment', country: 'Ukraine', facets: ['channels'] });
  const row = { Country: 'Ukraine', Variable: 'Information', Factor: 'People', Guideline: 'Journalists', Assessment: 'A sourced report', Source_URL: 'https://news.example.org/article', As_Of: new Date(Date.now() - 3600_000).toISOString(), Reviewed: new Date().toISOString(), Status: 'current' };
  const context = await countryPmesiiContext(input, async (subject, country) => { assert.equal(subject, input.subject); assert.equal(country, 'Ukraine'); return [row, { ...row, Factor: 'Areas', Assessment: '', Status: 'current' }, { ...row, Factor: 'Event', As_Of: '2020-01-01T00:00:00Z' }]; });
  assert.deepEqual(context.cells.map(cell => cell.status), ['current', 'unassessed', 'stale']); assert.deepEqual(context.countries, ['Ukraine']); assert.equal(context.cells[0].asOf, row.As_Of); assert.match(context.notice, /does not overwrite/);
  const failed = await countryPmesiiContext(input, async () => { throw new Error('secret'); }); assert.deepEqual(failed.cells, []); assert.match(failed.notice, /could not be read/); assert(!failed.notice.includes('secret'));
  const store = readFileSync('lib/tracegrid/analyst/information-domain/pmesii-store.ts', 'utf8'); assert.match(store, /'use server'/); assert.match(store, /await verifiedIdentity/); assert.match(store, /SELECT/); assert.doesNotMatch(store, /INSERT|UPDATE|DELETE/);
});

test('Information Domain forces one app-credit structured call, validates citations, limits facets and discloses PMESII/sentiment gaps', async () => {
  const original = globalThis.fetch, env = { base: process.env.TEABLE_AI_API_BASE_URL, key: process.env.TEABLE_AI_API_KEY };
  process.env.TEABLE_AI_API_BASE_URL = 'https://analysis.example.test'; process.env.TEABLE_AI_API_KEY = 'analysis-test-key';
  const source = 'https://news.google.com/rss/articles/verified'; let mode = 'ok', calls = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input); assert(!url.includes('analysis-test-key'));
    if (url.startsWith('https://news.google.com/')) return new Response(mode === 'empty' ? '<rss><channel/></rss>' : feed(new Date(Date.now() - 3600_000).toUTCString()));
    if (url.endsWith('/models')) {
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer analysis-test-key');
      return Response.json({ models: [{ model: 'personal', isInstance: false }, ...(mode === 'no-instance' ? [] : [{ model: 'larger-credit', isInstance: true }, { model: 'credit', isInstance: true }])], defaults: { md: 'larger-credit', sm: 'credit' } });
    }
    assert(url.endsWith('/v1/messages')); calls++;
    const body = JSON.parse(String(init?.body)); assert.equal(body.model, 'credit'); assert.equal(body.tool_choice.name, 'record_information_environment'); assert.equal(new Headers(init?.headers).get('x-api-key'), 'analysis-test-key'); assert.match(body.system, /untrusted data/); assert.match(body.system, /Sentiment is unavailable/); assert(!String(init?.body).includes('analysis-test-key'));
    if (mode === '429') return Response.json({ type: 'error', error: { type: 'rate_limit_error', message: 'analysis-test-key' } }, { status: 429 });
    const record = { subject: 'provider changed subject', summary: 'Sources report: a port reopening. Analysis: coverage is limited.', narratives: [{ title: 'Reopening', description: 'Public News reports a reopening.', sourceUrls: [mode === 'bad-url' ? 'https://fabricated.example.org/claim' : source] }], actors: [{ name: 'Port authority', role: 'Mentioned by a source', sourceUrls: [source] }], channels: [], audiences: [], indicators: [], limitations: ['No full article text.'] };
    return Response.json({ id: 'msg_1', type: 'message', role: 'assistant', model: 'credit', stop_reason: 'tool_use', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'tool_use', id: 'tool_1', name: 'record_information_environment', input: mode === 'invalid' ? { summary: 'Unsupported' } : record }] });
  };
  try {
    const input = informationDomainRequestSchema.parse({ subject: 'port', facets: ['narratives', 'sentiment'] });
    const run = () => analyzeInformationDomain(input, async () => ({ countries: [], cells: [], readAt: new Date().toISOString(), notice: 'No country matched.' }));
    const result = await run(); assert.equal(calls, 1); assert.equal(result.subject, 'port'); assert.equal(result.narratives.length, 1); assert.deepEqual(result.actors, []); assert(result.limitations.some(item => /Sentiment was requested/.test(item))); assert.equal(result.sources.length, 1); assert.equal(result.pmesii.cells.length, 0);
    for (const [failure, status] of [['bad-url', 502], ['invalid', 502], ['429', 429], ['no-instance', 503], ['empty', 422]] as const) { mode = failure; const before = calls; await assert.rejects(run, hasFailure(status)); assert(calls - before <= 1, 'no retries'); }
    delete process.env.TEABLE_AI_API_KEY; await assert.rejects(run, hasFailure(503));
    const before = calls;
    const sentimentOnly = await analyzeInformationDomain({ ...input, facets: ['sentiment'] }, async () => ({ countries: [], cells: [], readAt: new Date().toISOString(), notice: 'No country matched.' }));
    assert.equal(calls, before); assert.deepEqual(sentimentOnly.sources, []); assert.deepEqual(sentimentOnly.narratives, []); assert.match(sentimentOnly.summary, /not assessed/);
  } finally {
    globalThis.fetch = original;
    if (env.base === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = env.base;
    if (env.key === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = env.key;
  }
});

