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
import { AREA_LIMITS, CLAIM_LIMITS, DEPTH_LIMITS, expertScope, informationDomainRequestSchema, splitEntries, type InformationDomainOutcome, type ProgressEvent } from '../lib/tracegrid/analyst/information-domain/contract';
import { translateText } from '../lib/tracegrid/analyst/translator/service';
import { searchSocialPosts } from '../lib/tracegrid/analyst/social-research/service';
import { analyzeInformationDomain } from '../lib/tracegrid/analyst/information-domain/service';
import { autoMatchText, countryPmesiiContext, doctrinalReferences, longestMatches } from '../lib/tracegrid/analyst/information-domain/pmesii';
import { collectPublicSources, editionsFor, matchesSource } from '../lib/tracegrid/analyst/information-domain/sources';
import { expertAgentState, prepareExpertAgent } from '../lib/tracegrid/analyst/information-domain/expert';
import { ARTICLE_CHARS, articleText, cleanArticle, collectFromConduits, conduitsFor, dateOf, itemsFrom, merge, readPage, scrapeItem, searchWeb, socialAccounts } from '../lib/tracegrid/analyst/information-domain/collectors';
import { MAX_READS, basisFor, cutRead, cutSearch, normalizeQuery, planWork } from '../lib/tracegrid/analyst/information-domain/rounds';
import { streamRun } from '../lib/tracegrid/analyst/information-domain/stream';
import { assessSentiment, isEnglish } from '../lib/tracegrid/analyst/information-domain/sentiment';
import { citeReferences, citeSources, countryReferences, sourceIdsIn, stripLinks } from '../lib/tracegrid/analyst/information-domain/service';
import { GRIDICON_BOUNDARY_NOTICE } from '../lib/tracegrid/vader/gridicon-handoff';
import type { ReportDocumentInput } from '../lib/tracegrid/report-pdf';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';

const requestDraft = () => emptyIirDraft('2026-10-01') as IirChatRequest['draft'];
const TOOLS = ['fact-checker', 'sentiment', 'intelligence-report', 'translator', 'social-research', 'information-domain', 'entity-search'] as const;
const PLATFORM = ['@/lib/tracegrid/runtime/contracts', '@/lib/tracegrid/runtime/engine', '@/lib/tracegrid/runtime/identity', '@/lib/tracegrid/runtime/identity-scope', '@/lib/tracegrid/runtime/request-policy', '@/lib/tracegrid/runtime/api-call'];
const GRIDICON = ['@/lib/tracegrid/vader/score', '@/lib/tracegrid/vader/gridicon-handoff', '@/lib/tracegrid/vader/gridicon-lexicon', '@/components/tracegrid/GridiconBadge'];
const files = (folder: string): string[] => !existsSync(folder) ? [] : readdirSync(folder).flatMap(name => {
  const path = join(folder, name).split('\\').join('/');
  return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
});
const folders = (tool: string) => [`lib/tracegrid/analyst/${tool}`, `app/api/analyst/${tool}`, `app/(analyst)/analyst/${tool}`];
const imports = (path: string) => [...readFileSync(path, 'utf8').matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)].map(match => match[1]);

