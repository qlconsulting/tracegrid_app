import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { evidenceCorpus, readBrief, sameAddress } from '../lib/tracegrid/analyst/social-research/brief';
import { accountsOf, collectAgents, extractMedia, itemsFrom, mediaLinks, mediaShapes, numbered, pageOf, readCollectedPage, urlRead, type AgentBatch } from '../lib/tracegrid/analyst/social-research/collectors';
import { auditBrief, auditEvidence, checkBrief, quoted } from '../lib/tracegrid/analyst/social-research/conductor';
import { RESEARCH_PLATFORMS, platformOfUrl, publicUrl, researchSubject, socialResearchRequestSchema } from '../lib/tracegrid/analyst/social-research/contract';
import { socialResearchDeck } from '../lib/tracegrid/analyst/social-research/deck';
import { createResearchJob, jobOf, readResearchJob, researchStatus, retryAfter, waitForResearch } from '../lib/tracegrid/analyst/social-research/localtry';
import { renderSocialResearchReport, socialResearchReport } from '../lib/tracegrid/analyst/social-research/report';
import { outcomeOf, runSocialResearch } from '../lib/tracegrid/analyst/social-research/service';
import { resultLine } from '../lib/tracegrid/analyst/social-research/stream';
import { parseDeck } from '../lib/tracegrid/briefing-deck/spec';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import type { BriefEvidence } from '../lib/tracegrid/analyst/social-research/brief';

/* Social Research on the LocalTry Social Research API (owner direction, 2026-10-16). */

const KEY = 'ltr_test_secret_key_never_shown';
const hasFailure = (status: number, code?: string) => (error: unknown) => error instanceof RuntimeFailure && error.status === status && (!code || error.code === code);

const ANALYSIS = {
  summary: 'Posts about the port strike centre on delayed shipments [E1]; one outlet reports talks resumed [E2].',
  keyThemes: [{ theme: 'Delays', description: 'Shippers report two-week delays', evidenceIds: ['E1'] }, 'Union statements circulate widely [E3]'],
  audienceSignals: { reach: 'Posts drew 12,400 likes across the sample', tone: 'Frustrated' },
  collectorScore: 100,
  evidence: [
    { id: 'E1', url: 'https://www.reddit.com/r/logistics/comments/abc/port_strike/', title: 'Port strike thread', publisher: 'r/logistics', publishedAt: '2026-10-12T10:00:00Z', excerpt: 'Our containers are now two weeks late because of the strike. 12,400 likes on the union post.' },
    { id: 'E2', url: 'https://news.example.org/port-talks', title: 'Port talks resume', publisher: 'Example News', date: '2026-10-13', snippet: 'Negotiators returned to the table on Monday, the port authority said.' },
    { id: 'E3', url: 'https://x.com/union/status/1', title: 'Union statement', publisher: '@union', excerpt: 'We will not return until the contract is signed.' },
    { id: 'E4', url: 'http://localhost/internal', title: 'internal', excerpt: 'ignored' },
    { id: 'E5', url: 'https://www.reddit.com/r/logistics/comments/abc/port_strike?utm=1', title: 'Duplicate', excerpt: 'same page' },
  ],
  claims: [
    { claim: 'Talks between the union and the port authority resumed on Monday.', status: 'supported', evidenceIds: ['E2'], quotations: ['Negotiators returned to the table on Monday'] },
    { claim: 'The strike will end this week.', status: 'supported', evidenceIds: ['E3'], quotations: ['the strike ends Friday'] },
    { claim: 'Shipments are delayed by two weeks.', status: 'unverified', evidenceIds: ['E1'] },
    { claim: 'LocalTry collector score was 100%.', status: 'supported', evidenceIds: ['E1'], quotations: [] },
  ],
  researchQuality: { mode: 'quick', coverage: '3 sources on 2 platforms', limitations: ['X limited to indexed posts'] },
  deepResearch: { followUpSearches: [{ query: 'port strike talks' }], remainingGaps: ['No statement from the port operator'] },
  creative: { hooks: ['Why your parcel is late: the port strike explained'], platformCopy: [{ platform: 'instagram', copy: 'Boost your brand with our logistics SaaS' }], status: 'complete' },
};

test('the request contract mirrors the research panel: discover or collect, one platform, quick or deep', () => {
  assert.deepEqual([...RESEARCH_PLATFORMS], ['web', 'instagram', 'facebook', 'tiktok', 'youtube', 'reddit', 'linkedin', 'pinterest', 'bluesky', 'x']);
  const discover = socialResearchRequestSchema.parse({ mode: 'discover', platform: 'reddit', query: ' port strike ', depth: 'deep', limit: 30, briefingDeck: true });
  assert.deepEqual(discover, { mode: 'discover', platform: 'reddit', query: 'port strike', depth: 'deep', limit: 30, briefingDeck: true, includeMedia: false });
  assert.deepEqual(socialResearchRequestSchema.parse(discover), discover, 'a parsed request parses again unchanged');
  const collect = socialResearchRequestSchema.parse({ mode: 'collect-url', url: 'https://www.instagram.com/p/abc123/', platform: 'web' });
  assert.deepEqual([collect.platform, collect.url, collect.query], ['instagram', 'https://www.instagram.com/p/abc123/', undefined], 'the platform is the address\'s own');
  assert.equal(researchSubject(collect), 'instagram.com/p/abc123');
  assert.equal(platformOfUrl('https://twitter.com/union/status/1'), 'x');
  assert.equal(platformOfUrl('https://news.example.org/story'), 'web');
  for (const bad of ['ftp://x.com/a', 'https://user:pw@x.com/a', 'https://10.0.0.4/a', 'https://x.com:8443/a', 'https://intranet/a']) assert.equal(publicUrl(bad), null, bad);
  assert.throws(() => socialResearchRequestSchema.parse({ mode: 'collect-url', url: 'not a url' }));
  assert.throws(() => socialResearchRequestSchema.parse({ query: 'port', limit: 51 }));
  assert.throws(() => socialResearchRequestSchema.parse({ query: 'port', extra: 1 }));
});

