import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { evidenceCorpus, readBrief, sameAddress } from '../lib/tracegrid/analyst/social-research/brief';
import { auditBrief, checkBrief, quoted } from '../lib/tracegrid/analyst/social-research/conductor';
import { RESEARCH_PLATFORMS, platformOfUrl, publicUrl, researchSubject, socialResearchRequestSchema } from '../lib/tracegrid/analyst/social-research/contract';
import { socialResearchDeck } from '../lib/tracegrid/analyst/social-research/deck';
import { createResearchJob, jobOf, readResearchJob, researchStatus, retryAfter, waitForResearch } from '../lib/tracegrid/analyst/social-research/localtry';
import { renderSocialResearchReport, socialResearchReport } from '../lib/tracegrid/analyst/social-research/report';
import { outcomeOf, runSocialResearch } from '../lib/tracegrid/analyst/social-research/service';
import { resultLine } from '../lib/tracegrid/analyst/social-research/stream';
import { pageOf, supplementBrief, urlRead } from '../lib/tracegrid/analyst/social-research/supplement';
import { parseDeck } from '../lib/tracegrid/briefing-deck/spec';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';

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
  assert.deepEqual(discover, { mode: 'discover', platform: 'reddit', query: 'port strike', depth: 'deep', limit: 30, briefingDeck: true });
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

test('supplemental posts come after the audit, through the agents\' own collectors, and a collected page is read directly only when the research missed it', async () => {
  const brief = readBrief(ANALYSIS);
  const discover = socialResearchRequestSchema.parse({ query: 'port strike', platform: 'reddit' });
  const searched: string[] = [];
  const search = (async (platform: string, input: { query: string }, key: string, _signal: AbortSignal, operation: string) => {
    searched.push(`${platform}:${operation}:${key}`);
    assert.equal(input.query, 'port strike');
    return { posts: [
      { platform, author: 'shipper', url: 'https://www.reddit.com/r/logistics/comments/abc/port_strike/', publishedAt: '2026-10-14T00:00:00Z', text: 'dup of S1' },
      { platform, author: 'driver', url: 'https://www.reddit.com/r/trucking/comments/xyz/waiting/', publishedAt: '2026-10-15T00:00:00Z', text: 'Still waiting at the gate', metrics: { likes: 7 } },
    ], omitted: 0 };
  }) as never;
  const one = await supplementBrief(discover, brief, { signal: AbortSignal.timeout(5_000), key: 'sc-key', search });
  assert.deepEqual(searched, ['reddit:social-research-reddit:sc-key']);
  assert.deepEqual(one.evidence.map(item => [item.id, item.url, item.origin, item.social]), [['S4', 'https://www.reddit.com/r/trucking/comments/xyz/waiting/', 'supplemental', true]], 'a post the research already holds is not added twice; ids continue after the research\'s');
  assert.match(one.evidence[0].excerpt, /source-reported engagement: likes 7/);
  searched.length = 0;
  const web = await supplementBrief(socialResearchRequestSchema.parse({ query: 'port strike' }), brief, { signal: AbortSignal.timeout(5_000), key: 'sc-key', search });
  assert.equal(searched.length, 5, 'the public web takes all five searches');
  assert.equal(web.evidence.length, 1, 'the same post from every search is kept once');
  const nokey = await supplementBrief(discover, brief, { signal: AbortSignal.timeout(5_000), key: '' });
  assert.deepEqual(nokey.evidence, []); assert.match(nokey.notes[0], /SCRAPE_CREATORS_API_KEY/);
  // Collect URL: the research returned the page, so nothing more is read.
  const have = await supplementBrief(socialResearchRequestSchema.parse({ mode: 'collect-url', url: 'https://reddit.com/r/logistics/comments/abc/port_strike' }), brief, { signal: AbortSignal.timeout(5_000), key: 'sc-key', operation: async () => { throw new Error('must not read'); } });
  assert.deepEqual([have.collectedPage, have.evidence, have.notes], [true, [], []]);
  // The research missed it: the agents' reader takes it.
  let shape = '';
  const missed = await supplementBrief(socialResearchRequestSchema.parse({ mode: 'collect-url', url: 'https://www.tiktok.com/@reporter/video/123' }), brief, { signal: AbortSignal.timeout(5_000), key: 'sc-key', operation: async request => { shape = request.shape; return { calls: [{ status: 200, data: { aweme_detail: { desc: 'Gate footage from the strike', author: { unique_id: 'reporter' }, create_time: 1760400000 } } }] }; } });
  assert.equal(shape, 'tiktok-video');
  assert.deepEqual([missed.collectedPage, missed.evidence[0]?.publisher, missed.evidence[0]?.excerpt], [false, 'reporter (TikTok)', 'Gate footage from the strike']);
  assert.match(missed.notes[0], /read it directly/);
  assert.equal(urlRead('web', 'https://news.example.org/a'), null);
  assert.deepEqual(urlRead('x', 'https://x.com/union/status/1'), { shape: 'twitter-tweet', params: { url: 'https://x.com/union/status/1' } });
  assert.deepEqual(pageOf({ data: { post: { text: 'hello', user: { screen_name: 'u' }, created_at: '2026-10-01T00:00:00Z' } } }), { text: 'hello', author: 'u', date: '2026-10-01T00:00:00.000Z' });
});