/** The routes that apply an owner-only daily cap through the runtime store: Information Domain Analysis and Entity Search. */
const DAILY_CAP_ROUTES = ['app/api/analyst/information-domain/route.ts', 'app/api/analyst/entity-search/route.ts'];
test('each analyst tool is siloed: only its own code, platform access and recorded API calls', () => {
  for (const tool of TOOLS) {
    const own = folders(tool);
    const sources = own.flatMap(files);
    assert(sources.length >= 3, `${tool} has a library, route and page`);
    for (const source of sources) {
      for (const specifier of imports(source)) {
        if (specifier.startsWith('.')) {
          const target = normalize(join(dirname(source), specifier)).split('\\').join('/');
          assert(own.some(folder => target.startsWith(folder)), `${source} reaches outside ${tool}: ${specifier}`);
        } else if (specifier.startsWith('@/')) {
          // Owner request, 2026-10-14: the analyst also reads the Doctrinal Reference Directory, read-only, matched by GENC country code.
          const countryReferenceRead = source === 'lib/tracegrid/analyst/information-domain/pmesii-store.ts' && ['@/lib/tracegrid/runtime/native-data', '@/lib/tracegrid/intelligence/country-codes'].includes(specifier);
          // Owner request, 2026-10-14: Information Domain Analysis has Axiom Forge build its expert analyst for each run, through the organic agent generator only.
          // Owner approval, 2026-10-15: Entity Search builds its expert analyst the same way, through the organic agent generator only.
          const expertAgent = ['lib/tracegrid/analyst/information-domain/expert.ts', 'lib/tracegrid/analyst/entity-search/expert.ts'].includes(source) && specifier === '@/lib/tracegrid/conductor/axiom-organic';
          // Owner request, 2026-10-14: it collects through the Browser Collector and Signal Monitor base reads a mission uses, in the same order.
          // Owner approval, 2026-10-15: Entity Search collects through the same Browser Collector and Signal Monitor bases.
          const collectorBase = ['lib/tracegrid/analyst/information-domain/collectors.ts', 'lib/tracegrid/analyst/entity-search/collectors.ts'].includes(source) && ['@/lib/tracegrid/agents/public-page-initial', '@/lib/tracegrid/agents/signal-monitor-base', '@/lib/tracegrid/provider-catalog'].includes(specifier);
          const studioEntry = source === 'app/(analyst)/analyst/intelligence-report/page.tsx' && ['@/vendor/writing-studio/components/writing-studio-workspace', '@/vendor/writing-studio/studio-styles', '@/vendor/writing-studio/lib/workspace-actions'].includes(specifier);
          // Owner approval, 2026-10-14: Information Domain Analysis measures sentiment with GRIDICON through its sanctioned
          // handoff entry point (sentiment.ts); the report presents the measurements.
          // Owner approval, 2026-10-15: Entity Search measures sentiment with GRIDICON through the same sanctioned handoff.
          const domainSentiment = ['lib/tracegrid/analyst/information-domain/sentiment.ts', 'lib/tracegrid/analyst/entity-search/sentiment.ts'].includes(source) && ['@/lib/tracegrid/vader/gridicon-handoff', '@/lib/tracegrid/vader/gridicon-lexicon'].includes(specifier);
          // Owner approval, 2026-10-14: every TraceGrid document is issued as a protected PDF in the TraceGrid Report Standard.
          // The IDA lays its report out with the locked renderer and issues it on the server; analyst pages show and save
          // only the server's PDF, through the standard viewer and export path.
          const reportStandard = (source === 'lib/tracegrid/analyst/information-domain/report.ts' && ['@/lib/tracegrid/deliverable-export', '@/lib/tracegrid/deliverables'].includes(specifier))
            || (source === 'lib/tracegrid/analyst/information-domain/service.ts' && ['@/lib/tracegrid/deliverable-export', '@/lib/tracegrid/report-pdf'].includes(specifier))
            || (source === 'app/(analyst)/analyst/information-domain/InformationDomain.tsx' && specifier === '@/components/tracegrid/ReportDocument')
            || (source === 'app/(analyst)/analyst/intelligence-report/IntelligenceReport.tsx' && specifier === '@/lib/tracegrid/report-file')
            // Owner approval, 2026-10-15: Entity Search lays its report out with the locked renderer and shows the server's PDF.
            || (source === 'lib/tracegrid/analyst/entity-search/report.ts' && ['@/lib/tracegrid/deliverable-export', '@/lib/tracegrid/deliverables'].includes(specifier))
            || (source === 'lib/tracegrid/analyst/entity-search/service.ts' && ['@/lib/tracegrid/deliverable-export', '@/lib/tracegrid/report-pdf'].includes(specifier))
            || (source === 'app/(analyst)/analyst/entity-search/EntitySearch.tsx' && specifier === '@/components/tracegrid/ReportDocument');
          // Owner request, 2026-10-15: every TraceGrid report can be emailed, and an Information Domain Analysis can run on
          // TraceGrid's servers and email its report when complete. The tools reach email delivery only through these modules.
          const reportDelivery = (['app/(analyst)/analyst/information-domain/InformationDomain.tsx', 'app/(analyst)/analyst/intelligence-report/IntelligenceReport.tsx'].includes(source) && specifier === '@/components/tracegrid/EmailReport')
            || (['app/(analyst)/analyst/information-domain/InformationDomain.tsx', 'app/(analyst)/analyst/information-domain/run-store.ts'].includes(source) && specifier === '@/lib/tracegrid/report-delivery/contract')
            || (source === 'lib/tracegrid/analyst/information-domain/delivery.ts' && ['@/lib/tracegrid/report-pdf', '@/lib/tracegrid/report-delivery/contract', '@/lib/tracegrid/report-delivery/email', '@/lib/tracegrid/report-delivery/runner'].includes(specifier))
            // Owner approval, 2026-10-15: Entity Search reaches email delivery through the same modules.
            || (source === 'app/(analyst)/analyst/entity-search/EntitySearch.tsx' && specifier === '@/components/tracegrid/EmailReport')
            || (['app/(analyst)/analyst/entity-search/EntitySearch.tsx', 'app/(analyst)/analyst/entity-search/run-store.ts'].includes(source) && specifier === '@/lib/tracegrid/report-delivery/contract')
            || (source === 'lib/tracegrid/analyst/entity-search/delivery.ts' && ['@/lib/tracegrid/report-pdf', '@/lib/tracegrid/report-delivery/contract', '@/lib/tracegrid/report-delivery/email', '@/lib/tracegrid/report-delivery/runner'].includes(specifier));
          // Owner approval, 2026-10-15: the owner-only daily cap (docs/governance/usage-limits-lock.md) is applied in the
          // Information Domain route through the runtime store; the route reaches the store for that and nothing else.
          const dailyCap = DAILY_CAP_ROUTES.includes(source) && specifier === '@/lib/tracegrid/runtime/bootstrap'
            && (readFileSync(source, 'utf8').match(/^import .* from '@\/lib\/tracegrid\/runtime\/bootstrap';$/gm) ?? []).join() === "import { durableStore } from '@/lib/tracegrid/runtime/bootstrap';";
          const allowed = specifier.startsWith(`@/lib/tracegrid/analyst/${tool}/`) || PLATFORM.includes(specifier) || countryReferenceRead || expertAgent || collectorBase || studioEntry || domainSentiment || reportStandard || reportDelivery || dailyCap || tool === 'sentiment' && GRIDICON.includes(specifier);
          assert(allowed, `${relative('.', source)} imports ${specifier}`);
        }
      }
      const text = readFileSync(source, 'utf8');
      assert.doesNotMatch(DAILY_CAP_ROUTES.includes(source) ? text.replace("import { durableStore } from '@/lib/tracegrid/runtime/bootstrap';", '').replace(/durableStore\.(?:reserve|settle)(?:InformationDomain|EntitySearch)Run\(/g, '') : text, /WorkspaceProvider|useWorkspace|missionCommand|runtimeCommand|durableStore/, source);
    }
  }
  const frame = readFileSync('app/(analyst)/analyst/layout.tsx', 'utf8');
  assert.match(frame, /verifiedIdentity\(\)/);
  assert.doesNotMatch(frame, /WorkspaceProvider|RuntimeRegistryProvider|bootstrap/);
});

test('Analyst Workspace lists every tool, and each has a page and an API route', () => {
  const sidebar = readFileSync('components/tracegrid/components/layout/Sidebar.jsx', 'utf8');
  const section = sidebar.slice(sidebar.indexOf("label: 'Analyst Workspace'"), sidebar.indexOf("label: 'Settings'"));
  for (const [tool, label] of [['fact-checker', 'Fact Checker'], ['sentiment', 'Sentiment Analysis'], ['intelligence-report', 'Intelligence Information Report'], ['translator', 'Translator'], ['social-research', 'Social Research'], ['information-domain', 'Information Domain Analysis'], ['entity-search', 'Entity Search']]) {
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
  assert.equal(informationDomainRequestSchema.parse(idaRequest()).timeframeDays, 30);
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

const idaRequest = (overrides: Record<string, unknown> = {}) => ({ subject: 'port', country: 'Jordan', purpose: 'Assess the port reopening for a partner engagement.', decisionType: 'engagement-planning', recipient: 'commander', depth: 'standard', languages: ['English'], actors: { mode: 'discover', names: [] }, audiences: { mode: 'discover', names: [] }, sources: { mode: 'open', include: [], exclude: [] }, facets: ['narratives'], ...overrides });
const feed = (date: string, link = 'https://news.google.com/rss/articles/verified', publisher = '<source url="https://publicnews.example.org">Public News</source>') => `<rss><channel><item><title>Port authority reports reopening</title><link>${link}</link><pubDate>${date}</pubDate>${publisher}</item></channel></rss>`;

test('Information Domain requires every intake answer and defines the expert at the most specific place given', () => {
  assert.throws(() => informationDomainRequestSchema.parse(idaRequest({ country: undefined })), /region, a country or a locality/);
  for (const missing of ['purpose', 'decisionType', 'recipient', 'depth', 'actors', 'audiences', 'sources']) assert.throws(() => informationDomainRequestSchema.parse(idaRequest({ [missing]: undefined })), (error: unknown) => !!error && typeof error === 'object' && 'issues' in error && (error as { issues: { path: unknown[] }[] }).issues.some(issue => issue.path[0] === missing), missing);
  // Languages are optional (owner request, 2026-10-14): left out, the analyst reads the languages used at its threshold.
  const noLanguages = informationDomainRequestSchema.parse(idaRequest({ languages: undefined })); assert.deepEqual(noLanguages.languages, []);
  assert.deepEqual(informationDomainRequestSchema.parse(idaRequest({ languages: [] })).languages, []);
  assert.match(expertAgentState(noLanguages, expertScope(noLanguages)!).identity.additionalContext, /Reads the languages used in Jordan\./);
  assert.throws(() => informationDomainRequestSchema.parse(idaRequest({ languages: ['x'] })));
  assert.throws(() => informationDomainRequestSchema.parse(idaRequest({ actors: { mode: 'named', names: [] } })), /Name at least one actor/);
  assert.throws(() => informationDomainRequestSchema.parse(idaRequest({ sources: { mode: 'restricted', include: [], exclude: [] } })), /Name at least one source/);
  assert.equal(informationDomainRequestSchema.parse(idaRequest({ region: '  ', country: 'Laos' })).region, undefined);
  // A locality requires the country it is in (owner decision, 2026-10-14).
  assert.throws(() => informationDomainRequestSchema.parse(idaRequest({ country: undefined, region: 'Middle East', locality: 'Aqaba' })), /country the locality is in/);
  assert.equal(informationDomainRequestSchema.parse(idaRequest({ locality: 'Aqaba' })).locality, 'Aqaba');
  assert.deepEqual(expertScope({ region: 'Southeast Asia' }), { level: 'region', focus: 'Southeast Asia', within: [], label: 'Regional expert: Southeast Asia' });
  assert.deepEqual(expertScope({ region: 'Southeast Asia', country: 'Laos' }), { level: 'country', focus: 'Laos', within: ['Southeast Asia'], label: 'Country expert: Laos' });
  assert.deepEqual(expertScope({ region: 'Southeast Asia', country: 'Laos', locality: 'Luang Prabang Province' }), { level: 'locality', focus: 'Luang Prabang Province', within: ['Laos', 'Southeast Asia'], label: 'Locality expert: Luang Prabang Province, Laos' });
  assert.equal(expertScope({ locality: 'Gaziantep' })?.label, 'Locality expert: Gaziantep');
  assert.equal(expertScope({}), null);
});

test('Information Domain asks Axiom Forge for an expert at that threshold and discloses a local fallback', async () => {
  const request = informationDomainRequestSchema.parse(idaRequest({ region: 'Southeast Asia', country: 'Laos', locality: 'Luang Prabang Province', languages: ['Lao', 'Thai'], actors: { mode: 'named', names: ['PRC'] }, facets: ['narratives', 'channels', 'recommendations'] }));
  const scope = expertScope(request)!, state = expertAgentState(request, scope);
  assert.match(state.identity.additionalContext, /Expertise threshold: Locality expert: Luang Prabang Province, Laos\. Expert on Luang Prabang Province within Laos, Southeast Asia/);
  assert.match(state.identity.additionalContext, /Do not broaden or narrow this threshold/);
  assert.equal(state.mission.purpose, request.purpose); assert.match(state.mission.deliverableSpecifics, /Recommendations:/); assert.match(state.mission.deliverableSpecifics, /reception factors/); assert.doesNotMatch(state.mission.deliverableSpecifics, /Audiences:/);
  assert.match(state.capabilities.strengthAreas, /Actors of interest: PRC\. Audiences of interest: to be discovered/); assert.match(state.capabilities.exclusions, /no deception of the public, impersonation/);
  const calls: unknown[][] = [];
  const agent = await prepareExpertAgent(request, new AbortController().signal, (async (...args: unknown[]) => { calls.push(args); return { data: { system: '[AGENT SYSTEM ARCHITECTURE] Locality expert on Luang Prabang.', doctrine: '[AGENT BEHAVIORAL DOCTRINE] Separate reporting from analysis.', spec: '[AGENT SPECIFICATION SUMMARY] Locality.' }, model: 'credit' }; }) as never);
  assert.equal(calls.length, 1); assert.deepEqual(calls[0].slice(0, 2), ['final', 'agent']); assert.equal((calls[0][2] as typeof state).identity.region, 'Southeast Asia'); assert.equal((calls[0][3] as { maxTokens: number }).maxTokens, 3200);
  assert.equal(agent.generator, 'axiom-forge'); assert.equal(agent.model, 'credit'); assert.equal(agent.scope.level, 'locality'); assert.match(agent.notice, /Axiom Forge built/);
  const fallback = await prepareExpertAgent(request, new AbortController().signal, (async () => { throw new Error('Agent preparation returned an incomplete result. No automatic retry was made.'); }) as never);
  assert.equal(fallback.generator, 'tracegrid-local'); assert.match(fallback.notice, /did not complete \(Agent preparation returned an incomplete result/); assert.match(fallback.system, /Locality expert: Luang Prabang Province, Laos/); assert.match(fallback.doctrine, /no deception of the public/);
  const aborted = new AbortController(); aborted.abort();
  await assert.rejects(() => prepareExpertAgent(request, aborted.signal, (async () => { throw new Error('stopped'); }) as never));
});

test('Information Domain searches language editions and honors named and excluded sources', async () => {
  assert.deepEqual(editionsFor(['Lao', 'Thai', 'English']).editions.map(edition => edition.label), ['English', 'Thai']); assert.deepEqual(editionsFor(['Lao', 'Thai']).unsupported, ['Lao']);
  assert.deepEqual(editionsFor(['fr', 'Portuguese (Brazil)', 'zh-CN', 'Russian']).editions.map(edition => edition.label), ['English', 'French', 'Portuguese']);
  assert.deepEqual(editionsFor(['fr', 'Portuguese (Brazil)', 'zh-CN', 'Russian']).unsupported, ['zh-CN', 'Russian']);
  assert.deepEqual(editionsFor(['UK English', 'Simplified Chinese', 'Bahasa Melayu']).editions.map(edition => edition.label), ['English', 'Chinese']); assert.deepEqual(editionsFor(['UK English', 'Simplified Chinese', 'Bahasa Melayu']).unsupported, ['Bahasa Melayu']);
  assert(!matchesSource('RT', 'Fort Worth Star-Telegram', '')); assert(!matchesSource('AP', 'The Japan Times', '')); assert(matchesSource('AP', 'AP News', '')); assert(matchesSource('U.S. News', 'U.S. News & World Report', ''));
  assert(matchesSource('publicnews.example.org', 'Public News', 'https://www.publicnews.example.org')); assert(matchesSource('public news', 'Public News', '')); assert(!matchesSource('other.org', 'Public News', 'https://publicnews.example.org'));
  const original = globalThis.fetch, seen: string[] = [];
  try {
    globalThis.fetch = async url => { const address = new URL(String(url)); seen.push(address.searchParams.get('ceid')!); assert.match(address.searchParams.get('q')!, /^port Jordan .*when:30d$/); return new Response(feed(new Date(Date.now() - 3600_000).toUTCString(), `https://news.google.com/rss/articles/${address.searchParams.get('ceid')}`)); };
    const both = await collectPublicSources(informationDomainRequestSchema.parse(idaRequest({ languages: ['Arabic', 'English'] })), new AbortController().signal);
    assert.deepEqual(seen.sort(), ['EG:ar', 'US:en']); assert.equal(both.sources.length, 2); assert.deepEqual(both.coverage.editions, ['English', 'Arabic']);
    assert.deepEqual((await collectPublicSources(informationDomainRequestSchema.parse(idaRequest({ sources: { mode: 'open', include: [], exclude: ['publicnews.example.org'] } })), new AbortController().signal)).sources, []);
    assert.equal((await collectPublicSources(informationDomainRequestSchema.parse(idaRequest({ sources: { mode: 'restricted', include: ['Public News'], exclude: [] } })), new AbortController().signal)).sources.length, 1);
    let query = ''; const record = globalThis.fetch; globalThis.fetch = async url => { query = new URL(String(url)).searchParams.get('q')!; return new Response(feed(new Date(Date.now() - 3600_000).toUTCString())); };
    assert.equal((await collectPublicSources(informationDomainRequestSchema.parse(idaRequest({ sources: { mode: 'restricted', include: ['https://www.publicnews.example.org/', 'other.org'], exclude: [] } })), new AbortController().signal)).sources.length, 1);
    assert.equal(query, 'port Jordan (site:publicnews.example.org OR site:other.org) when:30d'); globalThis.fetch = record;
    assert.deepEqual((await collectPublicSources(informationDomainRequestSchema.parse(idaRequest({ sources: { mode: 'restricted', include: ['other.org'], exclude: [] } })), new AbortController().signal)).sources, []);
    globalThis.fetch = async url => new URL(String(url)).searchParams.get('ceid') === 'US:en' ? new Response(feed(new Date(Date.now() - 3600_000).toUTCString())) : new Response('down', { status: 503 });
    const partial = await collectPublicSources(informationDomainRequestSchema.parse(idaRequest({ languages: ['Arabic'] })), new AbortController().signal);
    assert.equal(partial.sources.length, 1); assert.deepEqual(partial.coverage.failedEditions, ['Arabic']);
  } finally { globalThis.fetch = original; }
});

test('Information Domain only collects dated public HTTPS sources within the requested window', async () => {
  const original = globalThis.fetch, input = informationDomainRequestSchema.parse(idaRequest());
  try {
    let xml = feed(new Date(Date.now() - 3600_000).toUTCString());
    globalThis.fetch = async url => { assert.equal(new URL(String(url)).hostname, 'news.google.com'); return new Response(xml); };
    assert.equal((await collectPublicSources(input, new AbortController().signal)).sources.length, 1);
    xml = feed(new Date(Date.now() - 60 * 86400_000).toUTCString()); assert.deepEqual((await collectPublicSources(input, new AbortController().signal)).sources, []);
    xml = feed(new Date(Date.now() - 3600_000).toUTCString(), 'http://example.com'); assert.deepEqual((await collectPublicSources(input, new AbortController().signal)).sources, []);
    xml = '<!DOCTYPE rss><rss><channel/></rss>'; const failed = await collectPublicSources(input, new AbortController().signal); assert.deepEqual(failed.sources, []); assert.deepEqual(failed.coverage.failedEditions, ['English']);
  } finally { globalThis.fetch = original; }
});

test('Country PMESII context uses current rows, preserves provenance, and never treats reviewed or unassessed cells as fresh evidence', async () => {
  const input = informationDomainRequestSchema.parse(idaRequest({ subject: 'media environment', country: 'Ukraine', facets: ['channels'] }));
  const row = { Country: 'Ukraine', Variable: 'Information', Factor: 'People', Guideline: 'Journalists', Assessment: 'A sourced report', Source_URL: 'https://news.example.org/article', As_Of: new Date(Date.now() - 3600_000).toISOString(), Reviewed: new Date().toISOString(), Status: 'current' };
  const context = await countryPmesiiContext(input, async (subject, country) => { assert.equal(subject, input.subject); assert.equal(country, 'Ukraine'); return [row, { ...row, Factor: 'Areas', Assessment: '', Status: 'current' }, { ...row, Factor: 'Event', As_Of: '2020-01-01T00:00:00Z' }]; });
  assert.deepEqual(context.cells.map(cell => cell.status), ['current', 'unassessed', 'stale']); assert.deepEqual(context.countries, ['Ukraine']); assert.equal(context.cells[0].asOf, row.As_Of); assert.match(context.notice, /does not change it/); assert.doesNotMatch(context.notice, /Teable|running table/);
  // Without a Country, the subject and region are matched. Ambiguous names are held back and a name inside a longer match is not loaded.
  const georgia = await countryPmesiiContext(informationDomainRequestSchema.parse(idaRequest({ subject: 'Georgia election narratives', country: undefined, region: 'Caucasus' })), async (subject, country) => { assert.equal(subject, '0 election narratives caucasus'); assert.equal(country, undefined); return [{ ...row, Country: 'Georgia' }]; });
  assert.deepEqual(georgia.cells, []); assert.match(georgia.notice, /“Georgia” can refer to more than one place or thing, so no Country PMESII reference was loaded automatically/);
  let reads = 0; const held = await countryPmesiiContext(informationDomainRequestSchema.parse(idaRequest({ subject: 'Jordan', country: undefined, region: 'Chad' })), async () => { reads++; return []; });
  assert.equal(reads, 0); assert.match(held.notice, /“Jordan”, “Chad” can each refer/);
  assert.deepEqual(autoMatchText({ subject: 'North Georgia Korea', region: undefined }), { text: 'north 0 korea', held: ['Georgia'] });
  const sudan = await countryPmesiiContext(informationDomainRequestSchema.parse(idaRequest({ subject: 'South Sudan ceasefire', country: undefined, region: 'East Africa' })), async () => [{ ...row, Country: 'South Sudan' }, { ...row, Country: 'Sudan' }]);
  assert.deepEqual(sudan.countries, ['South Sudan']); assert.match(sudan.notice, /loaded for South Sudan;/);
  assert.deepEqual([...longestMatches('Sudan and South Sudan border talks', ['Sudan', 'South Sudan'])].sort(), ['south sudan', 'sudan']);
  const laos = await countryPmesiiContext(informationDomainRequestSchema.parse(idaRequest({ subject: 'PRC influence in Laos and Jordan', country: undefined, region: 'Asia' })), async () => [{ ...row, Country: 'Laos' }]);
  assert.deepEqual(laos.countries, ['Laos']); assert.match(laos.notice, /“Jordan” can refer to more than one place or thing and was not matched; set Country/);
  const failed = await countryPmesiiContext(input, async () => { throw new Error('secret'); }); assert.deepEqual(failed.cells, []); assert.match(failed.notice, /could not be read/); assert(!failed.notice.includes('secret'));
  const store = readFileSync('lib/tracegrid/analyst/information-domain/pmesii-store.ts', 'utf8'); assert.match(store, /'use server'/); assert.match(store, /await verifiedIdentity/); assert.match(store, /SELECT/); assert.doesNotMatch(store, /INSERT|UPDATE|DELETE/);
});

/** Issues the report without Browser Run or NoCodeBackend, keeping what it was given so tests can read the rendered report. */
const issuedReports: ReportDocumentInput[] = [];
const fakeIssue = async (input: ReportDocumentInput) => { issuedReports.push(input); return { pdf: new Uint8Array(new TextEncoder().encode('%PDF-1.7 test')), filename: `${input.filename}.pdf`, documentId: input.documentId, title: input.title, fingerprint: 'f'.repeat(64), signed: false }; };
/** structuredCall streams the forced tool call (messages.stream().finalMessage()), so the app-credit model replies with SSE. */
const sseResponse = (events: Array<[string, unknown]>) => new Response(events.map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const toolReply = (name: string, input: unknown) => sseResponse([
  ['message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'credit', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } }],
  ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tool_1', name, input: {} } }],
  ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } }],
  ['content_block_stop', { type: 'content_block_stop', index: 0 }],
  ['message_delta', { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 1 } }],
  ['message_stop', { type: 'message_stop' }],
]);
/** A streamed tool call cut off at its length limit (stop_reason max_tokens). */
const cutOffReply = (name: string, input: unknown) => sseResponse([
  ['message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'credit', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } }],
  ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tool_1', name, input: {} } }],
  ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } }],
  ['content_block_stop', { type: 'content_block_stop', index: 0 }],
  ['message_delta', { type: 'message_delta', delta: { stop_reason: 'max_tokens', stop_sequence: null }, usage: { output_tokens: 13000 } }],
  ['message_stop', { type: 'message_stop' }],
]);
const ARTICLE = 'The port authority said the terminal reopened on Monday after crane repairs. '.repeat(12);
const unreadable = async (_url: string, _signal: AbortSignal, round: number) => ({ text: null, readBy: null, calls: [{ conduit: 'browser-collector' as const, provider: 'rtrvr', operation: '/scrape', outcome: 'failed' as const, returned: 0, kept: 0, purpose: 'reading' as const, round }] });
const readable = async (_url: string, _signal: AbortSignal, round: number) => ({ text: ARTICLE, readBy: 'rtrvr', calls: [{ conduit: 'browser-collector' as const, provider: 'rtrvr', operation: '/scrape', outcome: 'collected' as const, returned: 1, kept: 1, purpose: 'reading' as const, round }] });
const noReferences = async () => ({ references: [], notice: '' });
/** Collected pages are unreadable; the verification result is read, so a check can rest on its full text. */
const readSurveyOnly = async (url: string, signal: AbortSignal, round: number) => url.includes('survey.example.org') ? readable(url, signal, round) : unreadable(url, signal, round);
const idaAgent = async (request: Parameters<typeof prepareExpertAgent>[0]) => ({ scope: expertScope(request)!, generator: 'axiom-forge' as const, model: 'credit', system: '[AGENT SYSTEM ARCHITECTURE] Country expert: Jordan.', doctrine: '[AGENT BEHAVIORAL DOCTRINE]', spec: '[AGENT SPECIFICATION SUMMARY]', notice: "Axiom Forge built this run's analyst. Country expert: Jordan.", generatedAt: new Date().toISOString() });
const noPmesii = async () => ({ countries: [], cells: [], readAt: new Date().toISOString(), notice: 'No country matched.' });
const oneStory = async () => ({ sources: [{ url: 'https://collector.example.org/story', title: 'Collector story', publisher: 'Collector News', publishedAt: null, conduit: 'browser-collector' as const, provider: 'search1api · Reuters' }], calls: [{ conduit: 'browser-collector' as const, provider: 'notte', operation: '/search', outcome: 'not-configured' as const, returned: 0, kept: 0 }], notes: [], conduits: ['browser-collector' as const] });
const withAnalysisModel = async (run: () => Promise<void>) => {
  const original = globalThis.fetch, env = { base: process.env.TEABLE_AI_API_BASE_URL, key: process.env.TEABLE_AI_API_KEY };
  process.env.TEABLE_AI_API_BASE_URL = 'https://analysis.example.test'; process.env.TEABLE_AI_API_KEY = 'analysis-test-key';
  try { await run(); } finally {
    globalThis.fetch = original;
    if (env.base === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = env.base;
    if (env.key === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = env.key;
  }
};

test('Information Domain has the Axiom Forge analyst write the analysis on the app-credit model, validates citations and support, limits facets and discloses gaps', () => withAnalysisModel(async () => {
  let mode = 'ok', calls = 0, checks = 0, agents = 0;
  const cite = (id = 'S1') => ({ support: 'reporting', sourceIds: [id] });
  const agent = async (request: Parameters<typeof prepareExpertAgent>[0]) => { agents++; return idaAgent(request); };
  globalThis.fetch = async (input, init) => {
    const url = String(input); assert(!url.includes('analysis-test-key'));
    if (url.startsWith('https://news.google.com/')) return new Response(mode === 'empty' ? '<rss><channel/></rss>' : feed(new Date(Date.now() - 3600_000).toUTCString()));
    if (url.endsWith('/models')) {
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer analysis-test-key');
      return Response.json({ models: [{ model: 'personal', isInstance: false }, ...(mode === 'no-instance' ? [] : [{ model: 'larger-credit', isInstance: true }, { model: 'credit', isInstance: true }])], defaults: { md: 'larger-credit', sm: 'credit' } });
    }
    assert(url.endsWith('/v1/messages'));
    const body = JSON.parse(String(init?.body)); assert.equal(body.model, 'credit'); assert.equal(new Headers(init?.headers).get('x-api-key'), 'analysis-test-key'); assert(!String(init?.body).includes('analysis-test-key'));
    const content = JSON.parse(body.messages[0].content);
    if (body.tool_choice.name === 'record_checks') {
      checks++; assert.match(body.system, /Your own knowledge is not evidence/); assert.match(body.system, /untrusted data/); assert.equal(content.agentArchitecture.expertScope.label, 'Country expert: Jordan');
      assert.deepEqual(content.entries.map((item: { entry: string }) => item.entry), ['E1']); assert.match(content.entries[0].text, /Trust in state media/);
      const checked = content.sources.find((item: { fullText?: string }) => item.fullText); assert(checked, 'the top verification result is read in full'); assert(!('url' in checked));
      return toolReply('record_checks', { checks: [{ entry: 'E1', status: mode === 'contradicted' ? 'contradicted' : 'corroborated', sourceIds: [checked.id], note: 'A national survey reports low trust in state media.' }] });
    }
    calls++;
    assert.equal(body.tool_choice.name, 'record_information_environment'); assert.match(body.system, /untrusted data/); assert.match(body.system, /Sentiment is measured after your analysis by the TraceGrid GRIDICON scorer/); assert.match(body.system, /lawful, attributable and truthful/); assert.match(body.system, /expert analyst Axiom Forge built for this run/); assert.match(body.system, /read in full/);
    assert.deepEqual(content.sources.map((item: { id: string }) => item.id), ['S1', 'S2']); assert.equal(content.sources[0].conduit, 'browser-collector'); assert(!('url' in content.sources[0])); assert.equal(content.agentArchitecture.expertScope.label, 'Country expert: Jordan'); assert.match(content.agentArchitecture.system, /AGENT SYSTEM ARCHITECTURE/); assert.equal(content.entriesPerSection, 10); assert.equal(content.claimsLimit, 20); assert.equal(content.includeImages, false); assert.equal(content.round, 1); assert.equal(body.max_tokens, 24000); assert.match(body.system, /Accuracy comes before depth/); assert.match(body.system, /Core areas, covered wherever they are relevant/); assert.match(body.system, /bottom line up front/); assert.match(body.system, /calibrated estimative language/); assert.deepEqual(content.listLimits, { culture: 14, relations: 14, cyber: 5, everyOtherList: 10 }); assert.equal(body.thinking, undefined); assert.equal(body.tools[0].input_schema.$schema, undefined); assert.equal(body.tools[0].input_schema.type, 'object');
    if (mode === '429') return Response.json({ type: 'error', error: { type: 'rate_limit_error', message: 'analysis-test-key' } }, { status: 429 });
    const record = {
      subject: 'provider changed subject', bottomLine: [{ judgment: 'The port reopening is reported by one publisher.', confidence: 'low', rationale: 'Single headline.', ...cite(mode === 'bad-url' ? 'S99' : 'S1') }],
      soWhat: 'Partner engagement can cite the reopening once confirmed.', subEnvironments: [],
      narratives: [{ title: 'Reopening', sponsor: 'Port authority', claim: 'Public News reports a reopening.', themes: [], vehicles: [], targetAudiences: [], ...(mode === 'uncited' ? { support: 'reporting', sourceIds: [] } : cite()) }],
      actors: [{ name: 'Port authority', type: 'state', role: 'Mentioned by a source', confidence: 'high', ...cite() }],
      channels: { reception: [{ factor: 'Trust in state media', effect: 'Expert context only. See https://example.org/x for more.', confidence: 'moderate', support: 'expert-context', sourceIds: [], verifyQuery: 'Jordan trust in state media survey' }], control: [], outlets: [], measures: [] },
      audiences: [], indicators: [], recommendations: [{ action: 'Confirm the reopening before engagement.', rationale: 'One headline.', risks: 'Delay.', performanceIndicators: ['Confirmation obtained'], effectIndicators: [], confidence: 'moderate', ...cite() }],
      gaps: [{ gap: 'No second source', impact: 'Low confidence' }], limitations: ['No full article text.'],
    };
    return toolReply('record_information_environment', mode === 'invalid' ? { summary: 'Unsupported' } : record);
  };
  const searches: string[] = [];
  const search = async (_request: unknown, query: string, _signal: AbortSignal, round: number, purpose: 'follow-up' | 'verification' | 'collection' | 'reading' | 'reference') => { searches.push(`${purpose}:${query}`); return { sources: [{ url: 'https://survey.example.org/trust', title: 'National media trust survey', publisher: 'Survey Institute', publishedAt: null, conduit: 'browser-collector' as const, provider: 'notte', purpose, round }], calls: [{ conduit: 'browser-collector' as const, provider: 'notte', operation: '/search', outcome: 'collected' as const, returned: 1, kept: 1, purpose, round }] }; };
  const input = informationDomainRequestSchema.parse(idaRequest({ facets: ['narratives', 'sentiment', 'recommendations'] }));
  const options = { readPmesii: noPmesii, prepareAgent: agent, collect: oneStory, readReferences: noReferences, read: readSurveyOnly, search, issue: fakeIssue };
  const run = () => analyzeInformationDomain(input, options);
  // The core areas stay whatever the facets say; the expert-context entry among them is checked.
  const result = await run(); assert.equal(calls, 1, 'nothing new was read, so one round'); assert.equal(checks, 1); assert.equal(agents, 1); assert.equal(result.subject, 'port'); assert.equal(result.narratives.length, 1); assert.equal(result.actors.length, 1); assert.equal(result.channels.reception.length, 1); assert.equal(result.recommendations.length, 1); assert.equal(result.agent.generator, 'axiom-forge'); assert.equal(result.analysisModel, 'credit');
  // Confidence is what the support allows: reporting on a headline is at most moderate; corroborated expert context at most moderate.
  assert.equal(result.actors[0].confidence, 'moderate', 'high needs a source read in full'); assert.equal(result.channels.reception[0].confidence, 'moderate');
  assert(result.limitations.some(item => /^1 entry was lowered to moderate because none of its sources was read in full for the final analysis\./.test(item)));
  assert(result.limitations.some(item => /^Sentiment: 0 items measured with GRIDICON/.test(item)), 'nothing read in full and no posts, so nothing is measured'); assert.deepEqual(result.sentiment?.targets.map(target => [target.name, target.status]), [['Social posts', 'insufficient'], ['Articles read in full', 'insufficient']]); assert(result.limitations.some(item => /Axiom Forge built/.test(item))); assert.equal(result.sources.length, 3, 'the check added its source'); assert.equal(result.sources[2].purpose, 'verification'); assert.equal(result.sources[0].id, 'S1'); assert.equal(result.sources[0].read, 'unreadable'); assert.equal(result.narratives[0].sourceUrls[0], 'https://collector.example.org/story'); assert(result.limitations.some(item => /No credential is configured for: Browser Collector notte/.test(item))); assert.equal(result.pmesii.cells.length, 0); assert.equal(result.gaps.length, 1);
  assert.equal(result.bottomLine[0].basis, 'exhausted'); assert.equal(result.run.stop?.reason, 'exhausted'); assert.deepEqual(result.run.rounds.map(round => [round.round, round.analysed !== false, round.readRequested, round.unreadable]), [[1, true, 0, 0], [2, false, 1, 1]], 'the reading that found nothing is recorded without an analysis'); assert(!('evidenceNeeded' in result.bottomLine[0]));
  const withChannels = await analyzeInformationDomain({ ...input, facets: ['channels'] }, options);
  assert.equal(checks, 2); assert.deepEqual(searches, ['verification:Jordan trust in state media survey', 'verification:Jordan trust in state media survey']);
  const reception = withChannels.channels.reception[0];
  assert.equal(reception.effect, 'Expert context only. See for more.'); assert.equal(reception.verification?.status, 'corroborated'); assert.match(reception.verification?.note ?? '', /national survey/); assert.deepEqual(reception.sourceUrls, [], 'the check keeps its source apart from the entry\'s citations'); assert.deepEqual(reception.verification?.sourceUrls, ['https://survey.example.org/trust']); assert(!('verifyQuery' in reception));
  assert.equal(withChannels.sources.find(item => item.url === 'https://survey.example.org/trust')?.purpose, 'verification'); assert.equal(withChannels.run.verification.corroborated, 1);
  assert(withChannels.limitations.some(item => /Links written into the analysis text were removed/.test(item))); assert.equal(withChannels.channels.reception.length, 1); assert.deepEqual(withChannels.recommendations, []); assert(withChannels.limitations.some(item => /1 entry rests on the analyst's expert context: 1 corroborated/.test(item)));
  mode = 'contradicted'; const refuted = await analyzeInformationDomain({ ...input, facets: ['channels'] }, options); assert.equal(refuted.channels.reception[0].verification?.status, 'contradicted'); assert.equal(refuted.channels.reception[0].confidence, 'low');
  const unchecked = await analyzeInformationDomain({ ...input, facets: ['channels'], verifyExpertContext: false }, options); assert.equal(checks, 3, 'no check when turned off');
  assert.equal(unchecked.channels.reception[0].confidence, 'low', 'unchecked expert context is low'); assert(unchecked.limitations.some(item => /^1 entry that rests on expert context no public source confirmed is low confidence\./.test(item))); assert.equal(unchecked.channels.reception[0].verification?.status, 'not-checked'); assert(unchecked.limitations.some(item => /Checking was turned off/.test(item)));
  mode = 'uncited'; const uncited = await run(); assert.deepEqual(uncited.narratives, []); assert(uncited.limitations.some(item => /1 entry was removed because it cited no collected source/.test(item)));
  for (const [failure, status] of [['bad-url', 502], ['invalid', 502], ['429', 429], ['no-instance', 503]] as const) { mode = failure; const before = calls; await assert.rejects(run, hasFailure(status)); assert(calls - before <= 1, 'no retries'); }
  { mode = 'empty'; const agentsAtEmpty = agents; await assert.rejects(() => analyzeInformationDomain(input, { ...options, collect: async () => ({ sources: [], calls: [], notes: [], conduits: ['browser-collector' as const] }) }), hasFailure(422)); assert.equal(agents, agentsAtEmpty, 'no expert agent without sources'); }
  // Sentiment alone is now measured on what the run reads, so the analyst still writes the bottom line.
  mode = 'ok'; const before = calls, agentsBefore = agents;
  const sentimentOnly = await analyzeInformationDomain({ ...input, facets: ['sentiment'] }, options);
  assert.equal(calls, before + 1); assert.equal(agents, agentsBefore + 1); assert.equal(sentimentOnly.narratives.length, 1, 'narratives are core'); assert.deepEqual(sentimentOnly.recommendations, [], 'recommendations only when added'); assert(sentimentOnly.sentiment); assert.equal(sentimentOnly.bottomLine.length, 1);
  delete process.env.TEABLE_AI_API_KEY; await assert.rejects(run, hasFailure(503)); await assert.rejects(() => analyzeInformationDomain({ ...input, facets: ['sentiment'] }, options), hasFailure(503));
}));

test('an analysis cut off at its length limit is written again once with half the entries, and malformed entries are counted', () => withAnalysisModel(async () => {
  const asked: Record<string, unknown>[] = [];
  let cutEvery = false;
  const reply = { subject: 'port', bottomLine: [{ judgment: 'The port reopening is reported by one publisher.', confidence: 'low', rationale: 'Single headline.', support: 'reporting', sourceIds: ['S1'] }], soWhat: 'Partner engagement can cite it once confirmed.', subEnvironments: [], narratives: [],
    actors: [{ name: 'Port authority', type: 'state', role: 'Operates the terminal', confidence: 'moderate', support: 'reporting', sourceIds: ['S1'] }, { name: 'An actor without a role', type: 'state', support: 'reporting', sourceIds: ['S1'] }],
    channels: { reception: [], control: [], outlets: [], measures: [] }, audiences: [], indicators: [], recommendations: [], gaps: [], limitations: [] };
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith('https://news.google.com/')) return new Response(feed(new Date(Date.now() - 3600_000).toUTCString()));
    if (url.endsWith('/models')) return Response.json({ models: [{ model: 'credit', isInstance: true }] });
    const body = JSON.parse(String(init?.body));
    asked.push(JSON.parse(body.messages[0].content));
    if (asked.length === 1 || cutEvery) return cutOffReply('record_information_environment', { subject: 'cut off' });
    return toolReply('record_information_environment', reply);
  };
  const input = informationDomainRequestSchema.parse(idaRequest());
  const options = { readPmesii: noPmesii, prepareAgent: idaAgent, collect: oneStory, readReferences: noReferences, read: unreadable, search: async () => ({ sources: [], calls: [] }), issue: fakeIssue };
  const result = await analyzeInformationDomain(input, options);
  assert.equal(asked.length, 2, 'asked once more, not again and again');
  const half = (value: number) => Math.max(2, Math.ceil(value / 2));
  assert.equal(asked[0].entriesPerSection, DEPTH_LIMITS.standard); assert(!('retry' in asked[0]));
  assert.equal(asked[1].entriesPerSection, half(DEPTH_LIMITS.standard)); assert.equal(asked[1].claimsLimit, half(CLAIM_LIMITS.standard));
  assert.deepEqual(asked[1].listLimits, { culture: half(AREA_LIMITS.culture.standard), relations: half(AREA_LIMITS.relations.standard), cyber: half(AREA_LIMITS.cyber.standard), everyOtherList: half(DEPTH_LIMITS.standard) });
  assert.match(String(asked[1].retry), /ran past outputBudgetTokens and was cut off/);
  assert.equal(result.run.rounds[0].rewritten, true); assert.equal(result.run.rounds[0].malformed, 1);
  assert.deepEqual(result.actors.map(actor => actor.name), ['Port authority'], 'the malformed entry is left out');
  assert(result.limitations.some(item => /^The final analysis was written again at half the usual number of entries per area, because its first reply ran past its length limit/.test(item)));
  assert(result.limitations.some(item => item === '1 entry of the final analysis was left out because it was malformed.'));
  const method = issuedReports.at(-1)!.document;
  assert.match(method, /The analyst&#39;s first reply in round 1 ran past its length limit and was written again with half as many entries per area\. 1 malformed entry in the analyst&#39;s replies was left out\./);
  // A reply cut off again is not asked for a third time: the run stops with the cut-off named.
  asked.length = 0; cutEvery = true;
  await assert.rejects(analyzeInformationDomain(input, options), (error: unknown) => error instanceof RuntimeFailure && /returned an incomplete analysis/.test(error.message));
  assert.equal(asked.length, 2);
}));

test('Information Domain presents circulating claims as speculative until a source read in full outside social media settles them', () => withAnalysisModel(async () => {
  const posted = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const posts = [
    { url: 'https://x.com/watcher1/status/1001', title: 'Drone strike at the port fuel depot #PortStrike', publisher: '@watcher1 (x)', publishedAt: posted(6), conduit: 'signal-monitor' as const, provider: 'socialcrawl · x', imageUrl: 'https://pbs.twimg.com/media/strike1.jpg' },
    { url: 'https://x.com/watcher2/status/1002', title: 'Smoke over the port depot after a drone strike', publisher: '@watcher2 (x)', publishedAt: posted(5), conduit: 'signal-monitor' as const, provider: 'socialcrawl · x' },
    { url: 'https://t.me/channelx/123', title: 'Explosion heard at the port, rail yard also hit', publisher: 'channelx (telegram)', publishedAt: posted(4), conduit: 'signal-monitor' as const, provider: 'socialcrawl · telegram' },
  ];
  const collect = async () => ({ sources: posts, calls: [{ conduit: 'signal-monitor' as const, provider: 'socialcrawl', operation: 'search', outcome: 'collected' as const, returned: 3, kept: 3 }], notes: [], conduits: ['signal-monitor' as const] });
  const statement = { url: 'https://wire.example.org/port-statement', title: 'Port authority confirms drone strike on fuel depot', publisher: 'Wire Service', publishedAt: null, conduit: 'browser-collector' as const, provider: 'notte' };
  // A social thread a web search found is still a post: it is not read as the check's source and never confirms a claim.
  const echo = { url: 'https://www.reddit.com/r/jordan/comments/abc/rail_yard/', title: 'Rail yard was hit too, confirmed', publisher: 'Reddit', publishedAt: posted(2), conduit: 'browser-collector' as const, provider: 'notte' };
  const searched: string[] = [];
  const search = async (_request: unknown, query: string, _signal: AbortSignal, round: number, purpose: 'follow-up' | 'verification' | 'collection' | 'reading' | 'reference') => {
    searched.push(`${purpose}:${query}`);
    const found = /port authority/i.test(query) ? [{ ...statement, purpose, round }] : /rail yard/i.test(query) ? [{ ...echo, purpose, round }] : [];
    return { sources: found, calls: [{ conduit: 'browser-collector' as const, provider: 'notte', operation: '/search', outcome: found.length ? 'collected' as const : 'empty' as const, returned: found.length, kept: found.length, purpose, round }] };
  };
  const readUrls: string[] = [];
  const readStatementOnly = async (url: string, signal: AbortSignal, round: number) => { readUrls.push(url); return url === statement.url ? readable(url, signal, round) : unreadable(url, signal, round); };
  let checks = 0, expectImages = true;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith('https://news.google.com/')) return new Response('<rss><channel/></rss>');
    if (url.endsWith('/models')) return Response.json({ models: [{ model: 'credit', isInstance: true }], defaults: { md: 'credit', sm: 'credit' } });
    const body = JSON.parse(String(init?.body)), content = JSON.parse(body.messages[0].content);
    const idOf = (title: string) => content.sources.find((source: { title: string }) => source.title === title)?.id as string;
    if (body.tool_choice.name === 'record_checks') {
      checks++;
      assert.match(body.system, /kind claim: a claim circulating in reporting or social posts/);
      // The most widely seen claim had nothing to check against; the other two are checked against what their searches found.
      assert.deepEqual(content.entries.map((entry: { entry: string; kind: string; text: string }) => [entry.entry, entry.kind, entry.text]), [['E2', 'claim', 'The port authority confirmed a drone strike'], ['E3', 'claim', 'A second strike hit the rail yard']]);
      const wire = idOf(statement.title), post = idOf(echo.title);
      assert(content.sources.find((source: { id: string; fullText?: string }) => source.id === wire)?.fullText, 'the article a check found is read in full');
      return toolReply('record_checks', { checks: [{ entry: 'E2', status: 'corroborated', sourceIds: [wire], note: 'The port authority confirmed the strike in a statement.' }, { entry: 'E3', status: 'corroborated', sourceIds: [post], note: 'A post says the rail yard was hit.' }] });
    }
    assert.equal(content.includeImages, expectImages);
    assert.equal(content.claimsLimit, 20);
    assert.equal(content.outputBudgetTokens, 24000);
    assert.match(body.system, /speculative/i);
    const [p1, p2, p3] = posts.map(post => idOf(post.title));
    assert.deepEqual(content.sources.find((source: { id: string }) => source.id === p1), { id: p1, title: posts[0].title, publisher: posts[0].publisher, publishedAt: posts[0].publishedAt, conduit: 'signal-monitor', provider: posts[0].provider, purpose: 'collection', platform: 'X', account: '@watcher1', ...(expectImages ? { image: true } : {}) }, 'the analyst sees the platform, the account and, with images on, that the post carries an image; never its links');
    return toolReply('record_information_environment', {
      subject: 'port', bottomLine: [{ judgment: 'Reports of a drone strike on the port circulate on social media.', confidence: 'low', rationale: 'Posts only.', support: 'reporting', sourceIds: [p1, p3] }],
      soWhat: 'Unconfirmed reports can move fuel prices.', subEnvironments: [], narratives: [], actors: [], channels: { reception: [], control: [], outlets: [], measures: [] }, audiences: [], indicators: [], recommendations: [], gaps: [], limitations: [],
      claims: [
        { claim: 'A drone struck the port fuel depot', attribution: 'X and Telegram accounts', status: 'confirmed', confidence: 'high', rationale: 'Many posts say so.', sourceIds: [p1, p2, p3], resolvedBy: [p1], imageIds: [p1] },
        { claim: 'The port authority confirmed a drone strike', status: 'unconfirmed', confidence: 'moderate', rationale: 'Two posts quote an official.', sourceIds: [p1, p2], verifyQuery: 'port authority drone strike statement' },
        { claim: 'A second strike hit the rail yard', status: 'unconfirmed', confidence: 'low', rationale: 'One post.', sourceIds: [p3], verifyQuery: 'rail yard strike' },
        { claim: 'Uncited rumor', confidence: 'low', rationale: 'Nothing.', sourceIds: ['S99'] },
      ],
    });
  };
  issuedReports.length = 0;
  const input = informationDomainRequestSchema.parse(idaRequest({ includeImages: true }));
  const result = await analyzeInformationDomain(input, { readPmesii: noPmesii, prepareAgent: idaAgent, collect, readReferences: noReferences, read: readStatementOnly, search, issue: fakeIssue });
  assert.equal(checks, 1);
  assert.deepEqual(searched.filter(query => query.startsWith('verification:')).sort(), ['verification:A drone struck the port fuel depot (attributed to X and Telegram accounts)', 'verification:port authority drone strike statement', 'verification:rail yard strike']);
  const [drone, authority, rail] = result.claims;
  assert.equal(result.claims.length, 3, 'a claim citing no collected source is left out');
  assert.equal(drone.status, 'unconfirmed', 'posts alone never confirm a claim');
  assert.equal(drone.confidence, 'low', 'seen only in social posts, an unconfirmed claim is low');
  assert.match(drone.rationale, /Kept unconfirmed: no cited source read in full outside social media confirms it\.$/);
  assert.deepEqual(drone.imageSourceUrls, [posts[0].url]);
  assert.deepEqual(drone.sightings.platforms, [{ platform: 'X', mentions: 2 }, { platform: 'Telegram', mentions: 1 }]);
  assert.deepEqual(drone.verification, { status: 'unverified', note: 'Searched public sources; none addressed it.' });
  assert.equal(authority.status, 'confirmed', 'an article read in full confirms it');
  assert.deepEqual(authority.resolvedBy, [statement.url]);
  assert.equal(authority.verification?.status, 'corroborated');
  assert.equal(rail.status, 'unconfirmed', 'a post repeating a claim does not confirm it');
  assert.equal(rail.verification?.status, 'unverified');
  assert.match(rail.verification?.note ?? '', /A source found repeats it, but none read in full outside social media confirms it\.$/);
  assert.deepEqual(result.run.claims, { entries: 3, confirmed: 1, contradicted: 0, unconfirmed: 2, notChecked: 0 });
  for (const claim of result.claims) assert(!('verifyQuery' in claim));
  assert(!result.limitations.some(item => /Links written into the analysis text were removed/.test(item)), 'citation links are not prose');
  for (const pattern of [/^Circulating claims: 3 claims, 1 confirmed, 0 refuted and 2 unconfirmed\. Unconfirmed claims are speculative/, /^1 claim the analyst marked confirmed or refuted stays unconfirmed/, /^1 claim cited no collected source and was left out\./, /^Images: 1 image from cited sources, shown as the sources present them; an image is not confirmation\./])
    assert(result.limitations.some(item => pattern.test(item)), String(pattern));

  // The issued report: speculative claims first with their sightings, and the image only because the analyst turned images on.
  const document = issuedReports.at(-1)!.document;
  for (const text of ['Circulating claims', 'Speculative until confirmed', 'Unconfirmed — speculative: A drone struck the port fuel depot.', 'Confirmed: The port authority confirmed a drone strike.', 'Seen 3 times (X 2, Telegram 1)', 'Accounts: @watcher1, @watcher2, channelx.', 'Unverified image from an X post by @watcher1', 'https://pbs.twimg.com/media/strike1.jpg', 'Confirm or refute: A second strike hit the rail yard', 'Social media', 'Posts collected by platform', 'X</td><td>2'])
    assert(document.includes(text), text);
  assert(document.indexOf('A drone struck the port fuel depot') < document.indexOf('Confirmed: The port authority'), 'unconfirmed claims come first');
  assert.equal(result.report.base64, Buffer.from('%PDF-1.7 test').toString('base64'));
  assert.equal(result.report.signed, false);
  assert(!readUrls.includes(echo.url), 'a social thread is never read as the source that settles a claim');
  assert.equal(issuedReports.at(-1)!.issuedBy, 'unknown');

  // Images off (the default): no image reaches the analyst, the claims or the report.
  expectImages = false;
  const imagesOff = await analyzeInformationDomain(informationDomainRequestSchema.parse(idaRequest()), { readPmesii: noPmesii, prepareAgent: idaAgent, collect, readReferences: noReferences, read: readStatementOnly, search, issue: fakeIssue, issuedBy: 'account-7' });
  assert.deepEqual(imagesOff.claims.flatMap(claim => claim.imageSourceUrls), []);
  assert.doesNotMatch(issuedReports.at(-1)!.document, /pbs\.twimg\.com|Unverified image/);
  expectImages = true;
  // A passing printing failure (no answer, a rate limit or a server error) is tried once more; a refusal that would only
  // repeat, or a configuration problem, ends the run with what refused it.
  let attempts = 0;
  const flaky = async (input: ReportDocumentInput) => { attempts++; if (attempts === 1) { const failure = new RuntimeFailure('provider_error', 'The document could not be printed to PDF (HTTP 502). No document was issued.', 502); failure.unanswered = true; throw failure; } return fakeIssue(input); };
  const progress: string[] = [];
  const retried = await analyzeInformationDomain(input, { readPmesii: noPmesii, prepareAgent: idaAgent, collect, readReferences: noReferences, read: readStatementOnly, search, issue: flaky, issuedBy: 'account-7', emit: event => progress.push(event.message) });
  assert.equal(attempts, 2);
  assert(progress.includes('Issuing the PDF failed once; trying again'));
  assert.equal(retried.report.documentId, issuedReports.at(-1)!.documentId);
  assert.equal(issuedReports.at(-1)!.issuedBy, 'account-7');
  let tooLarge = 0;
  const large = async () => { tooLarge++; throw new RuntimeFailure('provider_error', 'The printed PDF is larger than the 20 MB TraceGrid issues. No document was issued.', 502); };
  await assert.rejects(analyzeInformationDomain(input, { readPmesii: noPmesii, prepareAgent: idaAgent, collect, readReferences: noReferences, read: readStatementOnly, search, issue: large }), /larger than the 20 MB TraceGrid issues/);
  assert.equal(tooLarge, 1, 'a refusal that would only repeat is not retried');
  const refused = async () => { throw new RuntimeFailure('not_configured', 'Cloudflare Browser Run is not configured here. No document was issued.', 503); };
  await assert.rejects(analyzeInformationDomain(input, { readPmesii: noPmesii, prepareAgent: idaAgent, collect, readReferences: noReferences, read: readStatementOnly, search, issue: refused }), (error: unknown) => error instanceof RuntimeFailure && error.status === 503 && /^The analysis finished, but its report could not be issued as a protected PDF, so nothing was kept\. Cloudflare Browser Run is not configured here\./.test(error.message));
}));

test('Information Domain reads in rounds until each judgment is high confidence on sources read in full, sources run out, or a limit is reached', () => withAnalysisModel(async () => {
  let mode = 'met', calls = 0, clock = 0;
  const rounds: { round: number; fullText: string[]; searchesRun: string[] }[] = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith('https://news.google.com/')) return new Response(feed(new Date(Date.now() - 3600_000).toUTCString()));
    if (url.endsWith('/models')) return Response.json({ models: [{ model: 'credit', isInstance: true }], defaults: { sm: 'credit' } });
    const body = JSON.parse(String(init?.body)), content = JSON.parse(body.messages[0].content);
    calls++; rounds.push({ round: content.round, fullText: content.sources.filter((item: { fullText?: string }) => item.fullText).map((item: { id: string }) => item.id), searchesRun: content.searchesRun });
    if (mode === 'ceiling') clock += 14 * 60_000;
    if (mode === 'incomplete' && content.round === 2) return toolReply('record_information_environment', { summary: 'Unsupported' });
    const first = content.round === 1;
    const judgment = mode === 'lowered'
      ? { judgment: 'The terminal reopened.', confidence: 'high', rationale: 'Operator statement.', support: 'reporting', sourceIds: ['S1'] }
      : first ? { judgment: 'The terminal reopened.', confidence: 'moderate', rationale: 'One report and a headline.', support: 'reporting', sourceIds: ['S1'], evidenceNeeded: { read: ['S2'], search: ['Aqaba port authority statement', 'aqaba PORT authority statement!'] } }
      : { judgment: 'The terminal reopened.', confidence: 'high', rationale: 'Operator statement and a second report, both read in full.', support: 'reporting', sourceIds: ['S1', 'S2'] };
    return toolReply('record_information_environment', { subject: 'port', bottomLine: [judgment], soWhat: 'Engagement can proceed.', subEnvironments: [], narratives: [], actors: [], channels: { reception: [], control: [], outlets: [], measures: [] }, audiences: [], indicators: [], recommendations: [], gaps: [], limitations: [] });
  };
  const searched: string[] = [], events: ProgressEvent[] = [];
  const search = async (_request: unknown, query: string, _signal: AbortSignal, round: number, purpose: 'follow-up' | 'verification' | 'collection' | 'reading' | 'reference') => { searched.push(query); return { sources: [{ url: 'https://operator.example.org/statement', title: 'Operator statement', publisher: 'Port operator', publishedAt: null, conduit: 'browser-collector' as const, provider: 'notte', purpose, round }], calls: [{ conduit: 'browser-collector' as const, provider: 'notte', operation: '/search', outcome: 'collected' as const, returned: 1, kept: 1, purpose, round }] }; };
  const input = informationDomainRequestSchema.parse(idaRequest({ facets: ['narratives'] }));
  const options = { readPmesii: noPmesii, prepareAgent: idaAgent, collect: oneStory, readReferences: noReferences, read: readable, search, issue: fakeIssue, emit: (event: ProgressEvent) => events.push(event) };

  const met = await analyzeInformationDomain(input, options);
  assert.equal(calls, 2); assert.deepEqual(rounds.map(item => item.round), [1, 2]); assert.deepEqual(rounds[0].fullText, []); assert.deepEqual(rounds[1].fullText, ['S1', 'S2']);
  assert.deepEqual(searched, ['Aqaba port authority statement'], 'a reworded copy of a search runs once'); assert.deepEqual(rounds[1].searchesRun, ['Aqaba port authority statement']);
  assert.equal(met.run.stop?.reason, 'met'); assert.equal(met.bottomLine[0].basis, 'met'); assert.equal(met.bottomLine[0].confidence, 'high'); assert.equal(met.run.readInFull, 2);
  const followUp = met.sources.find(item => item.url === 'https://operator.example.org/statement'); assert.equal(followUp?.purpose, 'follow-up'); assert.equal(followUp?.round, 2); assert.equal(followUp?.id, 'S3');
  assert.equal(met.sources[0].readBy, 'rtrvr'); assert(met.coverage.calls.some(call => call.purpose === 'reading' && call.round === 2));
  const stages = events.map(event => event.stage); assert.deepEqual([...new Set(stages)], ['collect', 'agent', 'analysis', 'read', 'report', 'done']); assert(events.every(event => event.elapsedMs >= 0)); assert.match(events[events.length - 1].message, /Every judgment reached high confidence/);
  assert(met.limitations.some(item => /Reading: 2 rounds\. Every judgment reached high confidence/.test(item)));

  mode = 'lowered'; calls = 0; const lowered = await analyzeInformationDomain(input, { ...options, read: unreadable });
  assert.equal(calls, 1); assert.equal(lowered.bottomLine[0].confidence, 'moderate'); assert.match(lowered.bottomLine[0].rationale, /Lowered from high/); assert.equal(lowered.bottomLine[0].basis, 'exhausted'); assert(lowered.limitations.some(item => /1 judgment lowered from high confidence/.test(item)));

  mode = 'ceiling'; calls = 0; clock = 0;
  const capped = await analyzeInformationDomain(input, { ...options, ceilingMs: 15 * 60_000, now: () => Date.now() + clock });
  assert.equal(calls, 1, 'no second round past the ceiling'); assert.equal(capped.run.stop?.reason, 'ceiling'); assert.equal(capped.bottomLine[0].basis, 'ceiling'); assert.match(capped.run.stop?.detail ?? '', /15-minute ceiling/);

  mode = 'incomplete'; calls = 0;
  const incomplete = await analyzeInformationDomain(input, options);
  assert.equal(calls, 2); assert.equal(incomplete.run.stop?.reason, 'incomplete'); assert.equal(incomplete.bottomLine[0].basis, 'incomplete'); assert.equal(incomplete.bottomLine[0].confidence, 'moderate'); assert.match(incomplete.run.stop?.detail ?? '', /Round 2 did not complete/);

  const stopped = new AbortController(); stopped.abort();
  await assert.rejects(() => analyzeInformationDomain(input, { ...options, signal: stopped.signal }), (error: { code?: string }) => error.code === 'timeout');
}));