test('the research job is created once with the key only in its header, and read until its brief is ready', async () => {
  const original = globalThis.fetch;
  const calls: { method: string; url: string; body?: string }[] = [];
  let reads = 0, mode = 'ok';
  globalThis.fetch = async (input, init) => {
    const url = String(input), headers = new Headers(init?.headers);
    calls.push({ method: init?.method ?? 'GET', url, body: typeof init?.body === 'string' ? init.body : undefined });
    assert.equal(headers.get('authorization'), `Bearer ${KEY}`); assert(!url.includes(KEY)); assert.equal(init?.redirect, 'manual');
    if (mode === '429') return new Response('{}', { status: 429, headers: { 'retry-after': '20' } });
    if (mode === '409') return Response.json({ error: 'missing primary provider' }, { status: 409 });
    if (mode === 'network') throw new Error(KEY);
    if (init?.method === 'POST') return Response.json({ id: 'job_9', pollUrl: 'https://localtry.com/api/v1/research/jobs/job_9', state: 'queued', analysisStatus: 'pending', billing: 'workspace_ai' }, { status: 202 });
    reads++;
    if (reads === 1 || reads < 0) return Response.json({ id: 'job_9', state: 'running', analysisStatus: 'pending' });
    if (reads === 2) return new Response('{}', { status: 429, headers: { 'retry-after': '10' } });
    if (reads === 3) throw new Error('socket hang up');
    return Response.json({ job: { id: 'job_9', state: 'succeeded', analysisStatus: 'succeeded', analysis: ANALYSIS } });
  };
  try {
    const job = await createResearchJob({ query: 'port strike', platform: 'reddit', limit: 20, depth: 'quick' }, KEY, AbortSignal.timeout(5_000));
    assert.equal(job.id, 'job_9');
    assert.deepEqual(JSON.parse(calls[0].body ?? '{}'), { query: 'port strike', platform: 'reddit', limit: 20, depth: 'quick' }, 'only the documented fields');
    assert.equal(calls[0].url, 'https://localtry.com/api/v1/research/jobs');
    const waits: number[] = [];
    const ready = await waitForResearch('job_9', KEY, { signal: AbortSignal.timeout(5_000), until: Date.now() + 60_000, pollMs: 12_000, pause: async ms => { waits.push(ms); } });
    assert.equal(researchStatus(ready!), 'succeeded');
    assert.deepEqual(waits, [12_000, 12_000, 10_000, 12_000], 'the poll interval, the service\'s Retry-After, then a retry after no answer');
    assert(calls.slice(1).every(call => call.url === 'https://localtry.com/api/v1/research/jobs/job_9'), 'reads go by job id to the fixed origin, never the pollUrl');
    assert.equal(calls.filter(call => call.method === 'POST').length, 1, 'the job is never created twice');
    // Not ready by the deadline: null, so the caller keeps its checkpoint.
    reads = -1_000;
    let clock = Date.now();
    assert.equal(await waitForResearch('job_9', KEY, { signal: AbortSignal.timeout(5_000), until: clock + 30_000, pollMs: 12_000, now: () => clock, pause: async ms => { clock += ms; } }), null, 'still running when the deadline passes');
    assert.equal(reads, -998, 'two reads fit before the deadline');
    mode = '429'; await assert.rejects(() => createResearchJob({ query: 'q', platform: 'web', depth: 'quick' }, KEY, AbortSignal.timeout(1_000)), hasFailure(429, 'task_busy'));
    mode = '409'; await assert.rejects(() => createResearchJob({ query: 'q', platform: 'web', depth: 'quick' }, KEY, AbortSignal.timeout(1_000)), hasFailure(503, 'not_configured'));
    mode = 'network';
    await assert.rejects(() => createResearchJob({ query: 'q', platform: 'web', depth: 'quick' }, KEY, AbortSignal.timeout(1_000)), (error: unknown) => error instanceof RuntimeFailure && !error.message.includes(KEY) && /second run is charged/.test(error.message));
    const unanswered = await readResearchJob('job_9', KEY, AbortSignal.timeout(1_000)).catch(error => error);
    assert(unanswered instanceof RuntimeFailure && unanswered.unanswered, 'a read with no answer is retried, not fatal');
    await assert.rejects(() => createResearchJob({ query: 'q', platform: 'web', depth: 'quick' }, '', AbortSignal.timeout(1_000)), hasFailure(503, 'not_configured'));
  } finally { globalThis.fetch = original; }
  assert.equal(retryAfter(new Headers({ 'retry-after': '1' })), 10_000);
  assert.equal(jobOf({ id: 'bad id!' }), null);
  assert.equal(researchStatus({ id: 'j', state: 'failed', analysisStatus: '', analysis: null, analysisError: '' }), 'failed');
});

test('the brief is read by kind: public evidence deduplicated and numbered, claims with their citations, service internals left out', () => {
  const brief = readBrief(ANALYSIS);
  assert.deepEqual(brief.evidence.map(item => [item.id, item.social, item.publisher]), [['S1', true, 'r/logistics'], ['S2', false, 'Example News'], ['S3', true, '@union']], 'the local address and the duplicate are dropped');
  assert.equal(brief.evidence[1].date, '2026-10-13T00:00:00.000Z');
  assert.equal(brief.summary, 'Posts about the port strike centre on delayed shipments [S1]; one outlet reports talks resumed [S2].');
  assert.deepEqual(brief.findings.map(finding => [finding.section, finding.evidenceIds]), [['Key themes', ['S1']], ['Key themes', ['S3']], ['Audience signals', []], ['Audience signals', []]]);
  assert.equal(brief.findings[0].text, 'Delays: Shippers report two-week delays');
  assert.equal(brief.findings[2].text, 'Reach: Posts drew 12,400 likes across the sample');
  assert.deepEqual(brief.claims.map(claim => [claim.id, claim.status, claim.evidenceIds]), [['C1', 'supported', ['S2']], ['C2', 'supported', ['S3']], ['C3', 'unverified', ['S1']], ['C4', 'supported', ['S1']]]);
  assert.deepEqual([brief.quality.mode, brief.quality.coverage, brief.quality.limitations], ['quick', '3 sources on 2 platforms', ['X limited to indexed posts']]);
  assert.deepEqual([brief.followUps, brief.gaps], [['port strike talks'], ['No statement from the port operator']]);
  assert.deepEqual(brief.creative.map(item => [item.kind, item.text]), [['Hook', 'Why your parcel is late: the port strike explained'], ['Platform copy', 'Boost your brand with our logistics SaaS']]);
  assert(!JSON.stringify(brief).includes('collectorScore'));
  assert.equal(sameAddress('https://www.Reddit.com/r/a/comments/b/'), sameAddress('https://reddit.com/r/a/comments/b?utm=x#top'));
  assert.deepEqual(readBrief(null), { ...readBrief({}), evidence: [] });
});

test('the Mission Conductor removes what is irrelevant or unsupported before anything else is collected, and never raises a claim', async () => {
  const brief = readBrief(ANALYSIS);
  assert(quoted('Negotiators returned to the table on Monday', ['Negotiators returned to the table on Monday, the port authority said.']));
  assert(quoted('“returned … port authority said”', ['Negotiators returned to the table on Monday, the port authority said.']));
  assert(!quoted('the strike ends Friday', ['We will not return until the contract is signed.']));
  const checked = checkBrief(brief);
  assert.deepEqual(checked.brief.claims.map(claim => [claim.id, claim.status, claim.quotes.length]), [['C1', 'supported', 1], ['C2', 'unverified', 0], ['C3', 'unverified', 0]], 'a quotation not in its source is dropped and its claim lowered; text about the service is removed');
  assert.deepEqual([checked.removed.claims, checked.removed.quotes, checked.removed.serviceText, checked.lowered], [1, 1, 1, 1]);
  const request = socialResearchRequestSchema.parse({ query: 'port strike', platform: 'reddit' });
  let content: Record<string, unknown> = {};
  const call = (async (_model: unknown, input: { content: unknown }) => {
    content = input.content as Record<string, unknown>;
    return { summaryRelevant: true, evidence: [{ id: 'S1', keep: true }, { id: 'S2', keep: true }, { id: 'S3', keep: true }], claims: [{ id: 'C1', keep: true, status: 'supported' }, { id: 'C2', keep: true, status: 'supported' }, { id: 'C3', keep: false, reason: 'off topic' }], findings: [{ id: 'F3', keep: false, reason: 'marketing' }], creative: [{ id: 'K2', keep: false, reason: 'product promotion' }] };
  }) as never;
  const audit = await auditBrief({ request, brief, model: { baseURL: 'https://ai.example', apiKey: 'k', model: 'm' }, signal: AbortSignal.timeout(5_000), deadline: Date.now() + 60_000, call });
  assert(audit.ran);
  assert.deepEqual((content.claims as { id: string; status: string }[]).map(claim => claim.status), ['supported', 'unverified', 'unverified'], 'the audit sees TraceGrid\'s own checks applied first');
  assert.deepEqual(audit.brief.claims.map(claim => [claim.id, claim.status]), [['C1', 'supported'], ['C2', 'unverified']], 'the audit cannot raise C2 back to supported');
  assert.deepEqual(audit.brief.findings.map(finding => finding.id), ['F1', 'F2', 'F4']);
  assert.deepEqual(audit.brief.creative.map(item => item.id), ['K1']);
  assert.deepEqual([audit.removed.claims, audit.removed.findings, audit.removed.creative, audit.removed.evidence], [2, 1, 1, 0]);
  assert.match(audit.notes.join(' '), /kept what bears on the inquiry/);
  // An audit that would remove every source is set aside; one that cannot run leaves TraceGrid's checks in place.
  const wipe = await auditBrief({ request, brief, model: { baseURL: 'https://ai.example', apiKey: 'k', model: 'm' }, signal: AbortSignal.timeout(5_000), deadline: Date.now() + 60_000, call: (async () => ({ evidence: [{ id: 'S1', keep: false }, { id: 'S2', keep: false }, { id: 'S3', keep: false }], claims: [], findings: [], creative: [] })) as never });
  assert.equal(wipe.brief.evidence.length, 3); assert.match(wipe.notes.join(' '), /set aside/);
  const none = await auditBrief({ request, brief, model: null, signal: AbortSignal.timeout(5_000), deadline: Date.now() + 60_000 });
  assert.equal(none.ran, false); assert.equal(none.brief.claims.length, 3); assert.match(none.notes.join(' '), /not configured/);
  const failed = await auditBrief({ request, brief, model: { baseURL: 'https://ai.example', apiKey: 'k', model: 'm' }, signal: AbortSignal.timeout(5_000), deadline: Date.now() + 60_000, call: (async () => { throw new RuntimeFailure('provider_error', 'The Mission Conductor returned an invalid research review.', 502); }) as never });
  assert.equal(failed.ran, false); assert.match(failed.notes.join(' '), /could not be completed/);
});