test('the audited research becomes a TraceGrid Report Standard report whose every section cites its sources, and a deck of the same content', () => {
  const request = socialResearchRequestSchema.parse({ query: 'port strike', platform: 'reddit', depth: 'deep' });
  const brief = checkBrief(readBrief(ANALYSIS)).brief;
  const supplemental = [{ id: 'S4', url: 'https://www.reddit.com/r/trucking/comments/xyz/waiting/', title: 'Still waiting at the gate', publisher: 'driver (Reddit)', date: '2026-10-15T00:00:00.000Z', excerpt: 'Still waiting at the gate', social: true, origin: 'supplemental' as const }];
  const built = socialResearchReport({ request, brief, supplemental });
  assert.equal(built.report.format, 'White Paper');
  assert.deepEqual(built.report.sections.map(section => section.title), ['Context', 'Key findings', 'Analysis', 'Supplemental social posts', 'Creative development', 'Open questions', 'Method and coverage']);
  assert.deepEqual([built.report.deliverableName, built.report.title, built.report.confidence?.level], ['Social Research Brief', 'port strike', 'Moderate']);
  assert(built.report.sections.every(section => section.evidenceIds.length > 0 && section.evidenceIds.every(id => /^S[1-4]$/.test(id))));
  const findings = built.report.sections[1].content;
  assert.match(findings, /\[S1\]; one outlet reports talks resumed \[S2\]/, 'the brief\'s citations become the report\'s');
  assert.match(findings, /Posts drew 12,400 likes across the sample/, 'a figure the sources carry stays');
  const analysis = built.report.sections[2].content;
  assert.match(analysis, /\*\*Quoted in a cited source:\*\* Talks between the union and the port authority resumed on Monday\. — “Negotiators returned to the table on Monday” \[S2\]/);
  assert.match(analysis, /\*\*Unverified:\*\* The strike will end this week\. \[S3\] Seen only in social posts; unconfirmed\./);
  assert.match(built.report.sections[4].content, /\*\*Hooks\*\*\n- Why your parcel is late/);
  assert.match(built.report.sections[5].content, /No statement from the port operator/);
  assert.deepEqual(built.sources.map(source => [source.id, source.status]), [['S1', 'Social post · unconfirmed'], ['S2', 'Excerpt collected by the research'], ['S3', 'Social post · unconfirmed'], ['S4', 'Supplemental post · unconfirmed']]);
  assert.equal(built.withheld, 0);
  const rendered = renderSocialResearchReport(built, '2026-10-16T20:00:00.000Z');
  assert.match(rendered.html, /Social Research Brief/); assert.match(rendered.html, /news\.example\.org\/port-talks/); assert.match(rendered.html, /Draft · analyst review required/);
  assert(!rendered.html.includes('LocalTry'), 'the research service is never named in the report');
  // A figure the sources do not carry is withheld, not reworded.
  const invented = { ...brief, findings: [...brief.findings, { id: 'F9', section: 'Reach', text: 'The campaign raised $4 million for the union.', evidenceIds: ['S1'] }] };
  const guarded = socialResearchReport({ request, brief: invented, supplemental: [] });
  assert.equal(guarded.withheld, 1); assert(!guarded.report.sections[1].content.includes('$4 million')); assert.match(guarded.gaps[0], /withheld/);
  assert.throws(() => socialResearchReport({ request, brief: { ...brief, evidence: [] }, supplemental: [] }), /No source to cite/);
  // The deck carries the same sections and sources, in the template's shape.
  const deck = parseDeck(socialResearchDeck({ report: built.report, sources: built.sources, subject: 'port strike', date: '2026-10-16' }));
  assert.deepEqual(deck.sections.map(section => section.title), ['Executive Summary', 'Context', 'Key findings', 'Analysis', 'Supplemental social posts', 'Creative development', 'Open questions', 'Method and coverage']);
  assert.equal(deck.sources.length, 4); assert.equal(deck.subtitle, 'Social Research');
  const keyFindings = deck.sections[2].slides[0].rows[0].cells[0].block;
  assert(keyFindings.type === 'bullets' && keyFindings.items[0].cites?.includes(1) && keyFindings.items[0].cites?.includes(2));
  assert(evidenceCorpus({ evidence: brief.evidence }).includes('12,400'));
});

