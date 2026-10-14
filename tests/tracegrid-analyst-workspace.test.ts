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
import { expertScope, informationDomainRequestSchema } from '../lib/tracegrid/analyst/information-domain/contract';
import { translateText } from '../lib/tracegrid/analyst/translator/service';
import { searchSocialPosts } from '../lib/tracegrid/analyst/social-research/service';
import { analyzeInformationDomain } from '../lib/tracegrid/analyst/information-domain/service';
import { autoMatchText, countryPmesiiContext, longestMatches } from '../lib/tracegrid/analyst/information-domain/pmesii';
import { collectPublicSources, editionsFor, matchesSource } from '../lib/tracegrid/analyst/information-domain/sources';
import { expertAgentState, prepareExpertAgent } from '../lib/tracegrid/analyst/information-domain/expert';
import { collectFromConduits, conduitsFor, dateOf, itemsFrom, merge, scrapeItem, socialAccounts } from '../lib/tracegrid/analyst/information-domain/collectors';
import { citeSources, sourceIdsIn, stripLinks } from '../lib/tracegrid/analyst/information-domain/service';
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
          // Owner request, 2026-10-14: Information Domain Analysis has Axiom Forge build its expert analyst for each run, through the organic agent generator only.
          const expertAgent = source === 'lib/tracegrid/analyst/information-domain/expert.ts' && specifier === '@/lib/tracegrid/conductor/axiom-organic';
          // Owner request, 2026-10-14: it collects through the Browser Collector and Signal Monitor base reads a mission uses, in the same order.
          const collectorBase = source === 'lib/tracegrid/analyst/information-domain/collectors.ts' && ['@/lib/tracegrid/agents/public-page-initial', '@/lib/tracegrid/agents/signal-monitor-base', '@/lib/tracegrid/provider-catalog'].includes(specifier);
          const studioEntry = source === 'app/(analyst)/analyst/intelligence-report/page.tsx' && ['@/vendor/writing-studio/components/writing-studio-workspace', '@/vendor/writing-studio/studio-styles', '@/vendor/writing-studio/lib/workspace-actions'].includes(specifier);
          const allowed = specifier.startsWith(`@/lib/tracegrid/analyst/${tool}/`) || PLATFORM.includes(specifier) || countryReferenceRead || expertAgent || collectorBase || studioEntry || tool === 'sentiment' && GRIDICON.includes(specifier);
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
  assert.deepEqual(context.cells.map(cell => cell.status), ['current', 'unassessed', 'stale']); assert.deepEqual(context.countries, ['Ukraine']); assert.equal(context.cells[0].asOf, row.As_Of); assert.match(context.notice, /does not overwrite/);
  // Without a Country, the subject and region are matched. Ambiguous names are held back and a name inside a longer match is not loaded.
  const georgia = await countryPmesiiContext(informationDomainRequestSchema.parse(idaRequest({ subject: 'Georgia election narratives', country: undefined, region: 'Caucasus' })), async (subject, country) => { assert.equal(subject, '0 election narratives caucasus'); assert.equal(country, undefined); return [{ ...row, Country: 'Georgia' }]; });
  assert.deepEqual(georgia.cells, []); assert.match(georgia.notice, /“Georgia” can refer to more than one place or thing, so no Country PMESII table was loaded automatically/);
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