test('the Browser Collector and the Signal Monitor are dispatched together, each batch handed back as it lands, through the agents\' own base reads', async () => {
  const discover = socialResearchRequestSchema.parse({ query: 'port strike @fnv_haven', platform: 'x' });
  assert.deepEqual(accountsOf(discover), [{ handle: 'fnv_haven', platform: 'twitter' }], 'a handle in the query is an account the Signal Monitor follows');
  assert.deepEqual(accountsOf(socialResearchRequestSchema.parse({ mode: 'collect-url', url: 'https://www.tiktok.com/@reporter/video/123' })), [{ handle: 'reporter', platform: 'tiktok' }]);
  assert.deepEqual(accountsOf(socialResearchRequestSchema.parse({ query: 'port strike' })), [], 'the public web names no account');
  const order: string[] = [];
  let releaseBrowser!: () => void;
  const browserGate = new Promise<void>(resolve => { releaseBrowser = resolve; });
  const deps = {
    socialCrawlKey: 'crawl-key', scrapeKey: 'scrape-key',
    publicPage: (async (input: { job: { kind: string; query?: string } }) => {
      assert.equal(input.job.kind, 'search'); assert.equal(input.job.query, 'port strike @fnv_haven');
      await browserGate;
      return { calls: [
        { provider: 'notte', method: 'POST', url: 'https://api.notte.cc/search', status: 200, collected: true, kept: { results: [{ url: 'https://www.ft.com/content/rotterdam', title: 'Dockworkers hold out', snippet: 'The dispute turns on pay.', publishedAt: '2026-10-12T17:30:00Z' }, { url: 'https://evil.example/logo.png', title: 'x' }] } },
        { provider: 'search1api', method: 'POST', url: 'https://api.search1api.com/search', status: 0, collected: false, kept: null, reason: 'no-credential' as const },
      ], mcpToolIds: [], findings: true, exhausted: false, noFindings: false, followOn: true };
    }) as never,
    signalBase: (async (input: { handle: string; platforms: string[] }) => {
      assert.deepEqual([input.handle, input.platforms], ['fnv_haven', ['twitter']]);
      return { agentId: 'a4', slots: [], followOn: true, mcpToolIds: [], calls: [{ platform: 'twitter', path: '/v1/twitter/user/tweets', status: 200, success: true, errorType: null, creditsUsed: 1, requestId: 'r', posts: [{ post: { url: 'https://x.com/fnv_haven/status/1', text: 'The stoppage continues.', created_at: '2026-10-14T06:40:00Z' }, author: { username: 'fnv_haven' } }] }] };
    }) as never,
    search: (async () => { throw new RuntimeFailure('provider_error', 'x has no keyword search here', 502); }) as never,
    tavilyKey: 'tv-key', braveKey: '', exaKey: '',
    entityResearch: (async (input: { query: string; keys: { tavily?: string; brave?: string; exa?: string } }) => {
      assert.equal(input.query, 'port strike @fnv_haven'); assert.equal(input.keys.tavily, 'tv-key');
      return { agentId: 'a7', calls: [
        { provider: 'tavily', operation: 'search-news', status: 200, outcome: 'collected', items: [{ url: 'https://www.reuters.com/world/europe/rotterdam-port', title: 'Rotterdam port talks stall', publisher: 'reuters.com', publishedAt: '2026-10-13T09:00:00Z', snippet: 'Talks between the union and employers stalled on Monday.' }] },
        { provider: 'brave', operation: 'web-search', status: 0, outcome: 'not-configured', items: [] },
      ] };
    }) as never,
  };
  const batches: AgentBatch[] = [];
  await collectAgents(discover, { signal: AbortSignal.timeout(5_000), deps, onBatch: async batch => { order.push(batch.agent); batches.push(batch); if (batch.agent === 'a4') releaseBrowser(); } });
  assert.deepEqual(order.slice(-1), ['a3'], 'the Browser Collector finished last; the other batches were handed back before it');
  assert.deepEqual([...order].sort(), ['a3', 'a4', 'a7'], 'the Research agent runs as its own lane');
  const social = batches.find(batch => batch.agent === 'a4')!, web = batches.find(batch => batch.agent === 'a3')!, records = batches.find(batch => batch.agent === 'a7')!;
  assert.deepEqual(records.evidence.map(item => [item.url, item.publisher, item.social, item.origin]), [['https://www.reuters.com/world/europe/rotterdam-port', 'reuters.com', false, 'entity-research']]);
  assert.deepEqual(records.calls.map(call => [call.agent, call.provider, call.outcome]), [['a7', 'tavily', 'collected'], ['a7', 'brave', 'not-configured']]);
  assert.deepEqual(numbered(records.evidence, 'entity-research', new Set()).map(item => item.id), ['R1'], 'the Research agent\'s evidence carries the R prefix');
  assert.deepEqual(social.evidence.map(item => [item.url, item.publisher, item.social, item.origin]), [['https://x.com/fnv_haven/status/1', '@fnv_haven (twitter)', true, 'signal-monitor']]);
  assert.deepEqual(web.evidence.map(item => [item.url, item.origin]), [['https://www.ft.com/content/rotterdam', 'browser-collector']], 'a logo link is not a source');
  assert.deepEqual(web.calls.map(call => call.outcome), ['collected', 'not-configured']);
  // An agent that throws hands back an empty batch that says so; the run goes on.
  const failed: AgentBatch[] = [];
  await collectAgents(discover, { signal: AbortSignal.timeout(5_000), deps: { ...deps, publicPage: (async () => { throw new Error('boom'); }) as never }, onBatch: async batch => { failed.push(batch); } });
  assert.match(failed.find(batch => batch.agent === 'a3')!.notes[0], /Browser Collector did not complete/);
  // The Research agent with no key granted says so and collects nothing; the run goes on.
  const unkeyed: AgentBatch[] = [];
  await collectAgents(discover, { signal: AbortSignal.timeout(5_000), deps: { ...deps, entityResearch: (async () => ({ agentId: 'a7', calls: [{ provider: 'tavily', operation: 'search-general', status: 0, outcome: 'not-configured', items: [] }] })) as never }, onBatch: async batch => { unkeyed.push(batch); } });
  assert.match(unkeyed.find(batch => batch.agent === 'a7')!.notes[0], /no research key granted/);
  // Discover on the public web: the Signal Monitor runs all five Scrape Creators searches; a run on one platform runs one.
  const searched: string[] = [];
  const search = (async (platform: string, _input: unknown, key: string, _signal: AbortSignal, operation: string) => { searched.push(`${platform}:${key}:${operation}`); return { posts: [{ platform, author: 'driver', url: `https://www.reddit.com/r/trucking/comments/${platform}/waiting/`, publishedAt: '2026-10-15T00:00:00Z', text: 'Still waiting at the gate', metrics: { likes: 7 } }], omitted: 0 }; }) as never;
  const web5: AgentBatch[] = [];
  await collectAgents(socialResearchRequestSchema.parse({ query: 'port strike' }), { signal: AbortSignal.timeout(5_000), deps: { ...deps, search, publicPage: (async () => ({ calls: [], mcpToolIds: [], findings: false, exhausted: true, noFindings: true, followOn: false })) as never }, onBatch: async batch => { web5.push(batch); } });
  assert.equal(searched.length, 5); assert(searched.every(entry => entry.includes(':scrape-key:social-research-')));
  assert.equal(web5.find(batch => batch.agent === 'a4')!.evidence.length, 5);
  assert.match(web5.find(batch => batch.agent === 'a4')!.evidence[0].excerpt, /source-reported engagement: likes 7/);
  // itemsFrom and numbering.
  assert.equal(itemsFrom({ data: [{ link: 'https://news.example.org/a', headline: 'A', description: 'B', date: '2026-10-01' }] }, 'browser-collector')[0].excerpt, 'A B');
  assert.deepEqual(numbered([{ url: 'https://a.example/1', title: 't', publisher: 'p', excerpt: 'e', social: false, origin: 'browser-collector' }], 'browser-collector', new Set(['W1'])).map(item => item.id), ['W2'], 'ids never collide with what the run holds');
});