test('a run creates the job once, audits before it supplements, issues the documents, and hands back when a slot ends first', async () => {
  const request = socialResearchRequestSchema.parse({ query: 'port strike', platform: 'reddit', briefingDeck: true });
  const order: string[] = [];
  let created = 0;
  const issuedPdf = (name: string) => ({ pdf: new Uint8Array(Buffer.from(`%PDF ${name}`)), filename: `${name}.pdf`, documentId: `TG-${name.toUpperCase().padEnd(4, 'X').slice(0, 4)}-0000-0001`, title: name, fingerprint: 'f', signed: true });
  const deps = {
    key: KEY,
    create: async () => { created++; order.push('create'); return { id: 'job_1', state: 'queued', analysisStatus: 'pending', analysis: null, analysisError: '' }; },
    wait: async (_id: string, _key: string, options: { until: number }) => { order.push('wait'); return options.until - Date.now() < 10_000 ? null : { id: 'job_1', state: 'succeeded', analysisStatus: 'succeeded', analysis: ANALYSIS, analysisError: '' }; },
    model: async () => null,
    audit: (async (run: { brief: unknown }) => { order.push('audit'); return { brief: checkBrief(run.brief as never).brief, ran: false, removed: { evidence: 0, claims: 0, findings: 0, creative: 0, quotes: 0, serviceText: 0 }, lowered: 0, notes: ['audit note'] }; }) as never,
    supplement: async () => { order.push('supplement'); return { evidence: [], notes: ['supplement note'], collectedPage: null }; },
    issue: async () => { order.push('issue'); return issuedPdf('report'); },
    issueDeck: async () => { order.push('deck'); return issuedPdf('deck'); },
  };
  const events: string[] = [];
  const kept: unknown[] = [];
  const first = await runSocialResearch(request, { signal: AbortSignal.timeout(5_000), issuedBy: 'acct', deps, emit: event => events.push(event.stage), waitUntil: Date.now() + 1_000, onSubmitted: async checkpoint => { kept.push(checkpoint); } });
  assert('pending' in first && first.pending.jobId === 'job_1', 'the slot ended first: the job is handed back');
  assert.deepEqual(kept, [first.pending], 'the job was kept before the wait');
  const second = await runSocialResearch(request, { signal: AbortSignal.timeout(5_000), issuedBy: 'acct', deps, emit: event => events.push(event.stage), checkpoint: first.pending, waitUntil: Date.now() + 60_000 });
  assert(!('pending' in second));
  assert.equal(created, 1, 'the second slot follows the job it was given');
  assert.deepEqual(order, ['create', 'wait', 'wait', 'audit', 'supplement', 'issue', 'deck'], 'the Conductor audits before anything else is collected');
  assert.deepEqual([...new Set(events)], ['starting', 'collecting', 'auditing', 'supplementing', 'issuing']);
  assert.deepEqual(second.notices, ['audit note', 'supplement note']);
  assert.deepEqual([second.summary.sources, second.summary.claims, second.report.documentId, second.deck?.documentId], [3, 3, 'TG-REPO-0000-0001', 'TG-DECK-0000-0001']);
  const outcome = outcomeOf(second);
  assert.equal(outcome.report.base64, Buffer.from('%PDF report').toString('base64'));
  const line = [...resultLine(outcome)].join('');
  assert.deepEqual(JSON.parse(line), { type: 'result', result: outcome }, 'the streamed result line is the same JSON, PDFs included');
  // Nothing relevant left: no report is fabricated.
  await assert.rejects(() => runSocialResearch(request, { signal: AbortSignal.timeout(5_000), issuedBy: 'acct', deps: { ...deps, audit: (async () => ({ brief: { ...readBrief(ANALYSIS), evidence: [] }, ran: true, removed: { evidence: 3, claims: 0, findings: 0, creative: 0, quotes: 0, serviceText: 0 }, lowered: 0, notes: [] })) as never }, checkpoint: first.pending, waitUntil: Date.now() + 60_000 }), hasFailure(502, 'provider_error'));
});