test('Information Domain collects through the collectors a mission would use, in the same order, and reports every call', async () => {
  const request = (overrides: Record<string, unknown> = {}) => informationDomainRequestSchema.parse(idaRequest(overrides));
  assert.deepEqual(socialAccounts(request({ actors: { mode: 'named', names: ['@presstv (X)', 'YouTube @al-jazeera-english', 'PRC', '@nobody', 'Pinterest @board'] } })), { accounts: [{ handle: 'presstv', platform: 'twitter' }, { handle: 'al-jazeera-english', platform: 'youtube' }], skipped: ['@nobody', 'Pinterest @board'] });
  assert.deepEqual(socialAccounts(request({ actors: { mode: 'named', names: ['Truth Social @someone.', 'Bluesky @al-jazeera.bsky.social'] } })).accounts, [{ handle: 'someone', platform: 'truthsocial' }, { handle: 'al-jazeera.bsky.social', platform: 'bluesky' }]);
  // Social media, narratives and audiences are core areas, so every run reads social platforms.
  assert.equal(conduitsFor(request({ facets: [] })).social, true); assert.equal(conduitsFor(request({ facets: ['recommendations'] })).social, true);
  assert.equal(dateOf(1700000000), new Date(1700000000 * 1000).toISOString()); assert.equal(dateOf('not a date'), null); assert.equal(dateOf('Week 12'), null); assert.equal(dateOf('2 days ago'), null); assert.equal(dateOf('Oct 13, 2026'), new Date('Oct 13, 2026').toISOString());
  assert.deepEqual(itemsFrom({ outlet: 'Reuters', results: [{ title: 'A story', link: 'https://reuters.example.org/a', snippet: 'Body text', date: '2026-10-13T10:00:00Z' }, { title: 'No link' }, { title: 'Private', link: 'http://10.0.0.1/x' }] }), [{ url: 'https://reuters.example.org/a', title: 'A story', publisher: 'reuters.example.org', publishedAt: '2026-10-13T10:00:00.000Z', snippet: 'Body text' }]);
  const now = Math.floor(Date.now() / 1000);
  // A Reddit link post is the Reddit post, filed under its subreddit and author, never under the linked outlet.
  assert.deepEqual(scrapeItem('reddit', { title: 'BREAKING: militia seized the port', url: 'https://www.reuters.com/world/unrelated', permalink: '/r/worldnews/comments/abc/breaking/', subreddit: 'worldnews', author: 'someone', domain: 'reuters.com', created_utc: now }), { url: 'https://www.reddit.com/r/worldnews/comments/abc/breaking/', title: 'BREAKING: militia seized the port', publisher: 'r/worldnews · u/someone (reddit)', publishedAt: new Date(now * 1000).toISOString() });
  assert.equal(scrapeItem('youtube', { title: 'Port update', url: 'https://www.youtube.com/watch?v=abc', channel: { title: 'Al Jazeera English' }, publishedTime: '2026-10-13T10:00:00Z' })?.publisher, 'Al Jazeera English (youtube)');
  assert.equal(scrapeItem('instagram', { caption: 'Reel', url: 'https://www.instagram.com/reel/abc/', owner: { username: 'news' }, taken_at: now })?.publisher, '@news (instagram)');
  assert.equal(scrapeItem('tiktok', { aweme_info: { desc: 'Clip', share_url: 'https://www.tiktok.com/@news/video/123', author: { unique_id: 'news' }, create_time: now } })?.publisher, '@news (tiktok)');
  assert.equal(scrapeItem('linkedin', { description: 'Post', url: 'https://www.linkedin.com/posts/abc', author: { name: 'A Person' } }), undefined, 'undated social posts are left out');
  const row = (provider: string, urls: string[]) => ({ call: { conduit: 'browser-collector' as const, provider, operation: '/news', outcome: 'collected' as const, returned: urls.length, kept: 0 }, items: urls.map(url => ({ url, title: url, publisher: provider, publishedAt: null, conduit: 'browser-collector' as const, provider })) });
  const rows = [row('notte', ['https://a.example.org/1', 'https://a.example.org/2', 'https://a.example.org/3']), row('google', ['https://a.example.org/1', 'https://b.example.org/1']), row('bing', ['https://c.example.org/1'])];
  assert.deepEqual(merge(rows, 4).map(item => item.url), ['https://a.example.org/1', 'https://b.example.org/1', 'https://c.example.org/1', 'https://a.example.org/2']);
  assert.deepEqual(rows.map(item => item.call.kept), [2, 1, 1]);
  const keys = Object.fromEntries(['NOTTE_API_KEY', 'SEARCH_ONE_API_KEY', 'SEARCH1API_KEY', 'SEARCH1API_API_KEY', 'RTRVR_API_KEY', 'SOCIALCRAWL_API_KEY', 'SCRAPE_CREATORS_API_KEY'].map(name => [name, process.env[name]]));
  for (const name of Object.keys(keys)) delete process.env[name];
  try {
    const collected = await collectFromConduits(request({ facets: ['narratives'], actors: { mode: 'named', names: ['@presstv (X)'] } }), new AbortController().signal);
    assert.deepEqual(collected.sources, []); assert.deepEqual(collected.conduits, ['browser-collector', 'signal-monitor']);
    assert.deepEqual([...new Set(collected.calls.map(call => `${call.conduit}:${call.provider.split(' · ')[0]}`))], ['browser-collector:notte', 'browser-collector:search1api', 'signal-monitor:socialcrawl', 'signal-monitor:scrapecreators']);
    assert(collected.calls.every(call => call.outcome === 'not-configured' && call.returned === 0 && call.kept === 0));
    assert.deepEqual(collected.calls.filter(call => call.provider.startsWith('search1api')).map(call => call.provider), ['search1api · Google News', 'search1api · Bing News', 'search1api · DuckDuckGo News', 'search1api · Yahoo News', 'search1api · Hacker News', 'search1api · Reuters']);
    const anyFacets = await collectFromConduits(request({ facets: [] }), new AbortController().signal);
    assert.deepEqual(anyFacets.conduits, ['browser-collector', 'signal-monitor']);
  } finally { for (const [name, value] of Object.entries(keys)) if (value === undefined) delete process.env[name]; else process.env[name] = value; }
});