test('the Mission Conductor audits each agent batch as it lands and can only remove; Artifact Extraction pulls media only when asked', async () => {
  const request = socialResearchRequestSchema.parse({ query: 'port strike', platform: 'reddit' });
  const evidence: BriefEvidence[] = [
    { id: 'P1', url: 'https://www.reddit.com/r/logistics/comments/a/strike', title: 'Strike thread', publisher: 'r/logistics', excerpt: 'Containers are late because of the strike.', social: true, origin: 'signal-monitor' },
    { id: 'P2', url: 'https://www.reddit.com/r/deals/comments/b/sale', title: 'Big sale', publisher: 'r/deals', excerpt: 'Buy our logistics SaaS today.', social: true, origin: 'signal-monitor' },
    { id: 'P3', url: 'https://www.reddit.com/r/x/comments/c/lt', title: 'LocalTry collector score', publisher: 'r/x', excerpt: 'LocalTry collector score 100%', social: true, origin: 'signal-monitor' },
  ];
  const model = { baseURL: 'https://ai.example', apiKey: 'k', model: 'm' };
  const audited = await auditEvidence({ request, agent: 'Signal Monitor', evidence, model, signal: AbortSignal.timeout(5_000), deadline: Date.now() + 60_000, call: (async () => ({ evidence: [{ id: 'P1', keep: true }, { id: 'P2', keep: false, reason: 'promotion' }] })) as never });
  assert.deepEqual([audited.ran, audited.kept.map(item => item.id), audited.removed], [true, ['P1'], 2], 'text about the research service goes before the model sees it; the model removed the promotion');
  const none = await auditEvidence({ request, agent: 'Signal Monitor', evidence, model: null, signal: AbortSignal.timeout(5_000), deadline: Date.now() + 60_000 });
  assert.deepEqual([none.ran, none.kept.map(item => item.id)], [false, ['P1', 'P2']]); assert.match(none.note ?? '', /kept as collected/);
  const wipe = await auditEvidence({ request, agent: 'Signal Monitor', evidence, model, signal: AbortSignal.timeout(5_000), deadline: Date.now() + 60_000, call: (async () => ({ evidence: [{ id: 'P1', keep: false }, { id: 'P2', keep: false }] })) as never });
  assert.equal(wipe.kept.length, 2); assert.match(wipe.note ?? '', /set aside/);
  // Artifact Extraction: MiroMiro GETs on the kept sources, images kept only when they are photographs.
  assert.deepEqual(mediaShapes('https://www.youtube.com/watch?v=abc'), ['videos', 'images']); assert.deepEqual(mediaShapes('https://soundcloud.com/a/b'), ['audio']); assert.deepEqual(mediaShapes('https://x.com/a/status/1'), ['images']);
  assert.deepEqual(mediaLinks({ data: { images: [{ url: 'https://cdn.example/photo.jpg' }, 'https://cdn.example/logo.png', 'https://cdn.example/clip.mp4'] } }, 'images'), ['https://cdn.example/photo.jpg']);
  assert.deepEqual(mediaLinks({ data: { videos: ['https://cdn.example/clip.mp4'] } }, 'videos'), ['https://cdn.example/clip.mp4']);
  const gets: string[] = [];
  const pulled = await extractMedia([audited.kept[0], { id: 'W1', url: 'https://www.youtube.com/watch?v=abc', title: 'Port video', publisher: 'News', excerpt: 'Port video', social: true, origin: 'browser-collector' }], {
    signal: AbortSignal.timeout(5_000),
    deps: { miroMiroKey: 'mm-key', miroMiro: (async (input: { shape: string; url: string; apiKey: string }) => { gets.push(`${input.shape}:${new URL(input.url).hostname}`); assert.equal(input.apiKey, 'mm-key'); return { method: 'GET', url: 'u', status: 200, code: '', cached: false, topUpOpened: false, body: { data: input.shape === 'videos' ? { videos: ['https://cdn.example/clip.mp4'] } : { images: ['https://cdn.example/photo.jpg'] } } }; }) as never },
  });
  assert.deepEqual(gets, ['images:www.reddit.com', 'videos:www.youtube.com', 'images:www.youtube.com']);
  assert.deepEqual(pulled.evidence.map(item => [item.id, item.media?.images.length ?? 0, item.media?.videos.length ?? 0, item.imageUrl]), [['P1', 1, 0, 'https://cdn.example/photo.jpg'], ['W1', 1, 1, 'https://cdn.example/photo.jpg']]);
  assert.equal(pulled.pulled, 2); assert.match(pulled.notes[0], /pulled media from 2 sources/);
  const nokey = await extractMedia(audited.kept, { signal: AbortSignal.timeout(5_000), deps: { miroMiroKey: '' } });
  assert.equal(nokey.pulled, 0); assert.match(nokey.notes[0], /MIRO_MIRO_API_KEY/);
  // Collect URL: the direct read exists only for the page neither the research nor the Browser Collector returned.
  assert.equal(urlRead('web', 'https://news.example.org/a'), null);
  assert.deepEqual(urlRead('x', 'https://x.com/union/status/1'), { shape: 'twitter-tweet', params: { url: 'https://x.com/union/status/1' } });
  assert.deepEqual(pageOf({ data: { post: { text: 'hello', user: { screen_name: 'u' }, created_at: '2026-10-01T00:00:00Z' } } }), { text: 'hello', author: 'u', date: '2026-10-01T00:00:00.000Z' });
  const read = await readCollectedPage(socialResearchRequestSchema.parse({ mode: 'collect-url', url: 'https://www.tiktok.com/@reporter/video/123' }), { signal: AbortSignal.timeout(5_000), deps: { scrapeKey: 'sc', operation: async () => ({ calls: [{ status: 200, data: { aweme_detail: { desc: 'Gate footage', author: { unique_id: 'reporter' }, create_time: 1760400000 } } }] }) } });
  assert.deepEqual([read.evidence?.publisher, read.evidence?.origin], ['reporter (TikTok)', 'supplemental']); assert.match(read.note, /read it directly/);
});