test('Information Domain applies the expert agent in one app-credit structured call, validates citations and support, limits facets and discloses gaps', async () => {
  const original = globalThis.fetch, env = { base: process.env.TEABLE_AI_API_BASE_URL, key: process.env.TEABLE_AI_API_KEY };
  process.env.TEABLE_AI_API_BASE_URL = 'https://analysis.example.test'; process.env.TEABLE_AI_API_KEY = 'analysis-test-key';
  const source = 'https://news.google.com/rss/articles/verified'; let mode = 'ok', calls = 0, agents = 0;
  const cite = (id = 'S1') => ({ support: 'reporting', sourceIds: [id] });
  const agent = async (request: Parameters<typeof prepareExpertAgent>[0]) => { agents++; return { scope: expertScope(request)!, generator: 'axiom-forge' as const, model: 'credit', system: '[AGENT SYSTEM ARCHITECTURE] Country expert: Jordan.', doctrine: '[AGENT BEHAVIORAL DOCTRINE]', spec: '[AGENT SPECIFICATION SUMMARY]', notice: "Axiom Forge built this run's analyst. Country expert: Jordan.", generatedAt: new Date().toISOString() }; };
  globalThis.fetch = async (input, init) => {
    const url = String(input); assert(!url.includes('analysis-test-key'));
    if (url.startsWith('https://news.google.com/')) return new Response(mode === 'empty' ? '<rss><channel/></rss>' : feed(new Date(Date.now() - 3600_000).toUTCString()));
    if (url.endsWith('/models')) {
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer analysis-test-key');
      return Response.json({ models: [{ model: 'personal', isInstance: false }, ...(mode === 'no-instance' ? [] : [{ model: 'larger-credit', isInstance: true }, { model: 'credit', isInstance: true }])], defaults: { md: 'larger-credit', sm: 'credit' } });
    }
    assert(url.endsWith('/v1/messages')); calls++;
    const body = JSON.parse(String(init?.body)); assert.equal(body.model, 'credit'); assert.equal(body.tool_choice.name, 'record_information_environment'); assert.equal(new Headers(init?.headers).get('x-api-key'), 'analysis-test-key'); assert.match(body.system, /untrusted data/); assert.match(body.system, /Sentiment is unavailable/); assert.match(body.system, /lawful, attributable and truthful/); assert(!String(init?.body).includes('analysis-test-key'));
    const content = JSON.parse(body.messages[0].content); assert.deepEqual(content.sources.map((item: { id: string }) => item.id), ['S1', 'S2']); assert.equal(content.sources[0].conduit, 'browser-collector'); assert(!('url' in content.sources[0])); assert.equal(content.agentArchitecture.expertScope.label, 'Country expert: Jordan'); assert.match(content.agentArchitecture.system, /AGENT SYSTEM ARCHITECTURE/); assert.equal(content.entriesPerSection, 5); assert.equal(body.max_tokens, 6000); assert.equal(body.thinking, undefined); assert.equal(body.tools[0].input_schema.$schema, undefined); assert.equal(body.tools[0].input_schema.type, 'object');
    if (mode === '429') return Response.json({ type: 'error', error: { type: 'rate_limit_error', message: 'analysis-test-key' } }, { status: 429 });
    const record = {
      subject: 'provider changed subject', bottomLine: [{ judgment: 'The port reopening is reported by one publisher.', confidence: 'low', rationale: 'Single headline.', ...cite(mode === 'bad-url' ? 'S99' : 'S1') }],
      soWhat: 'Partner engagement can cite the reopening once confirmed.', subEnvironments: [],
      narratives: [{ title: 'Reopening', sponsor: 'Port authority', claim: 'Public News reports a reopening.', themes: [], vehicles: [], targetAudiences: [], ...(mode === 'uncited' ? { support: 'reporting', sourceIds: [] } : cite()) }],
      actors: [{ name: 'Port authority', type: 'state', role: 'Mentioned by a source', ...cite() }],
      channels: { reception: [{ factor: 'Trust in state media', effect: 'Expert context only. See https://example.org/x for more.', support: 'expert-context', sourceIds: [] }], control: [], outlets: [], measures: [] },
      audiences: [], indicators: [], recommendations: [{ action: 'Confirm the reopening before engagement.', rationale: 'One headline.', risks: 'Delay.', performanceIndicators: ['Confirmation obtained'], effectIndicators: [], confidence: 'moderate', ...cite() }],
      gaps: [{ gap: 'No second source', impact: 'Low confidence' }], limitations: ['No full article text.'],
    };
    return Response.json({ id: 'msg_1', type: 'message', role: 'assistant', model: 'credit', stop_reason: 'tool_use', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'tool_use', id: 'tool_1', name: 'record_information_environment', input: mode === 'invalid' ? { summary: 'Unsupported' } : record }] });
  };
  try {
    const input = informationDomainRequestSchema.parse(idaRequest({ facets: ['narratives', 'sentiment', 'recommendations'] }));
    const none = async () => ({ countries: [], cells: [], readAt: new Date().toISOString(), notice: 'No country matched.' });
    const collector = async () => ({ sources: [{ url: 'https://collector.example.org/story', title: 'Collector story', publisher: 'Collector News', publishedAt: null, conduit: 'browser-collector' as const, provider: 'search1api · Reuters' }], calls: [{ conduit: 'browser-collector' as const, provider: 'notte', operation: '/search', outcome: 'not-configured' as const, returned: 0, kept: 0 }], notes: [], conduits: ['browser-collector' as const] });
    const run = () => analyzeInformationDomain(input, none, agent, collector);
    const result = await run(); assert.equal(calls, 1); assert.equal(agents, 1); assert.equal(result.subject, 'port'); assert.equal(result.narratives.length, 1); assert.deepEqual(result.actors, []); assert.deepEqual(result.channels.reception, []); assert.equal(result.recommendations.length, 1); assert.equal(result.agent.generator, 'axiom-forge'); assert.equal(result.analysisModel, 'credit');
    assert(result.limitations.some(item => /Sentiment was requested/.test(item))); assert(result.limitations.some(item => /Axiom Forge built/.test(item))); assert.equal(result.sources.length, 2); assert.equal(result.sources[0].id, 'S1'); assert.equal(result.narratives[0].sourceUrls[0], 'https://collector.example.org/story'); assert(result.limitations.some(item => /No credential is configured for: Browser Collector notte/.test(item))); assert.equal(result.pmesii.cells.length, 0); assert.equal(result.gaps.length, 1);
    const withChannels = await analyzeInformationDomain({ ...input, facets: ['channels'] }, none, agent, collector); assert.equal(withChannels.channels.reception[0].effect, 'Expert context only. See for more.'); assert(withChannels.limitations.some(item => /Links written into the analysis text were removed/.test(item))); assert.equal(withChannels.channels.reception.length, 1); assert.deepEqual(withChannels.recommendations, []); assert(withChannels.limitations.some(item => /1 entry rests on the analyst's expert context/.test(item)));
    mode = 'uncited'; const uncited = await run(); assert.deepEqual(uncited.narratives, []); assert(uncited.limitations.some(item => /1 entry was removed because it cited no collected source/.test(item)));
    for (const [failure, status] of [['bad-url', 502], ['invalid', 502], ['429', 429], ['no-instance', 503]] as const) { mode = failure; const before = calls; await assert.rejects(run, hasFailure(status)); assert(calls - before <= 1, 'no retries'); }
    { mode = 'empty'; const agentsAtEmpty = agents; await assert.rejects(() => analyzeInformationDomain(input, none, agent, async () => ({ sources: [], calls: [], notes: [], conduits: ['browser-collector' as const] })), hasFailure(422)); assert.equal(agents, agentsAtEmpty, 'no expert agent without sources'); }
    delete process.env.TEABLE_AI_API_KEY; await assert.rejects(run, hasFailure(503));
    const before = calls, agentsBefore = agents;
    const sentimentOnly = await analyzeInformationDomain({ ...input, facets: ['sentiment'] }, none, agent, collector);
    assert.equal(calls, before); assert.equal(agents, agentsBefore); assert.deepEqual(sentimentOnly.sources, []); assert.deepEqual(sentimentOnly.narratives, []); assert.match(sentimentOnly.soWhat, /not assessed/); assert.equal(sentimentOnly.agent.generator, 'tracegrid-local');
  } finally {
    globalThis.fetch = original;
    if (env.base === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = env.base;
    if (env.key === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = env.key;
  }
});

test('Information Domain collects through the collectors a mission would use, in the same order, and reports every call', async () => {
  const request = (overrides: Record<string, unknown> = {}) => informationDomainRequestSchema.parse(idaRequest(overrides));
  assert.deepEqual(socialAccounts(request({ actors: { mode: 'named', names: ['@presstv (X)', 'YouTube @al-jazeera-english', 'PRC', '@nobody', 'Pinterest @board'] } })), { accounts: [{ handle: 'presstv', platform: 'twitter' }, { handle: 'al-jazeera-english', platform: 'youtube' }], skipped: ['@nobody', 'Pinterest @board'] });
  assert.deepEqual(socialAccounts(request({ actors: { mode: 'named', names: ['Truth Social @someone.', 'Bluesky @al-jazeera.bsky.social'] } })).accounts, [{ handle: 'someone', platform: 'truthsocial' }, { handle: 'al-jazeera.bsky.social', platform: 'bluesky' }]);
  assert.equal(conduitsFor(request({ facets: ['channels'] })).social, false); assert.equal(conduitsFor(request({ facets: ['narratives'] })).social, true);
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
    const browserOnly = await collectFromConduits(request({ facets: ['channels'] }), new AbortController().signal);
    assert.deepEqual(browserOnly.conduits, ['browser-collector']); assert(browserOnly.notes.some(note => /Social platforms were not searched/.test(note)));
  } finally { for (const [name, value] of Object.entries(keys)) if (value === undefined) delete process.env[name]; else process.env[name] = value; }
});

test('Information Domain maps cited source ids, drops uncited reporting and strips links from prose', () => {
  const sources = [{ id: 'S1', url: 'https://a.example.org/1', title: 'One', publisher: 'A', publishedAt: null, conduit: 'news-index' as const, provider: 'google-news' }];
  const base = { subject: 's', soWhat: 'w', subEnvironments: [], narratives: [], actors: [], channels: { reception: [], control: [], outlets: [], measures: [] }, audiences: [], indicators: [], recommendations: [], gaps: [], limitations: [] };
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