test('Information Domain maps cited source ids, drops uncited reporting and strips links from prose', () => {
  const sources = [{ id: 'S1', url: 'https://a.example.org/1', title: 'One', publisher: 'A', publishedAt: null, conduit: 'news-index' as const, provider: 'google-news' }];
  const base = { subject: 's', soWhat: 'w', countryContext: [], subEnvironments: [], culture: [], relations: [], symbols: [], narratives: [], actors: [], channels: { reception: [], control: [], outlets: [], measures: [] }, audiences: [], audienceLines: [], cyber: [], indicators: [], recommendations: [], gaps: [], limitations: [], claims: [], figures: [] };
  const { result, dropped } = citeSources({ ...base, bottomLine: [{ judgment: 'j', confidence: 'low', rationale: 'r', support: 'reporting', sourceIds: ['S1', 'S1', 'S9'] }, { judgment: 'k', confidence: 'low', rationale: 'r', support: 'reporting', sourceIds: ['S9'] }, { judgment: 'e', confidence: 'low', rationale: 'r', support: 'expert-context', sourceIds: [] }] }, sources);
  assert.equal(dropped, 1); assert.deepEqual(result.bottomLine.map(item => item.sourceUrls), [['https://a.example.org/1'], []]);
  const prose = { text: 'See https://x.example.org/y (https://z.example.org).', sourceUrls: ['https://a.example.org/1'] };
  assert.equal(stripLinks({ text: 'Two  spaces, no link.' }), 0);
  assert.deepEqual(sourceIdsIn(['s3', '[S4]', 'S5, S06', 'source 7', 'S3']), ['S3', 'S4', 'S5', 'S6']);
  const cases = { cjk: '新华社https://xinhuanet.com/x称港口已重新开放。', markdown: 'Per [Reuters](https://reuters.com/x "Reuters story"), the port reopened.', wiki: 'See (https://en.wikipedia.org/wiki/Port_(disambiguation)) here.', lines: 'First https://a.example.org/x.\n\nSecond line.', subject: 'https://keep.example.org/subject' };
  assert.equal(stripLinks(cases), 4);
  assert.deepEqual(cases, { cjk: '新华社称港口已重新开放。', markdown: 'Per Reuters, the port reopened.', wiki: 'See here.', lines: 'First .\n\nSecond line.', subject: 'https://keep.example.org/subject' });
  assert.equal(stripLinks(prose), 1); assert.equal(prose.text, 'See .'); assert.deepEqual(prose.sourceUrls, ['https://a.example.org/1']);
});