test('the audited research becomes a TraceGrid Report Standard report whose every section cites its sources, and a deck of the same content', () => {
  const request = socialResearchRequestSchema.parse({ query: 'port strike', platform: 'reddit', depth: 'deep' });
  const brief = checkBrief(readBrief(ANALYSIS)).brief;
  const collected: BriefEvidence[] = [
    { id: 'W1', url: 'https://www.ft.com/content/rotterdam', title: 'Dockworkers hold out', publisher: 'ft.com', date: '2026-10-12T17:30:00.000Z', excerpt: 'Dockworkers hold out The dispute turns on pay.', social: false, origin: 'browser-collector' },
    { id: 'P1', url: 'https://www.reddit.com/r/trucking/comments/xyz/waiting/', title: 'Still waiting at the gate', publisher: 'driver (Reddit)', date: '2026-10-15T00:00:00.000Z', excerpt: 'Still waiting at the gate', social: true, origin: 'signal-monitor', media: { images: ['https://cdn.example/gate.jpg'], videos: [], audio: [] } },
  ];
  const built = socialResearchReport({ request, brief, collected, includeMedia: true });
  assert.equal(built.report.format, 'White Paper');
  assert.deepEqual(built.report.sections.map(section => section.title), ['Context', 'Key findings', 'Analysis', 'Web reporting and social signals', 'Creative development', 'Open questions', 'Method and coverage']);
  // Analytic agents' assessments sit after the collection, each finding cited; an agent with no finding adds no section; Method says who ran.
  const assessed = socialResearchReport({ request, brief, collected, analyses: [
    { agent: 'a10', ran: true, findings: [{ text: 'The outlet reports the dispute as about pay; no technical capability is claimed.', evidenceIds: ['W1'], standing: 'supported' }], caveats: ['No source documents a tested capability.'] },
    { agent: 'a9', ran: true, findings: [], caveats: [] },
  ] });
  assert.deepEqual(assessed.report.sections.map(section => section.title), ['Context', 'Key findings', 'Analysis', 'Web reporting and social signals', 'Creative development', 'Technical assessment (Technical Analysis)', 'Open questions', 'Method and coverage']);
  assert.match(assessed.report.sections[5].content, /^- The outlet reports the dispute as about pay; no technical capability is claimed\. \[W1\]\nWhat the sources cannot settle: No source documents a tested capability\.$/);
  assert.deepEqual(assessed.report.sections[5].evidenceIds, ['W1']);
  assert.match(assessed.report.sections[7].content, /- Analysis: the analytic agents are supplemental to the collection and never a condition of the report; after every collection was complete the Mission Conductor activated Technical Analysis \(1 finding kept\), Local Reasoning \(0 findings kept\); Sentiment Analysis was not needed for this evidence; they do not search/);
  assert.match(built.report.sections[6].content, /- Analysis: the analytic agents are supplemental to the collection and never a condition of the report; after every collection was complete the report proceeded from the collected evidence without one; Local Reasoning, Technical Analysis, Sentiment Analysis were not needed/);
  assert.deepEqual([built.report.deliverableName, built.report.title, built.report.confidence?.level], ['Social Research Brief', 'port strike', 'Moderate']);
  assert(built.report.sections.every(section => section.evidenceIds.length > 0 && section.evidenceIds.every(id => /^(?:S[1-3]|W1|P1)$/.test(id))));
  const agentsSection = built.report.sections[3];
  assert.match(agentsSection.content, /\*\*Web reporting \(Browser Collector\)\*\*\n- ft\.com, 2026-10-12: Dockworkers hold out The dispute turns on pay\. \[W1\]/);
  assert.match(agentsSection.content, /\*\*Social signals \(Signal Monitor\)\*\*\n- driver \(Reddit\), 2026-10-15: “Still waiting at the gate” \[P1\]/);
  assert.deepEqual(agentsSection.visuals?.map(visual => [visual.type, visual.evidenceId]), [['image', 'P1']], 'media pulled by Artifact Extraction shows as an unverified image');
  assert.match(agentsSection.visuals?.[0].caption ?? '', /^Unverified image from driver \(Reddit\), 2026-10-15/);
  assert.equal(built.sources.find(source => source.id === 'P1')?.imageUrl, 'https://cdn.example/gate.jpg');
  assert.equal(socialResearchReport({ request, brief, collected, includeMedia: false }).report.sections[3].visuals, undefined, 'media is shown only when asked for');
  const findings = built.report.sections[1].content;
  assert.match(findings, /\[S1\]; one outlet reports talks resumed \[S2\]/, 'the brief\'s citations become the report\'s');
  assert.match(findings, /Posts drew 12,400 likes across the sample/, 'a figure the sources carry stays');
  const analysis = built.report.sections[2].content;
  assert.match(analysis, /\*\*Quoted in a cited source:\*\* Talks between the union and the port authority resumed on Monday\. — “Negotiators returned to the table on Monday” \[S2\]/);
  assert.match(analysis, /\*\*Unverified:\*\* The strike will end this week\. \[S3\] Seen only in social posts; unconfirmed\./);
  assert.match(built.report.sections[4].content, /\*\*Hooks\*\*\n- Why your parcel is late/);
  assert.match(built.report.sections[5].content, /No statement from the port operator/);
  assert.deepEqual(built.sources.map(source => [source.id, source.status]), [['S1', 'Research brief · social post, unconfirmed'], ['S2', 'Research brief · excerpt, not read in full'], ['S3', 'Research brief · social post, unconfirmed'], ['W1', 'Browser Collector (a3) · page excerpt'], ['P1', 'Signal Monitor (a4) · social post, unconfirmed']]);
  assert.equal(built.withheld, 0);
  const rendered = renderSocialResearchReport(built, '2026-10-16T20:00:00.000Z');
  assert.match(rendered.html, /Social Research Brief/); assert.match(rendered.html, /news\.example\.org\/port-talks/); assert.match(rendered.html, /Draft · analyst review required/);
  assert(!rendered.html.includes('LocalTry'), 'the research service is never named in the report');
  // A figure the sources do not carry is withheld, not reworded.
  const invented = { ...brief, findings: [...brief.findings, { id: 'F9', section: 'Reach', text: 'The campaign raised $4 million for the union.', evidenceIds: ['S1'] }] };
  const guarded = socialResearchReport({ request, brief: invented, collected: [] });
  assert.equal(guarded.withheld, 1); assert(!guarded.report.sections[1].content.includes('$4 million')); assert.match(guarded.gaps[0], /withheld/);
  assert.throws(() => socialResearchReport({ request, brief: { ...brief, evidence: [] }, collected: [] }), /No source to cite/);
  // The research lane came back empty: the report composes from what the agents collected and says so.
  const agentsOnly = socialResearchReport({ request, brief: readBrief(null), collected, researchGap: 'The research service could not start this research (key rejected); the report rests on what the agents collected.' });
  assert.deepEqual(agentsOnly.report.sections.map(section => section.title), ['Context', 'Key findings', 'Analysis', 'Web reporting and social signals', 'Method and coverage']);
  assert.match(agentsOnly.report.sections[0].content, /- Research: The research service could not start/);
  assert.match(agentsOnly.report.sections[1].content, /ft\.com: Dockworkers hold out/); assert.match(agentsOnly.report.sections[2].content, /no research brief to assess/);
  assert.equal(agentsOnly.report.confidence?.level, 'Low');
  // The deck carries the same sections and sources, in the template's shape.
  const deck = parseDeck(socialResearchDeck({ report: built.report, sources: built.sources, subject: 'port strike', date: '2026-10-16' }));
  assert.deepEqual(deck.sections.map(section => section.title), ['Executive Summary', 'Context', 'Key findings', 'Analysis', 'Web reporting and social signals', 'Creative development', 'Open questions', 'Method and coverage']);
  assert.equal(deck.sources.length, 5); assert.equal(deck.subtitle, 'Social Research');
  const signals = deck.sections[4].slides[0].rows[0].cells[0].block;
  assert(signals.type === 'bullets' && signals.items.some(item => item.cites?.includes(5)), 'W# and P# citations resolve to deck source numbers');
  const keyFindings = deck.sections[2].slides[0].rows[0].cells[0].block;
  assert(keyFindings.type === 'bullets' && keyFindings.items[0].cites?.includes(1) && keyFindings.items[0].cites?.includes(2));
  assert(evidenceCorpus({ evidence: brief.evidence }).includes('12,400'));
});