test('Social Research encodes LocalTry only; the page carries the research panel\'s inputs, the 30-minute notice and the email and presentation add-ons', () => {
  for (const path of ['lib/tracegrid/analyst/social-research/service.ts', 'lib/tracegrid/analyst/social-research/contract.ts', 'lib/tracegrid/analyst/social-research/report.ts', 'app/api/analyst/social-research/route.ts', 'app/(analyst)/analyst/social-research/SocialResearch.tsx']) {
    const source = readFileSync(path, 'utf8');
    assert(!/scrapecreators|scrape-creators|SCRAPE_CREATORS/i.test(source), `${path} does not encode Scrape Creators`);
  }
  const supplement = readFileSync('lib/tracegrid/analyst/social-research/supplement.ts', 'utf8');
  assert.match(supplement, /from '@\/lib\/tracegrid\/agents\/scrape-creators-search'/, 'supplemental posts come through the agents\' own search client');
  const client = readFileSync('lib/tracegrid/analyst/social-research/localtry.ts', 'utf8');
  assert.match(client, /Authorization: `Bearer \$\{key\}`/); assert(!/ltr_[a-f0-9]{20,}/.test(client), 'no key value in source');
  assert.match(client, /withApiCoordination\(LOCALTRY_PROVIDER, 'create-research-job'/); assert.match(client, /withApiCoordination\(LOCALTRY_PROVIDER, 'read-research-job'/);
  const page = readFileSync('app/(analyst)/analyst/social-research/SocialResearch.tsx', 'utf8');
  for (const text of ['MODE_LABELS[value]', 'Public post, profile, video, or page URL', 'Discovery query', 'Research depth', 'DEPTH_LABELS[value]', 'PLATFORM_LABELS[value]', 'up to 30 minutes', 'Briefing deck', 'Email the report when it is complete', 'Download presentation', '<ReportDocument source={{ pdf: result.report }}', 'RecipientsField']) assert(page.includes(text), text);
  const contract = readFileSync('lib/tracegrid/analyst/social-research/contract.ts', 'utf8');
  for (const text of ["'collect-url': 'Collect URL'", "discover: 'Discover posts'", "web: 'All public web'", "x: 'X (authenticated)'", "quick: 'Quick'", "deep: 'Deep + creative briefs'"]) assert(contract.includes(text), text);
  const store = readFileSync('app/(analyst)/analyst/social-research/run-store.ts', 'utf8');
  assert.match(store, /beforeunload/, 'closing the window while a run works asks first');
  assert.match(store, /choose email delivery to have TraceGrid finish it on its servers/);
  const sidebar = readFileSync('components/tracegrid/components/layout/Sidebar.jsx', 'utf8');
  assert(sidebar.includes("{ path: '/analyst/social-research', label: 'Social Research'"));
});