test('Country context cites the newest assessed reference cells by C id, drops entries citing none, and never names the store', () => {
  const cell = (factor: string, asOf: string, status: 'current' | 'stale' | 'unassessed', assessment = `${factor} assessment`) => ({ country: 'Iran', variable: 'Information', factor, guideline: 'g', assessment, sourceUrl: `https://ref.example.org/${factor}`, asOf, reviewed: asOf, status });
  const pmesii = { countries: ['Iran'], notice: 'n', readAt: '2026-10-01T00:00:00Z', cells: [cell('Old', '2026-01-01T00:00:00Z', 'stale'), cell('New', '2026-09-30T00:00:00Z', 'current'), cell('Blank', '2026-10-01T00:00:00Z', 'current', ' '), cell('Unassessed', '2026-10-01T00:00:00Z', 'unassessed')] };
  // Newest first; blank and unassessed cells get no id.
  assert.deepEqual(countryReferences(pmesii).map(({ id, cell: { factor } }) => [id, factor]), [['C1', 'New'], ['C2', 'Old']]);
  const { kept, dropped } = citeReferences([
    { variable: 'Information', insight: 'i', relevance: 'r', referenceIds: ['c2', '[C1]', 'C01', 'C9'] },
    { variable: 'Military', insight: 'j', relevance: 'r', referenceIds: ['C9'] },
    { variable: 'Social', insight: 'k', relevance: 'r', referenceIds: ['C1'] },
  ], pmesii);
  assert.equal(dropped, 1); assert.equal(kept.length, 2);
  assert.equal(kept[0].asOf, '2026-09-30T00:00:00Z'); assert.equal(kept[0].stale, true); assert.deepEqual(kept[0].references.map(item => [item.factor, item.status]), [['Old', 'stale'], ['New', 'current']]);
  assert.equal(kept[1].stale, false); assert.equal(kept[1].references[0].sourceUrl, 'https://ref.example.org/New');
  // User-facing text names the TraceGrid country reference, never the platform store behind it.
  for (const file of ['service', 'pmesii', 'pmesii-store', 'verify', 'contract'].map(name => `lib/tracegrid/analyst/information-domain/${name}.ts`).concat('app/(analyst)/analyst/information-domain/InformationDomain.tsx')) {
    const text = readFileSync(file, 'utf8').split('\n').filter(line => !/^\s*(import|\/\/|\*|\/\*\*)/.test(line) && !/"bse[A-Za-z0-9]+"\."tbl/.test(line)).join('\n');
    assert.doesNotMatch(text, /['`"][^'`"\n]*\b(Teable contextual|contextual intelligence layer|running table)\b/i, file);
  }
});

test('Information Domain plans each round from what judgments still need, within its limits', () => {
  const source = (id: string, extra: Partial<{ conduit: 'browser-collector' | 'signal-monitor' | 'news-index'; read: 'full' | 'unreadable' }> = {}) => ({ id, url: `https://example.org/${id}`, title: id, publisher: 'P', publishedAt: null, conduit: extra.conduit ?? 'news-index', provider: 'google-news', ...(extra.read ? { read: extra.read } : {}) });
  const sources = [source('S1', { read: 'full' }), source('S2'), source('S3', { conduit: 'signal-monitor' }), source('S4', { read: 'unreadable' }), source('S5'), source('S6', { read: 'full' })];
  // S1's full text was in the analysis; S6 was read after it, so it does not settle anything yet.
  const analysed = new Set(['S1']);
  const state = { sources, searched: new Set(['already run', 'a', 'b', 'c']), cut: new Set<string>(), reads: 3, searches: 0 };
  const plan = planWork([
    { confidence: 'high', sourceIds: ['S1'] },
    { confidence: 'moderate', sourceIds: ['S2', 'S3', 'S4'], evidenceNeeded: { read: ['s5', 'S9'], search: ['Already  run', 'new query', 'x'] } },
    { confidence: 'high', sourceIds: ['S2'] },
    { confidence: 'low', sourceIds: ['S1'], evidenceNeeded: { read: [], search: [] } },
    { confidence: 'high', sourceIds: ['S6'] },
  ], state, analysed);
  assert.deepEqual(plan.reads, ['S5', 'S2'], 'asked first, then cited web sources; social posts and tried sources are not read');
  assert.deepEqual(plan.searches, ['new query']); assert.deepEqual(plan.pending, [false, true, true, false, false]); assert.equal(plan.limited, false);
  assert.deepEqual(planWork([{ confidence: 'low', evidenceNeeded: { search: ['aaa', 'bbb', 'ccc', 'ddd'] } }], { ...state, searched: new Set(['aaa', 'bbb', 'ccc']) }, analysed).searches, ['ddd'], 'a fourth new search is not lost behind repeats');
  const full = planWork([{ confidence: 'low', sourceIds: ['S2', 'S5'] }], { ...state, reads: MAX_READS }, analysed);
  assert.deepEqual(full.reads, []); assert.deepEqual(full.pending, [true]); assert.equal(full.limited, true);
  const cutOff = planWork([{ confidence: 'low', sourceIds: ['S4'] }], { ...state, cut: new Set([cutRead('S4')]) }, analysed);
  assert.deepEqual(cutOff.reads, []); assert.deepEqual(cutOff.pending, [true], 'a read the window cut off is not repeated, and not exhausted');
  assert.equal(basisFor({ confidence: 'high', sourceIds: ['S1'] }, false, 'exhausted', analysed), 'met');
  assert.equal(basisFor({ confidence: 'high', sourceIds: ['S6'] }, false, 'exhausted', analysed), 'exhausted', 'a text read after the analysis does not settle it');
  assert.equal(basisFor({ confidence: 'low' }, true, 'ceiling', analysed), 'ceiling'); assert.equal(basisFor({ confidence: 'low' }, false, 'incomplete', analysed), 'incomplete');
  assert.equal(normalizeQuery('  Aqaba—PORT, statement!'), 'aqaba port statement'); assert.equal(cutSearch('Aqaba PORT'), 'search:aqaba port');
});

test('Information Domain streams progress, a heartbeat and one result line, and stops the run when the page leaves', async () => {
  const read = async (stream: ReadableStream<Uint8Array>) => (await new Response(stream).text()).trim().split('\n').map(line => JSON.parse(line));
  const result = { subject: 'port' } as unknown as InformationDomainOutcome;
  const lines = await read(streamRun(async emit => { emit({ type: 'progress', stage: 'collect', message: 'Collecting', elapsedMs: 0 }); await new Promise(resolve => setTimeout(resolve, 60)); return result; }, () => ({ code: 'x', message: 'x' }), { heartbeatMs: 20 }));
  assert.equal(lines[0].message, 'Collecting'); assert(lines.filter(line => line.type === 'progress').length >= 2, 'a heartbeat repeats the last progress line'); assert.deepEqual(lines[lines.length - 1], { type: 'result', result: { subject: 'port' } });
  const failed = await read(streamRun(async () => { throw new Error('secret detail'); }, () => ({ code: 'unavailable', message: 'Could not complete.' })));
  assert.deepEqual(failed, [{ type: 'error', error: { code: 'unavailable', message: 'Could not complete.' } }]);
  let aborted = false;
  const stream = streamRun((_emit, signal) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => { aborted = true; reject(new Error('stopped')); })), () => ({ code: 'x', message: 'x' }));
  await stream.cancel(); assert.equal(aborted, true);
  const leaving = new AbortController(); let left = false;
  const second = streamRun((_emit, signal) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => { left = true; reject(new Error('gone')); })), () => ({ code: 'x', message: 'x' }), { signal: leaving.signal });
  leaving.abort(); await new Response(second).text(); assert.equal(left, true);
  const route = readFileSync('app/api/analyst/information-domain/route.ts', 'utf8'); assert.match(route, /application\/x-ndjson/); assert.match(route, /no-transform/); assert(route.indexOf('assertInformationDomainConfigured(input)') < route.indexOf('streamRun('));
});