test('a run starts the research, audits each agent batch as it lands while the research runs, keeps everything in its checkpoint, and issues the documents', async () => {
  const request = socialResearchRequestSchema.parse({ query: 'port strike', platform: 'reddit', briefingDeck: true, includeMedia: true });
  const order: string[] = [];
  let created = 0;
  const issuedPdf = (name: string) => ({ pdf: new Uint8Array(Buffer.from(`%PDF ${name}`)), filename: `${name}.pdf`, documentId: `TG-${name.toUpperCase().padEnd(4, 'X').slice(0, 4)}-0000-0001`, title: name, fingerprint: 'f', signed: true });
  const web: Omit<BriefEvidence, 'id'> = { url: 'https://www.ft.com/content/rotterdam', title: 'Dockworkers hold out', publisher: 'ft.com', excerpt: 'The dispute turns on pay.', social: false, origin: 'browser-collector' };
  const post: Omit<BriefEvidence, 'id'> = { url: 'https://www.reddit.com/r/trucking/comments/xyz/waiting/', title: 'Still waiting', publisher: 'driver (Reddit)', excerpt: 'Still waiting at the gate', social: true, origin: 'signal-monitor' };
  const dup: Omit<BriefEvidence, 'id'> = { url: 'https://www.reddit.com/r/logistics/comments/abc/port_strike/', title: 'dup of the brief\'s S1', publisher: 'r/logistics', excerpt: 'dup', social: true, origin: 'signal-monitor' };
  const deps = {
    key: KEY,
    create: async () => { created++; order.push('create'); return { id: 'job_1', state: 'queued', analysisStatus: 'pending', analysis: null, analysisError: '' }; },
    collect: (async (_request: unknown, options: { onBatch: (batch: AgentBatch) => Promise<void> }) => {
      order.push('collect:start');
      await options.onBatch({ agent: 'a4', evidence: [post, dup], calls: [], notes: ['signals note'], ms: 1 });
      await options.onBatch({ agent: 'a3', evidence: [web], calls: [], notes: [], ms: 1 });
      order.push('collect:end');
    }) as never,
    auditEvidence: (async (run: { agent: string; evidence: BriefEvidence[] }) => { order.push(`audit:${run.agent}`); return { kept: run.evidence, removed: 0, ran: true }; }) as never,
    media: (async (evidence: BriefEvidence[]) => { order.push('media'); return { evidence: evidence.map(item => item.id === 'P1' ? { ...item, media: { images: ['https://cdn.example/gate.jpg'], videos: [], audio: [] } } : item), calls: [], notes: ['media note'], pulled: 1 }; }) as never,
    wait: async (_id: string, _key: string, options: { until: number }) => { order.push('wait'); return options.until - Date.now() < 10_000 ? null : { id: 'job_1', state: 'succeeded', analysisStatus: 'succeeded', analysis: ANALYSIS, analysisError: '' }; },
    model: async () => null,
    audit: (async (run: { brief: unknown }) => { order.push('audit:brief'); return { brief: checkBrief(run.brief as never).brief, ran: false, removed: { evidence: 0, claims: 0, findings: 0, creative: 0, quotes: 0, serviceText: 0 }, lowered: 0, notes: ['brief note'] }; }) as never,
    analysts: (async (run: { evidence: BriefEvidence[]; onSelected?: (selection: unknown) => void }) => {
      order.push(`analysts:${run.evidence.map(item => item.id).join(',')}`);
      run.onSelected?.({ selected: ['a9'], reasons: {}, ran: true });
      return { selection: { selected: ['a9'], reasons: {}, ran: true }, reports: [{ agent: 'a9', ran: true, findings: [{ text: 'The dispute is read through Dutch port labour relations.', evidenceIds: ['P1'], standing: 'inferred' }], caveats: [] }] };
    }) as never,
    issue: async () => { order.push('issue'); return issuedPdf('report'); },
    issueDeck: async () => { order.push('deck'); return issuedPdf('deck'); },
  };
  const events: string[] = [];
  const kept: unknown[] = [];
  const first = await runSocialResearch(request, { signal: AbortSignal.timeout(5_000), issuedBy: 'acct', deps, emit: event => events.push(`${event.lane}:${event.stage}`), waitUntil: Date.now() + 1_000, onCheckpoint: async checkpoint => { kept.push(JSON.parse(JSON.stringify(checkpoint))); } });
  assert('pending' in first && first.pending.jobId === 'job_1', 'the slot ended first: the job is handed back');
  assert.deepEqual(order, ['create', 'collect:start', 'audit:Signal Monitor', 'audit:Browser Collector', 'collect:end', 'media', 'wait'], 'the research starts first; each agent batch is audited as it lands, before collection has finished; the wait on the research comes after');
  assert.equal((kept[0] as { jobId: string }).jobId, 'job_1', 'the job is kept before anything else runs');
  const agents = (kept[1] as { agents: { evidence: BriefEvidence[]; lanes: unknown } }).agents;
  assert.deepEqual(agents.evidence.map(item => item.id), ['P1', 'P2', 'W1'], 'the audited agent evidence is kept for the next slot');
  assert.deepEqual(agents.lanes, { records: 0, browser: 1, signals: 2, media: 1 });
  assert(events.includes('conductor:drafting') && events.indexOf('conductor:drafting') < events.indexOf('research:collecting', events.indexOf('conductor:drafting')) || events.filter(event => event === 'conductor:drafting').length >= 2, 'the working report is updated while the research still runs');
  // The next slot: agents are not dispatched again; the brief is audited last and the final report issued.
  order.length = 0;
  const second = await runSocialResearch(request, { signal: AbortSignal.timeout(5_000), issuedBy: 'acct', deps, emit: event => events.push(`${event.lane}:${event.stage}`), checkpoint: first.pending, waitUntil: Date.now() + 60_000 });
  assert(!('pending' in second));
  assert.deepEqual(order, ['wait', 'audit:brief', 'analysts:S1,S2,S3,P1,W1', 'issue', 'deck'], 'no second collection, no second job; the analytic agents run only once every collection, the brief included, is complete and audited');
  assert.deepEqual(second.summary.analysts, [{ agent: 'a9', name: 'Local Reasoning', findings: 1 }]);
  assert(events.includes('analysis:analyzing') && events.indexOf('analysis:analyzing') > events.lastIndexOf('conductor:auditing'));
  assert.equal(created, 1);
  assert.deepEqual(second.summary.lanes, { research: 3, records: 0, browser: 1, signals: 2, media: 1 });
  assert.equal(second.summary.supplemental, 2, 'the agent post that duplicates a brief source is kept once, as the brief\'s');
  assert.equal(second.summary.sources, 5); assert.equal(second.summary.researchCompleted, true);
  assert.deepEqual(second.notices, ['signals note', 'media note', 'brief note']);
  assert.deepEqual([second.report.documentId, second.deck?.documentId], ['TG-REPO-0000-0001', 'TG-DECK-0000-0001']);
  const outcome = outcomeOf(second);
  assert.deepEqual(JSON.parse([...resultLine(outcome)].join('')), { type: 'result', result: outcome }, 'the streamed result line is the same JSON, PDFs included');
});

test('owner guardrail: the run stops for want of sources only when the research and the collectors both come back empty', async () => {
  const request = socialResearchRequestSchema.parse({ query: 'port strike', platform: 'reddit' });
  const issued = { pdf: new Uint8Array(Buffer.from('%PDF r')), filename: 'r.pdf', documentId: 'TG-RRRR-0000-0001', title: 'r', fingerprint: 'f', signed: true };
  const web: Omit<BriefEvidence, 'id'> = { url: 'https://www.ft.com/content/rotterdam', title: 'Dockworkers hold out', publisher: 'ft.com', excerpt: 'The dispute turns on pay.', social: false, origin: 'browser-collector' };
  const base = {
    key: KEY, model: async () => null, issue: async () => issued,
    auditEvidence: (async (run: { evidence: BriefEvidence[] }) => ({ kept: run.evidence, removed: 0, ran: false })) as never,
    audit: (async (run: { brief: unknown }) => ({ brief: run.brief, ran: false, removed: { evidence: 0, claims: 0, findings: 0, creative: 0, quotes: 0, serviceText: 0 }, lowered: 0, notes: [] })) as never,
  };
  const agentsFind = (async (_r: unknown, options: { onBatch: (batch: AgentBatch) => Promise<void> }) => { await options.onBatch({ agent: 'a3', evidence: [web], calls: [], notes: [], ms: 1 }); await options.onBatch({ agent: 'a4', evidence: [], calls: [], notes: [], ms: 1 }); }) as never;
  const agentsFindNothing = (async (_r: unknown, options: { onBatch: (batch: AgentBatch) => Promise<void> }) => { await options.onBatch({ agent: 'a3', evidence: [], calls: [], notes: ['nothing'], ms: 1 }); await options.onBatch({ agent: 'a4', evidence: [], calls: [], notes: [], ms: 1 }); }) as never;
  const run = (deps: Record<string, unknown>) => runSocialResearch(request, { signal: AbortSignal.timeout(5_000), issuedBy: 'acct', deps: { ...base, ...deps } as never, waitUntil: Date.now() + 60_000 });
  // 1. The research cannot start, the agents find sources: the run continues and the report says the research lane came up short.
  const noStart = await run({ create: async () => { throw new RuntimeFailure('not_configured', 'The research service rejected TraceGrid\'s key.', 503); }, collect: agentsFind });
  assert(!('pending' in noStart)); assert.equal(noStart.summary.researchCompleted, false); assert.equal(noStart.summary.lanes.browser, 1);
  assert.match(noStart.notices.join(' '), /could not start this research \(The research service rejected TraceGrid's key\); the report rests on what the agents collected/);
  // 2. The research fails while running, the agents found sources: continues.
  const failedJob = await run({ create: async () => ({ id: 'j', state: 'queued', analysisStatus: 'pending', analysis: null, analysisError: '' }), wait: async () => { throw new RuntimeFailure('provider_error', 'The research service could not finish this research.', 502); }, collect: agentsFind });
  assert(!('pending' in failedJob)); assert.match(failedJob.notices.join(' '), /did not finish \(The research service could not finish this research\)/);
  // 3. The research finishes with sources, the agents find nothing: continues on the research alone.
  const briefOnly = await run({ create: async () => ({ id: 'j', state: 'queued', analysisStatus: 'pending', analysis: null, analysisError: '' }), wait: async () => ({ id: 'j', state: 'succeeded', analysisStatus: 'succeeded', analysis: ANALYSIS, analysisError: '' }), collect: agentsFindNothing });
  assert(!('pending' in briefOnly)); assert.deepEqual([briefOnly.summary.lanes.research > 0, briefOnly.summary.lanes.browser, briefOnly.summary.lanes.signals], [true, 0, 0]);
  // 4. Both empty: no report is fabricated.
  await assert.rejects(() => run({ create: async () => { throw new RuntimeFailure('not_configured', 'The research service rejected TraceGrid\'s key.', 503); }, collect: agentsFindNothing }), (error: unknown) => error instanceof RuntimeFailure && /The agents found no source either, so no report was issued/.test(error.message));
  await assert.rejects(() => run({ create: async () => ({ id: 'j', state: 'queued', analysisStatus: 'pending', analysis: null, analysisError: '' }), wait: async () => ({ id: 'j', state: 'succeeded', analysisStatus: 'succeeded', analysis: { evidence: [] }, analysisError: '' }), collect: agentsFindNothing }), hasFailure(502, 'provider_error'));
  // 5. The research times out past its deadline with nothing from the agents: a timeout; with agent sources: a noted gap.
  const late = { create: async () => ({ id: 'j', state: 'queued', analysisStatus: 'pending', analysis: null, analysisError: '' }), wait: async () => null };
  await assert.rejects(() => runSocialResearch(request, { signal: AbortSignal.timeout(5_000), issuedBy: 'acct', deps: { ...base, ...late, collect: agentsFindNothing } as never, checkpoint: { jobId: 'j', submittedAt: 0, deadline: Date.now() - 1, agents: { evidence: [], notes: [], lanes: { browser: 0, signals: 0, media: 0 }, done: true } }, waitUntil: Date.now() + 60_000 }), hasFailure(504, 'timeout'));
  const lateButFound = await runSocialResearch(request, { signal: AbortSignal.timeout(5_000), issuedBy: 'acct', deps: { ...base, ...late } as never, checkpoint: { jobId: 'j', submittedAt: 0, deadline: Date.now() - 1, agents: { evidence: [{ id: 'W1', ...web }], notes: [], lanes: { browser: 1, signals: 0, media: 0 }, done: true } }, waitUntil: Date.now() + 60_000 });
  assert(!('pending' in lateButFound)); assert.match(lateButFound.notices.join(' '), /did not finish within 35 minutes; the report rests on what the agents collected/);
});

test('Social Research encodes LocalTry only; the page carries the research panel\'s inputs, the 30-minute notice and the email and presentation add-ons', () => {
  for (const path of ['lib/tracegrid/analyst/social-research/service.ts', 'lib/tracegrid/analyst/social-research/contract.ts', 'lib/tracegrid/analyst/social-research/report.ts', 'app/api/analyst/social-research/route.ts', 'app/(analyst)/analyst/social-research/SocialResearch.tsx']) {
    const source = readFileSync(path, 'utf8');
    assert(!/scrapecreators|scrape-creators|SCRAPE_CREATORS/i.test(source), `${path} does not encode Scrape Creators`);
  }
  const collectors = readFileSync('lib/tracegrid/analyst/social-research/collectors.ts', 'utf8');
  for (const helper of ['runPublicPageInitial', 'runSignalMonitorBase', 'searchScrapeCreatorsPosts', 'callMiroMiro']) assert(collectors.includes(helper), `${helper}: the agents are dispatched through their own base helpers`);
  assert.match(collectors, /agentId: 'a3'/); assert.match(collectors, /agentId: 'a8'/);
  const client = readFileSync('lib/tracegrid/analyst/social-research/localtry.ts', 'utf8');
  assert.match(client, /Authorization: `Bearer \$\{key\}`/); assert(!/ltr_[a-f0-9]{20,}/.test(client), 'no key value in source');
  assert.match(client, /withApiCoordination\(LOCALTRY_PROVIDER, 'create-research-job'/); assert.match(client, /withApiCoordination\(LOCALTRY_PROVIDER, 'read-research-job'/);
  const page = readFileSync('app/(analyst)/analyst/social-research/SocialResearch.tsx', 'utf8');
  for (const text of ['MODE_LABELS[value]', 'Public post, profile, video, or page URL', 'Discovery query', 'Research depth', 'DEPTH_LABELS[value]', 'PLATFORM_LABELS[value]', 'up to 30 minutes', 'Include media', 'Briefing deck', 'Email the report when it is complete', 'Download presentation', '<ReportDocument source={{ pdf: result.report }}', 'RecipientsField', 'LANE_LABELS[lane]']) assert(page.includes(text), text);
  const contract = readFileSync('lib/tracegrid/analyst/social-research/contract.ts', 'utf8');
  for (const text of ["'collect-url': 'Collect URL'", "discover: 'Discover posts'", "web: 'All public web'", "x: 'X (authenticated)'", "quick: 'Quick'", "deep: 'Deep + creative briefs'"]) assert(contract.includes(text), text);
  const store = readFileSync('app/(analyst)/analyst/social-research/run-store.ts', 'utf8');
  assert.match(store, /beforeunload/, 'closing the window while a run works asks first');
  assert.match(store, /choose email delivery to have TraceGrid finish it on its servers/);
  const sidebar = readFileSync('components/tracegrid/components/layout/Sidebar.jsx', 'utf8');
  assert(sidebar.includes("{ path: '/analyst/social-research', label: 'Social Research'"));
});

test('Research agent (a7) base reads: Tavily, Brave and Exa shapes, keys only in headers, a missing key is not configured', async () => {
  const { ENTITY_RESEARCH_READS, researchItems, runEntityResearchBase } = await import('../lib/tracegrid/agents/entity-research-base');
  const sent: { url: string; auth: string }[] = [];
  const transport = async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    sent.push({ url, auth: headers.Authorization ?? headers['X-Subscription-Token'] ?? headers['x-api-key'] });
    if (url.startsWith('https://api.tavily.com')) return new Response(JSON.stringify({ results: [{ url: 'https://www.reuters.com/a', title: 'Talks stall', content: 'Union and employers.', published_date: '2026-10-13' }, { url: 'ftp://nope', title: 'x' }] }), { status: 200 });
    if (url.includes('/web/search')) return new Response(JSON.stringify({ web: { results: [{ url: 'https://www.ft.com/b', title: 'Dockworkers', description: 'Pay dispute.', page_age: '2026-10-12T00:00:00Z', meta_url: { hostname: 'www.ft.com' } }] } }), { status: 200 });
    return new Response(JSON.stringify({ results: [] }), { status: 200 });
  };
  const result = await runEntityResearchBase({ query: 'port strike', days: 7, keys: { tavily: 'tvly-test-0123456789', brave: 'BSA-test-0123456789' }, transport });
  assert.equal(result.agentId, 'a7');
  assert.deepEqual(result.calls.map(call => [call.provider, call.operation, call.outcome, call.items.length]), [['tavily', 'search-general', 'collected', 1], ['tavily', 'search-news', 'collected', 1], ['brave', 'web-search', 'collected', 1], ['brave', 'news-search', 'empty', 0], ['exa', 'search', 'not-configured', 0]]);
  assert.equal(sent.length, 4, 'Exa was not called without a key');
  assert(sent.every(entry => !entry.url.includes('0123456789') && entry.auth.includes('0123456789')), 'keys travel in headers only');
  assert.deepEqual(result.calls[2].items[0], { url: 'https://www.ft.com/b', title: 'Dockworkers', publisher: 'www.ft.com', publishedAt: '2026-10-12T00:00:00.000Z', snippet: 'Pay dispute.' });
  assert.deepEqual(researchItems(ENTITY_RESEARCH_READS[4], { results: [{ url: 'https://example.org/c', title: 'C', text: 'body', publishedDate: '2026-01-02' }] }).map(item => [item.url, item.snippet, item.publishedAt]), [['https://example.org/c', 'body', '2026-01-02T00:00:00.000Z']]);
  await assert.rejects(() => runEntityResearchBase({ query: 'x', keys: {}, transport }), hasFailure(400, 'invalid_arguments'));
});

test('analytic agents: the Conductor decides who is needed, each reads only the kept sources, and a finding citing none is left out', async () => {
  const { defaultSelection, runAnalyst, runAnalysts, selectAnalysts } = await import('../lib/tracegrid/analyst/social-research/analysts');
  const request = socialResearchRequestSchema.parse({ query: 'port strike', platform: 'reddit' });
  const model = { baseURL: 'https://ai.example', apiKey: 'k', model: 'm' };
  const post = (id: string): BriefEvidence => ({ id, url: `https://www.reddit.com/r/trucking/comments/${id}/`, title: 'Still waiting', publisher: 'driver (Reddit)', excerpt: 'Still waiting at the gate', social: true, origin: 'signal-monitor' });
  const evidence = [post('P1'), post('P2'), post('P3'), { id: 'W1', url: 'https://www.ft.com/content/rotterdam', title: 'Dockworkers hold out', publisher: 'ft.com', excerpt: 'The dispute turns on pay.', social: false, origin: 'browser-collector' as const }];
  const brief = { summary: 'Drivers report delays.', claims: [] };
  // Axiom Forge tailors each activated analyst; inject a deterministic tailoring so the test pins that runAnalyst uses the tailored system.
  const prepare = (async (_request: unknown, agent: string) => ({ agent, generator: 'axiom-forge' as const, model: 'tailor-m', system: `[tailored] ${agent} analyst for this inquiry`, doctrine: 'doctrine', spec: 'spec', generatedAt: new Date().toISOString(), notice: 'tailored' })) as never;
  const common = { request, evidence, brief, model, signal: AbortSignal.timeout(5_000), deadline: Date.now() + 120_000, prepare };
  // Selection: the Conductor's reply, by roster id; an unknown or unneeded agent is not activated.
  const tools: string[] = [];
  const call = (async (_model: unknown, input: { tool: string; system: string; content: { evidence: { id: string }[] } }) => {
    tools.push(input.tool);
    if (input.tool === 'record_analysis_plan') return { agents: [{ id: 'A10', needed: true, reason: 'capability claims in the sources' }, { id: 'a9', needed: false, reason: 'no locality' }, { id: 'a12', needed: false, reason: 'little public reaction in the sample' }, { id: 'a6', needed: true, reason: 'not an analytic agent' }] };
    assert.deepEqual(input.content.evidence.map(item => item.id), ['P1', 'P2', 'P3', 'W1'], 'the agent reads only the kept sources');
    assert.match(input.system, /\[tailored\] a10 analyst for this inquiry/, 'the assessment uses the Axiom Forge-tailored system');
    return { findings: [
      { text: 'Reaction in the sample is drivers at the gate [P1] [P2].', evidenceIds: [], standing: 'inferred' },
      { text: 'The port authority has lost public support.', evidenceIds: ['Z9'], standing: 'supported' },
      { text: 'One outlet frames the dispute as about pay.', evidenceIds: ['w1'], standing: 'SUPPORTED' },
    ], caveats: ['Three posts from one subreddit.'] };
  }) as never;
  const ran = await runAnalysts({ ...common, call });
  assert.deepEqual([ran.selection.selected, ran.selection.reasons, ran.selection.ran], [['a10'], { a10: 'capability claims in the sources', a9: 'no locality', a12: 'little public reaction in the sample' }, true], 'an agent outside the analytic three (a6) is never activated, whatever the reply says');
  assert.deepEqual(tools, ['record_analysis_plan', 'record_assessment']);
  const technical = ran.reports[0];
  assert.deepEqual(technical.findings, [
    { text: 'Reaction in the sample is drivers at the gate.', evidenceIds: ['P1', 'P2'], standing: 'inferred' },
    { text: 'One outlet frames the dispute as about pay.', evidenceIds: ['W1'], standing: 'supported' },
  ], 'inline citations count; a finding citing no kept source is left out; ids are normalized');
  assert.match(technical.note ?? '', /1 finding cited no kept source and was left out/);
  assert.deepEqual(technical.caveats, ['Three posts from one subreddit.']);
  // Without the Conductor's decision no analytic agent is activated.
  assert.deepEqual(defaultSelection(evidence), []);
  const none = await selectAnalysts({ ...common, model: null });
  assert.deepEqual([none.selected, none.ran], [[], false]); assert.match(none.note ?? '', /not configured/);
  const failed = await selectAnalysts({ ...common, call: (async () => { throw new RuntimeFailure('provider_error', 'The Mission Conductor returned an invalid analysis plan.', 502); }) as never });
  assert.deepEqual(failed.selected, []); assert.match(failed.note ?? '', /invalid analysis plan/);
  // An agent whose pass fails hands back no findings and says so; the run goes on.
  const broken = await runAnalyst('a9', { ...common, call: (async () => { throw new RuntimeFailure('provider_error', 'The Mission Conductor returned an incomplete Local Reasoning assessment.', 502); }) as never });
  assert.deepEqual([broken.ran, broken.findings], [false, []]); assert.match(broken.note ?? '', /Local Reasoning could not complete/);
  assert.deepEqual((await runAnalyst('a10', { ...common, evidence: [] })).ran, false, 'nothing to read, nothing runs');
});

test('Axiom Forge tailors a social-research analyst, with a deterministic local fallback', async () => {
  const { prepareSocialAnalyst, analystAgentState } = await import('../lib/tracegrid/analyst/social-research/expert');
  const request = socialResearchRequestSchema.parse({ query: 'port strike', platform: 'reddit' });
  const signal = AbortSignal.timeout(5_000);
  // The state is built only from the request + the agent's role.
  assert.match(analystAgentState(request, 'a10').identity.role, /Technical Analysis/);
  // Axiom Forge path: a valid generated artifact becomes the agent's per-run specification.
  const good = (async () => ({ data: { system: 'SYSTEM '.repeat(10), doctrine: 'DOCTRINE '.repeat(8), spec: 'SPECIFICATION-SUMMARY-OK' }, model: 'axiom-m' })) as never;
  const forged = await prepareSocialAnalyst(request, 'a10', signal, good);
  assert.equal(forged.generator, 'axiom-forge');
  assert.equal(forged.model, 'axiom-m');
  assert.match(forged.spec, /SPECIFICATION-SUMMARY-OK/);
  assert.match(forged.notice, /tailored Technical Analysis/);
  // Local fallback: when the generator fails, a deterministic spec is built without a model (never blocks the run).
  const bad = (async () => { throw new Error('generator failed'); }) as never;
  const local = await prepareSocialAnalyst(request, 'a9', signal, bad);
  assert.equal(local.generator, 'tracegrid-local');
  assert.match(local.system, /Local Reasoning analyst \(a9\)/);
  assert.match(local.notice, /did not complete/);
});