test('Information Domain reads pages and searches through the Browser Collector page and search paths, and keeps only article text', async () => {
  assert.equal(cleanArticle('Too short.'), '');
  assert.equal(cleanArticle(`Before you continue to Google ${'x'.repeat(500)}`), '');
  const body = `# Port reopens\n\n![chart](https://img.example.org/c.png) Read [the statement](https://operator.example.org/s) at https://operator.example.org/s now. ${'The terminal reopened after repairs. '.repeat(20)}`;
  const text = cleanArticle(body); assert.match(text, /^# Port reopens\n\nRead the statement at now\./); assert(!/https?:/.test(text)); assert(!text.includes('!['));
  assert(cleanArticle('Long sentence here. '.repeat(400)).length <= ARTICLE_CHARS + 2);
  assert.equal(articleText('rtrvr', { tabs: [{ url: 'https://other.example.org', content: 'other' }, { url: 'https://a.example.org/x', content: 'mine' }] }, 'https://a.example.org/x'), 'mine');
  assert.equal(articleText('notte', { markdown: 'markdown text' }, 'https://a.example.org/x'), 'markdown text');
  assert.equal(articleText('search1api', { results: { title: 'T', content: 'short', nested: { markdown: 'the longest text here' } } }, 'https://a.example.org/x'), 'the longest text here');
  const page = await readPage('https://reader.example.org/article', new AbortController().signal, 2);
  assert.equal(page.text, null); assert.deepEqual(page.calls.map(call => [call.provider, call.outcome, call.purpose, call.round]), [['rtrvr', 'not-configured', 'reading', 2], ['notte', 'not-configured', 'reading', 2], ['search1api', 'not-configured', 'reading', 2]]);
  const request = informationDomainRequestSchema.parse(idaRequest({ sources: { mode: 'open', include: [], exclude: ['blocked.example.org'] } }));
  const found = await searchWeb(request, 'port statement', new AbortController().signal, 3, 'follow-up');
  assert.deepEqual(found.sources, []); assert.deepEqual(found.calls.map(call => [call.provider, call.outcome, call.purpose, call.round]), [['notte', 'not-configured', 'follow-up', 3], ['search1api · Google', 'not-configured', 'follow-up', 3]]);
  const stopped = new AbortController(); stopped.abort(); assert.equal((await readPage('https://reader.example.org/article', stopped.signal, 2)).calls.length, 0);
});

test('Information Domain offers the Doctrinal Reference Directory read-only, only for the run\'s countries', async () => {
  assert.deepEqual(await doctrinalReferences([], async () => { throw new Error('not read'); }), { references: [], notice: '' });
  const rows = [{ Country: 'Laos', Document_Title: 'Law on Mass Media', Reference_URL_Source_Link: 'Official text: https://laws.example.gov.la/media.pdf', Document_Type_Category: 'Law', Publication_Date: '2016-11-17T00:00:00.000Z' }, { Country: 'Laos', Document_Title: 'Duplicate', Reference_URL_Source_Link: 'https://laws.example.gov.la/media.pdf' }, { Country: 'Laos', Document_Title: 'Insecure', Reference_URL_Source_Link: 'http://laws.example.gov.la/old' }];
  const loaded = await doctrinalReferences(['Laos', 'Atlantis'], async countries => { assert.deepEqual(countries, ['Laos', 'Atlantis']); return { rows, unmatched: ['Atlantis'] }; });
  assert.deepEqual(loaded.references, [{ country: 'Laos', title: 'Law on Mass Media', url: 'https://laws.example.gov.la/media.pdf', category: 'Law', publishedOn: '2016-11-17T00:00:00.000Z' }]);
  assert.match(loaded.notice, /Official country documents: 1 for Laos/); assert.match(loaded.notice, /No country code matched “Atlantis”/); assert.doesNotMatch(loaded.notice, /Doctrinal|Teable/);
  assert.match((await doctrinalReferences(['Laos'], async () => ({ rows: [], unmatched: [] }))).notice, /No official country document is on file for Laos/);
  const failed = await doctrinalReferences(['Laos'], async () => { throw new Error('secret'); }); assert.match(failed.notice, /could not be read/); assert(!failed.notice.includes('secret'));
  const store = readFileSync('lib/tracegrid/analyst/information-domain/pmesii-store.ts', 'utf8'); assert.match(store, /tblcZ5JjMcMn2H2aXBS/); assert.match(store, /'Active Baseline'/); assert.doesNotMatch(store, /INSERT|UPDATE|DELETE|createRecord|createLearningRecord/);
});

test('Information Domain writes nothing back: no learning, no Teable writes, no mission records', () => {
  const sources = folders('information-domain').flatMap(files);
  for (const path of sources) assert.doesNotMatch(readFileSync(path, 'utf8'), /createLearningRecord|createRuntimeRecord|stageOperationalContradiction|learningReceipt|missionId:|durable-store/, path);
});

test('Information Domain measures sentiment with GRIDICON on what the run read, and only assesses a target with enough independent sources', () => {
  const post = (id: string, author: string, text: string) => ({ id, url: `https://www.reddit.com/r/news/comments/${id}`, title: text, publisher: `${author} (reddit)`, publishedAt: new Date().toISOString(), conduit: 'signal-monitor' as const, provider: 'scrapecreators · reddit' });
  const angry = 'This port closure is a terrible, awful failure and the officials are lying to everyone about it.';
  const sources = [post('S1', 'u/a', angry), post('S2', 'u/b', angry), post('S3', 'u/c', angry), post('S4', 'u/a', angry), post('S5', 'u/d', 'The reopening is great news and we are happy and thankful for the workers.'),
    { ...post('S6', 'u/e', 'ສະບາຍດີ ທ່າເຮືອ ເປີດ ຄືນ ໃໝ່ ແລ້ວ ມື້ນີ້ ຂ່າວ'), title: 'ສະບາຍດີ ທ່າເຮືອ ເປີດ ຄືນ ໃໝ່ ແລ້ວ ມື້ນີ້ ຂ່າວ' },
    { id: 'S7', url: 'https://news.example.org/a', title: 'Port reopens', publisher: 'Public News', publishedAt: null, conduit: 'news-index' as const, provider: 'google-news', edition: 'English' }];
  const texts = new Map([['S7', 'The port authority said the terminal reopened on Monday after crane repairs. Workers welcomed the decision and traders expect a strong recovery in shipments.']]);
  const assessment = assessSentiment(sources, texts, { narratives: [{ title: 'Officials are lying', sourceUrls: [sources[0].url, sources[1].url, sources[2].url] }], actors: [{ name: 'Port authority', sourceUrls: [] }] });
  assert.equal(assessment.scored, 6); assert.equal(assessment.notMeasured, 1, 'Lao text is not measured'); assert.deepEqual(assessment.languages, ['eng']);
  const posts = assessment.targets.find(target => target.name === 'Social posts')!;
  assert.equal(posts.status, 'assessed'); assert.equal(posts.items, 5); assert.equal(posts.publishers, 4); assert.equal(posts.negative, 4); assert.equal(posts.positive, 1); assert(posts.meanCompound! < 0);
  assert.equal(posts.quotations.length, 3); assert.equal(posts.quotations[0].gridicon.english_regression_certified, true); assert.match(posts.quotations[0].gridicon.boundary_notice, /not evidence/); assert(posts.quotations.every(quotation => quotation.excerpt.length > 0 && quotation.sourceUrl.startsWith('https://')));
  const articles = assessment.targets.find(target => target.name === 'Articles read in full')!; assert.equal(articles.items, 1); assert.equal(articles.status, 'insufficient');
  const narrative = assessment.targets.find(target => target.kind === 'narrative')!; assert.equal(narrative.items, 3); assert.equal(narrative.status, 'insufficient', 'three posts are below the floor');
  assert(!assessment.targets.some(target => target.kind === 'actor'), 'a target with nothing measured is left out');
  // Only English is measured: Spanish, Dutch and Indonesian are not taken for English or guessed.
  assert.equal(isEnglish('The port authority said the terminal reopened on Monday and traders are pleased with the decision.'), true);
  assert.equal(isEnglish('Los comerciantes celebran la reapertura del puerto y no hubo incidentes en la zona de carga.'), false);
  assert.equal(isEnglish('De haven is maandag weer open gegaan en de handelaren zijn blij met het besluit van de stad.'), false);
  assert.equal(isEnglish('Pelabuhan dibuka kembali dan para pedagang senang dengan keputusan itu di kota ini.'), false); assert.equal(isEnglish('short'), false);
  const spanish = assessSentiment([post('S8', 'u/f', 'Los comerciantes celebran la reapertura del puerto y no hubo incidentes en la zona de carga.')], new Map(), {});
  assert.equal(spanish.scored, 0); assert.equal(spanish.notMeasured, 1);
  const caption = assessSentiment([{ ...post('S9', 'u/g', 'Great news today'), snippet: 'Great news today\nThe port reopened and everyone is happy about it.' }], new Map(), {});
  assert.equal(caption.targets[0].quotations[0].excerpt, 'Great news today\nThe port reopened and everyone is happy about it.', 'a caption is measured once, as written');
  assert.match(assessment.boundaryNotice, /not evidence/); assert.match(assessment.floor, /at least 5 measured items from at least 3 independent/);
  const sentiment = readFileSync('lib/tracegrid/analyst/information-domain/sentiment.ts', 'utf8'); assert.match(sentiment, /attachGridiconToHandoff/); assert.doesNotMatch(sentiment, /vader\/score|polarityScores|scoreWithGridicon|gridicon-score/, 'GRIDICON only through its sanctioned entry point');
});

test('Information Domain keeps confidence honest across rounds and checks: snapshots, contradictions, retries, lenient replies, depth, named pages and the directory', () => withAnalysisModel(async () => {
  let scenario = '', searchCalls: string[] = [], readCalls: string[] = [], rounds: { round: number; searchesRun: string[]; first?: { provider?: string; fullText?: string }; titles: string[] }[] = [];
  const judgment = (extra: Record<string, unknown>) => ({ judgment: 'The terminal reopened.', confidence: 'low', rationale: 'r', support: 'reporting', sourceIds: ['S1'], ...extra });
  const record = (bottomLine: unknown[], channels: Record<string, unknown[]> = {}) => ({ subject: 'port', bottomLine, soWhat: 'w', subEnvironments: [], narratives: [], actors: [], channels: { reception: [], control: [], outlets: [], measures: [], ...channels }, audiences: [], indicators: [], recommendations: [], gaps: [], limitations: [] });
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith('https://news.google.com/')) return new Response(feed(new Date(Date.now() - 3600_000).toUTCString()));
    if (url.endsWith('/models')) return Response.json({ models: [{ model: 'credit', isInstance: true }], defaults: { sm: 'credit' } });
    const body = JSON.parse(String(init?.body)), content = JSON.parse(body.messages[0].content);
    if (body.tool_choice.name === 'record_checks') {
      const ids = content.sources.map((item: { id: string }) => item.id);
      return toolReply('record_checks', { checks: content.entries.map((entry: { entry: string }) => ({ entry: entry.entry, status: scenario === 'contradicted' ? 'contradicted' : 'corroborated', sourceIds: ids.slice(0, 1), note: 'A source states otherwise.' })) });
    }
    rounds.push({ round: content.round, searchesRun: content.searchesRun, first: content.sources[0], titles: content.sources.map((item: { title: string }) => item.title) });
    const round = content.round;
    if (scenario === 'snapshot') return toolReply('record_information_environment', round === 1 ? record([judgment({ confidence: 'high' })]) : { summary: 'invalid' });
    if (scenario === 'contradicted') return toolReply('record_information_environment', record([judgment({ confidence: 'moderate', support: 'expert-context', sourceIds: [], verifyQuery: 'media ownership law' })]));
    if (scenario === 'retry') return toolReply('record_information_environment', record([judgment(round === 1 ? { evidenceNeeded: { read: [], search: ['retry me'] } } : {})]));
    if (scenario === 'lenient') return toolReply('record_information_environment', record([judgment({ sourceIds: ['S1 (the collector story about the reopening of the port terminal)', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9'], evidenceNeeded: null, verifyQuery: null })]));
    if (scenario === 'brief') return toolReply('record_information_environment', record([judgment({ sourceIds: ['S2'] }), judgment({ sourceIds: ['S2'] }), judgment({ sourceIds: ['S2'] }), judgment({ evidenceNeeded: { search: ['drop me'] } }), judgment({ evidenceNeeded: { search: ['drop me too'] } })]));
    if (scenario === 'named') return toolReply('record_information_environment', record([judgment({})]));
    return toolReply('record_information_environment', record([judgment({ sourceIds: ['S1'] })], { reception: [{ factor: 'Trust', effect: 'Low trust in state media.', support: 'expert-context', sourceIds: [], verifyQuery: 'q1' }, { factor: 'Religion', effect: 'The wat is the village hub.', support: 'expert-context', sourceIds: [], verifyQuery: 'q2' }], control: [{ mechanism: 'Licensing', description: 'Outlets need a license.', support: 'expert-context', sourceIds: [], verifyQuery: 'q3' }] }));
  };
  const search = async (_request: unknown, query: string, _signal: AbortSignal, round: number, purpose: 'follow-up' | 'verification' | 'collection' | 'reading' | 'reference') => {
    searchCalls.push(query);
    const call = (outcome: 'collected' | 'not-sent' | 'empty') => ({ conduit: 'browser-collector' as const, provider: 'notte', operation: '/search', outcome, returned: outcome === 'collected' ? 1 : 0, kept: 0, purpose, round });
    if (query === 'retry me' && searchCalls.filter(item => item === 'retry me').length === 1) return { sources: [], calls: [call('not-sent')], filtered: 0 };
    if (query === 'q3') return { sources: [], calls: [call('empty')], filtered: 2 };
    const url = query === 'q1' || query === 'q2' ? 'https://survey.example.org/shared' : `https://found.example.org/${encodeURIComponent(query)}`;
    return { sources: [{ url, title: `Result for ${query}`, publisher: 'Found', publishedAt: null, conduit: 'browser-collector' as const, provider: 'notte', purpose, round }], calls: [call('collected')], filtered: 0 };
  };
  const read = async (url: string, signal: AbortSignal, round: number) => { readCalls.push(url); return url.includes('collector.example.org') && scenario !== 'snapshot' ? unreadable(url, signal, round) : readable(url, signal, round); };
  const run = (name: string, overrides: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => {
    scenario = name; searchCalls = []; readCalls = []; rounds = [];
    return analyzeInformationDomain(informationDomainRequestSchema.parse(idaRequest({ facets: ['narratives'], ...overrides })), { readPmesii: noPmesii, prepareAgent: idaAgent, collect: oneStory, readReferences: noReferences, read, search, issue: fakeIssue, ...extra });
  };

  // High on a source read only after the last completed analysis is not met: the later round failed.
  const snapshot = await run('snapshot');
  assert.equal(snapshot.run.stop?.reason, 'incomplete'); assert.equal(snapshot.bottomLine[0].basis, 'incomplete'); assert.equal(snapshot.bottomLine[0].confidence, 'moderate'); assert.match(snapshot.bottomLine[0].rationale, /read in full after the last completed analysis/);

  // A source found by the check that contradicts a bottom-line judgment lowers it, and stays apart from its citations.
  const contradicted = await run('contradicted');
  const line = contradicted.bottomLine[0]; assert.equal(line.verification?.status, 'contradicted'); assert.equal(line.confidence, 'low'); assert.match(line.rationale, /Lowered to low/); assert.deepEqual(line.sourceUrls, []); assert.equal(line.verification?.sourceUrls?.length, 1); assert(contradicted.limitations.some(item => /1 judgment lowered to low confidence/.test(item)));

  // A search the window closed before sending is tried again, and only a search that ran is reported to the analyst.
  const retried = await run('retry');
  assert.deepEqual(searchCalls, ['retry me', 'retry me']); assert.deepEqual(rounds.map(item => [item.round, item.searchesRun]), [[1, []], [2, ['retry me']]]); assert.equal(retried.run.rounds.filter(item => item.analysed === false).length, 1);

  // Nulls, long descriptive ids and long id lists are trimmed, not failures.
  const lenient = await run('lenient');
  assert.deepEqual(lenient.bottomLine[0].sourceUrls, ['https://collector.example.org/story', 'https://news.google.com/rss/articles/verified']);

  // At Brief depth only the three judgments shown shape the reading.
  const brief = await run('brief', { depth: 'brief' });
  assert.equal(brief.bottomLine.length, 3); assert(!searchCalls.some(query => query.startsWith('drop me')));

  // Named pages are read in full before the first round; a directory document outside the named sources is withheld.
  const directory = async () => ({ references: [{ country: 'Jordan', title: 'Press law', url: 'https://laws.example.gov.jo/press.pdf', category: 'Law', publishedOn: '2012-01-01' }], notice: 'Doctrinal Reference Directory: 1 official document for Jordan.' });
  const named = await run('named', { sources: { mode: 'restricted', include: ['https://www.cbsnews.com/live-updates/port-story', 'reuters.com'], exclude: [] } }, { readReferences: directory });
  assert.equal(rounds[0].first?.provider, 'named by analyst'); assert(rounds[0].first?.fullText, 'read before round 1');
  assert.equal(named.sources[0].url, 'https://www.cbsnews.com/live-updates/port-story'); assert.equal(named.sources[0].read, 'full'); assert(!named.sources.some(source => source.conduit === 'reference-directory'));
  assert(named.limitations.some(item => /1 official country document was not offered because you limited the run to named sources/.test(item)));

  // Named links: read over https without the fragment, once each; a link with session parameters is not used; a page that
  // could not be read is not offered to the analyst.
  const links = ['http://WWW.Example.org/live/story#update-3', 'https://www.example.org/live/story', 'https://www.example.org/watch?session=abc', 'https://blocked.example.org/unreadable-page'];
  const namedRun = await run('named', { sources: { mode: 'restricted', include: links, exclude: [] } }, { read: async (url: string, signal: AbortSignal, round: number) => { readCalls.push(url); return url.includes('unreadable') ? unreadable(url, signal, round) : readable(url, signal, round); } });
  assert.deepEqual(readCalls.filter(url => url.includes('example.org/live/story')), ['https://www.example.org/live/story']);
  assert.deepEqual(namedRun.sources.filter(source => source.provider === 'named by analyst').map(source => [source.url, source.read]), [['https://www.example.org/live/story', 'full'], ['https://blocked.example.org/unreadable-page', 'unreadable']]);
  assert(rounds.length > 0 && rounds.every(item => !item.titles.includes('blocked.example.org/unreadable-page')), 'an unread named page is not offered to the analyst');
  // A refused link is reported by its host and path only: its query may hold the credential that refused it.
  assert(namedRun.limitations.some(item => /Not used: example\.org \(page \/watch\)\. A named link must be a public https page/.test(item)));
  assert(!JSON.stringify(namedRun.limitations).includes('session=abc')); assert(!issuedReports.at(-1)!.document.includes('session=abc')); assert(namedRun.limitations.some(item => /could not be read in full were not offered to the analyst: blocked\.example\.org\/unreadable-page/.test(item)));
  assert.deepEqual(splitEntries('laotiantimes.com, Vientiane Times\nhttps://wyborcza.pl/7,75399,30123456,title.html\nhttps://a.example.org/x, https://b.example.org/y'), ['laotiantimes.com', 'Vientiane Times', 'https://wyborcza.pl/7,75399,30123456,title.html', 'https://a.example.org/x', 'https://b.example.org/y']);

  // Near the ceiling the round window is whole milliseconds (Node rejects a fractional timer).
  let tick = 0;
  const fractional = await run('retry', {}, { ceilingMs: 125_000, now: () => Date.now() + (tick += 0.37) });
  assert(fractional.run.rounds.length >= 1);

  // Two checks that find the same page read it once; results outside the allowed sources get their own note.
  const checked = await run('dedupe', { facets: ['channels'] });
  assert.equal(readCalls.filter(url => url === 'https://survey.example.org/shared').length, 1);
  assert.deepEqual(checked.channels.reception.map(entry => entry.verification?.status), ['corroborated', 'corroborated']);
  assert.equal(checked.channels.control[0].verification?.status, 'unverified'); assert.match(checked.channels.control[0].verification?.note ?? '', /fell outside the sources you allowed/);
}));
