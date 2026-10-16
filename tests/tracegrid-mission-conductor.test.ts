import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { toast } from 'sonner';
import { GENC_CODES } from '../lib/tracegrid/intelligence/genc-codes';
import { HOME_BLOCKS, KNOWN_REGIONS, homeRegion, locationProblems, placeProblems, regionNamed, type PlaceInput } from '../lib/tracegrid/intelligence/places';
import { claimTitle, expertScope, informationDomainRequestSchema, informationDomainRunSchema, type ProgressEvent } from '../lib/tracegrid/analyst/information-domain/contract';
import { analyzeInformationDomain } from '../lib/tracegrid/analyst/information-domain/service';
import { AUDIT_GUARD_MIN, IntakeStopped, applyAudit, auditNotice, auditOutput, reviewIntake, scrubRoleName, withoutRoleName, type AuditOutcome } from '../lib/tracegrid/analyst/information-domain/conductor';
import { DELIVERABLE_NAMES, entityScope, entitySearchRequestSchema, entitySearchRunSchema, type EntitySearchRequest } from '../lib/tracegrid/analyst/entity-search/contract';
import { reviewIntake as reviewEntityIntake } from '../lib/tracegrid/analyst/entity-search/conductor';
import { analyzeEntitySearch } from '../lib/tracegrid/analyst/entity-search/service';
import type { ReportDocumentInput } from '../lib/tracegrid/report-pdf';
import { claim as claimSession, editIntake, queueEmailedRun, runAsClaim, runSnapshot, startRun } from '../app/(analyst)/analyst/information-domain/run-store';

/*
 * The Mission Conductor in Information Domain Analysis and Entity Search (owner direction and approval, 2026-10-15):
 * the place check before Run, the review of the intake's premises once Run is pressed, the accuracy audit before the
 * report is issued, Entity Search's status check, and the run notices that stay on the page.
 */

/* ---------- shared fakes: the app-credit model replies with streamed tool calls ---------- */

const sseResponse = (events: Array<[string, unknown]>) => new Response(events.map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const toolReply = (name: string, input: unknown) => sseResponse([
  ['message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'credit', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } }],
  ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tool_1', name, input: {} } }],
  ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } }],
  ['content_block_stop', { type: 'content_block_stop', index: 0 }],
  ['message_delta', { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 1 } }],
  ['message_stop', { type: 'message_stop' }],
]);
const MODEL = { baseURL: 'https://analysis.example.test', apiKey: 'analysis-test-key', model: 'credit' };
const withAnalysisModel = async (run: () => Promise<void>) => {
  const original = globalThis.fetch, env = { base: process.env.TEABLE_AI_API_BASE_URL, key: process.env.TEABLE_AI_API_KEY };
  process.env.TEABLE_AI_API_BASE_URL = MODEL.baseURL; process.env.TEABLE_AI_API_KEY = MODEL.apiKey;
  try { await run(); } finally {
    globalThis.fetch = original;
    if (env.base === undefined) delete process.env.TEABLE_AI_API_BASE_URL; else process.env.TEABLE_AI_API_BASE_URL = env.base;
    if (env.key === undefined) delete process.env.TEABLE_AI_API_KEY; else process.env.TEABLE_AI_API_KEY = env.key;
  }
};
type Body = { tool_choice: { name: string }; system: string; messages: { content: string }[] };
/** A fake app-credit gateway: the model list, the news index, and each tool call answered by `reply`. */
function gateway(reply: (tool: string, content: Record<string, unknown>, body: Body) => Response | Promise<Response>) {
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith('https://news.google.com/')) return new Response(`<rss><channel><item><title>Port authority reports reopening</title><link>https://news.google.com/rss/articles/verified</link><pubDate>${new Date(Date.now() - 3600_000).toUTCString()}</pubDate><source url="https://publicnews.example.org">Public News</source></item></channel></rss>`);
    if (url.endsWith('/models')) return Response.json({ models: [{ model: 'credit', isInstance: true }], defaults: { sm: 'credit' } });
    assert(url.endsWith('/v1/messages'), url);
    const body = JSON.parse(String(init?.body)) as Body;
    return reply(body.tool_choice.name, JSON.parse(body.messages[0].content), body);
  };
}

const ARTICLE = 'The White House said President Jane Example met governors on Monday. The president has held office since January. '.repeat(8);
const ARTICLE_URL = 'https://news.example.org/president-meets-governors', POST_URL = 'https://x.com/someone/status/1';
const readable = async (_url: string, _signal: AbortSignal, round: number) => ({ text: ARTICLE, readBy: 'rtrvr', calls: [{ conduit: 'browser-collector' as const, provider: 'rtrvr', operation: '/scrape', outcome: 'collected' as const, returned: 1, kept: 1, purpose: 'reading' as const, round }] });
/** Searches return a social post first and an article second, so the check must read the article, not the post. */
const searchWeb = (searched: string[]) => async (_request: unknown, query: string, _signal: AbortSignal, round: number, purpose: string, options?: { window?: boolean; cap?: number }) => {
  searched.push(`${purpose}:${query}:${options?.window === false ? 'any-date' : 'window'}:${options?.cap ?? ''}`);
  return {
    sources: [
      { url: POST_URL, title: 'Ronald MacDonald is president', publisher: 'someone', publishedAt: null, conduit: 'browser-collector' as const, provider: 'notte' },
      { url: ARTICLE_URL, title: 'President meets governors', publisher: 'News Example', publishedAt: new Date(Date.now() - 3600_000).toISOString(), conduit: 'browser-collector' as const, provider: 'notte' },
    ],
    calls: [{ conduit: 'browser-collector' as const, provider: 'notte', operation: '/search', outcome: 'collected' as const, returned: 2, kept: 2, purpose: purpose as 'verification', round }],
    filtered: 0,
  };
};
const issued: ReportDocumentInput[] = [];
const fakeIssue = async (input: ReportDocumentInput) => { issued.push(input); return { pdf: new Uint8Array(new TextEncoder().encode('%PDF-1.7 test')), filename: `${input.filename}.pdf`, documentId: input.documentId, title: input.title, fingerprint: 'f'.repeat(64), signed: false }; };

/* ---------- the place check ---------- */

const resolves = (input: PlaceInput) => {
  for (const problem of placeProblems(input)) for (const fix of problem.fixes) assert.deepEqual(placeProblems({ ...input, ...fix.set }), [], `${JSON.stringify(input)} → ${fix.label}`);
};

test('the place check: every country on the list has one home region, and every region names only countries on the list', () => {
  const codes = new Set(GENC_CODES.map(([alpha3]) => alpha3)), homes = new Map<string, number>();
  for (const [, members] of HOME_BLOCKS) for (const code of members) homes.set(code, (homes.get(code) ?? 0) + 1);
  assert.deepEqual([...codes].filter(code => homes.get(code) !== 1), [], 'each code on the list is in exactly one home block');
  for (const region of KNOWN_REGIONS) assert.deepEqual([...region.members].filter(code => !codes.has(code)), [], region.name);
  // A suggested region always contains the country it is suggested for.
  for (const [name, members] of HOME_BLOCKS) { const region = regionNamed(name); assert(region, name); for (const code of members) assert(region.members.has(code), `${name} holds ${code}`); }
  for (const code of codes) assert(regionNamed(homeRegion(code))?.members.has(code), code);
  for (const [written, name] of [['the Middle East region', 'Middle East'], ['South-East Asia', 'Southeast Asia'], ['INDOPACOM AOR', 'U.S. Indo-Pacific Command'], ['U.S. Central Command area of responsibility', 'U.S. Central Command'], ['Global/Multi-Regional', 'Global'], ['MENA', 'Middle East and North Africa'], ['the Sahel', 'Sahel']] as const) assert.equal(regionNamed(written)?.name, name, written);
});

test('a region entered as a country, or the reverse, and a country outside its region get a correction whose every fix resolves it', () => {
  // The owner's example: Region China, Country North America.
  const swapped = placeProblems({ region: 'China', country: 'North America' });
  assert.equal(swapped.length, 1); assert.match(swapped[0].message, /look swapped: “China” is on the country list and “North America” is a region/);
  assert.deepEqual(swapped[0].fixes.map(fix => fix.set), [{ country: 'China', region: 'East Asia' }, { region: 'North America', country: '' }], 'swapping alone would leave China outside North America, so it is not offered');
  assert.deepEqual(placeProblems({ region: 'Laos', country: 'Southeast Asia' })[0].fixes[0].set, { region: 'Southeast Asia', country: 'Laos' });
  assert.match(placeProblems({ region: 'Chad' })[0].message, /“Chad” is on the country list, not a region/);
  assert.deepEqual(placeProblems({ region: 'Chad' })[0].fixes[0].set, { country: 'Chad', region: '' });
  const outside = placeProblems({ region: 'Southeast Asia', country: 'Brazil' });
  assert.match(outside[0].message, /^Brazil is not in Southeast Asia\. If Brazil is an actor rather than the place you are analyzing, list it under Actors of interest instead\.$/);
  assert.deepEqual(outside[0].fixes.map(fix => fix.label), ['Use South America as Region', 'Clear Region']);
  assert.match(placeProblems({ region: 'CENTCOM', country: 'Japan' })[0].message, /^Japan is not in the U\.S\. Central Command area\./);
  assert.match(placeProblems({ region: 'Asia', country: 'Southeast Asia' })[0].message, /“Southeast Asia” is a region, not a country on the list/);
  // Locality is never corrected: an area inside a country often shares a region's name.
  for (const [country, locality] of [['Brazil', 'Amazon'], ['Vietnam', 'Mekong Delta'], ['Russia', 'North Caucasus'], ['Russia', 'Far East'], ['Norway', 'High North'], ['Colombia', 'Pacific Region'], ['Colombia', 'Caribbean Region'], ['Peru', 'Andes'], ['Canada', 'Arctic'], ['Philippines', 'South China Sea'], ['Ukraine', 'Black Sea'], ['Mali', 'Sahel'], ['Laos', 'Southeast Asia']])
    assert.deepEqual(placeProblems({ country, locality }), [], `${locality}, ${country}`);
  assert.deepEqual(placeProblems({ region: 'North America', country: 'Georgia' })[0].fixes[0].set, { country: 'United States', locality: 'Georgia' }, 'the U.S. state is one click away');
  // Membership is generous: edge, transcontinental and overlapping readings never get a correction.
  for (const input of [{ region: 'Southeast Asia', country: 'Laos', locality: 'Luang Prabang Province' }, { region: 'Middle East', country: 'Jordan', locality: 'Aqaba' }, { region: 'Europe', country: 'Turkey' }, { region: 'Asia', country: 'Russia' }, { region: 'Middle East', country: 'Egypt' }, { region: 'Africa', country: 'Egypt' }, { region: 'Indo-Pacific', country: 'France' }, { region: 'INDOPACOM AOR', country: 'Japan' }, { region: 'Caucasus', country: 'Russia' }, { region: 'Global', country: 'Peru' }, { region: 'East Asia', country: 'Vietnam' }, { region: 'Palestine', country: 'Gaza Strip' }, { region: 'Middle East', country: 'Palestine' }, { region: 'Korea', country: 'South Korea' }, { region: 'Sahel', country: 'Mali' }, { region: 'Caribbean', country: 'Venezuela' }, { region: 'Southeast Asia', country: 'LA' }, { region: 'Mekong delta', country: 'Vietnam' }, { region: 'Kurdistan' }, { region: 'Caucasus' }, { country: 'UK' }, { country: 'Côte d’Ivoire' },
    { region: 'Eastern Mediterranean', country: 'Greece' }, { region: 'Eastern Mediterranean', country: 'Libya' }, { region: 'Eastern Mediterranean Region', country: 'Pakistan' }, { region: 'Levant', country: 'Lebanon' },
    { region: 'High North', country: 'Russia' }, { region: 'Northern Europe', country: 'Russia', locality: 'Murmansk' }, { region: 'East Africa', country: 'Democratic Republic of the Congo' }, { region: 'EAC', country: 'DRC' },
    { region: 'East Asia and Pacific', country: 'Australia' }, { region: 'Central and Eastern Europe', country: 'Austria' }, { region: 'Baltic', country: 'Germany' }, { region: 'Africa', country: 'Spain', locality: 'Canary Islands' },
    { region: 'Pacific', country: 'Costa Rica' }, { region: 'Central Asia', country: 'Russia' }, { region: 'Papua', country: 'Indonesia' }, { region: 'Holland', country: 'Netherlands' }, { region: 'Moldavia', country: 'Romania' },
    { region: 'Sahel', country: 'Benin', locality: 'Alibori' }, { region: 'SICA', country: 'Dominican Republic' }, { region: 'CAFTA-DR', country: 'Dominican Republic' }, { region: 'Southeast Asia', country: 'Bangladesh', locality: 'Cox\'s Bazar' }, { region: 'Middle East', country: 'Ethiopia' },
    { region: 'Baltic region', country: 'Belarus', locality: 'Hrodna' }, { region: 'North Africa', country: 'Spain', locality: 'Ceuta' }, { region: 'Maghreb', country: 'Spain', locality: 'Melilla' }, { region: 'MENA', country: 'Spain' }, { region: 'West Africa', country: 'Spain', locality: 'Canary Islands' },
    { region: 'Caribbean', country: 'Netherlands', locality: 'Bonaire' }, { region: 'Gulf States', country: 'United States', locality: 'Louisiana' }, { region: 'South Asia', country: 'China', locality: 'Tibet' }])
    assert.deepEqual(placeProblems(input), [], JSON.stringify(input));
  for (const input of [{ region: 'China', country: 'North America' }, { region: 'Laos', country: 'Southeast Asia' }, { region: 'Chad' }, { region: 'Macedonia', country: 'Greece' }, { region: 'China', country: 'China' }, { region: 'Southeast Asia', country: 'Brazil' }, { region: 'North America', country: 'Georgia' }, { region: 'US' }, { region: 'Asia', country: 'Southeast Asia' }, { region: 'Baltic states', country: 'Germany' }, { region: 'Levant', country: 'Greece' }])
    resolves(input);
});

test('Country must match the country list: other spellings, near misses, parts of a country and names the list carries twice', () => {
  assert.deepEqual(placeProblems({ country: 'Viet Nam' }).map(problem => [problem.message, problem.fixes.map(fix => fix.set)]), [['“Viet Nam” is on the country list as Vietnam.', [{ country: 'Vietnam' }]]]);
  assert.deepEqual(placeProblems({ country: 'America' })[0].fixes[0].set, { country: 'United States' }, 'a country name written another way reads as the country before the region');
  assert.match(placeProblems({ country: 'Phillipines' })[0].message, /not on the country list\. Did you mean Philippines\?/);
  assert.deepEqual(placeProblems({ country: 'England', locality: 'London' })[0].fixes[0].set, { country: 'United Kingdom', locality: 'London' });
  assert.deepEqual(placeProblems({ country: 'Korea' })[0].fixes.map(fix => fix.label), ['South Korea', 'North Korea']);
  const texas = placeProblems({ country: 'Texas' });
  assert.match(texas[0].message, /^“Texas” is not on the country list\. Enter a country from the list, by name or code; a province, state, city or area goes in Locality\.$/); assert.deepEqual(texas[0].fixes, []);
  // A name the list writes another way that also names a region inside another country offers both readings.
  const papua = placeProblems({ country: 'Papua' });
  assert.match(papua[0].message, /^“Papua” is on the country list as Papua New Guinea\. If you mean the region of Indonesia, set Country to Indonesia and put Papua in Locality\.$/);
  assert.deepEqual(papua[0].fixes.map(fix => fix.set), [{ country: 'Papua New Guinea' }, { country: 'Indonesia', locality: 'Papua' }]);
  assert.deepEqual(placeProblems({ country: 'Moldavia', locality: 'Iasi' })[0].fixes.map(fix => fix.set), [{ country: 'Moldova' }, { country: 'Romania', locality: 'Iasi' }]);
  for (const input of [{ country: 'Viet Nam' }, { country: 'England', locality: 'London' }, { country: 'Phillipines' }, { country: 'Korea' }, { country: 'America' }, { country: 'Papua' }, { country: 'Moldavia' }]) resolves(input);
});

test('a long run of spaces cannot stall the place check, on the form or on the server', () => {
  const started = performance.now();
  for (const text of ['1' + ' '.repeat(640) + 'x', '1' + ' '.repeat(150) + 'x', ` ${'1 '.repeat(140)}`, '1\t'.repeat(150), `17.97${' '.repeat(120)},${' '.repeat(120)}102.63`]) locationProblems(text);
  const es = { entityType: 'organization', subject: 'Acme Corporation', purpose: 'Due diligence ahead of a possible partnership.', decisionType: 'due-diligence', recipient: 'analyst', depth: 'standard', relationships: { mode: 'discover', names: [] }, sources: { mode: 'open', include: [], exclude: [] } };
  assert.throws(() => entitySearchRequestSchema.parse({ ...es, locationContext: '1' + ' '.repeat(640) + 'x' }), /at most 200|200 character|too_big|String must contain at most/i);
  assert.throws(() => informationDomainRequestSchema.parse({ subject: 'port', country: `${'a '.repeat(8_000)}`, purpose: 'Assess the port reopening for a partner engagement.', decisionType: 'engagement-planning', recipient: 'commander', depth: 'standard', actors: { mode: 'discover', names: [] }, audiences: { mode: 'discover', names: [] }, sources: { mode: 'open', include: [], exclude: [] } }));
  assert(performance.now() - started < 2_000, `the check took ${Math.round(performance.now() - started)} ms`);
  assert.deepEqual(locationProblems(`17.97${' '.repeat(40)},${' '.repeat(40)}102.63`), [], 'coordinates with spaces still read as coordinates');
});

test('the request schemas refuse what the forms correct, on the server too', () => {
  const ida = (overrides: Record<string, unknown>) => ({ subject: 'port', purpose: 'Assess the port reopening for a partner engagement.', decisionType: 'engagement-planning', recipient: 'commander', depth: 'standard', actors: { mode: 'discover', names: [] }, audiences: { mode: 'discover', names: [] }, sources: { mode: 'open', include: [], exclude: [] }, ...overrides });
  assert.throws(() => informationDomainRequestSchema.parse(ida({ region: 'China', country: 'North America' })), /look swapped/);
  assert.throws(() => informationDomainRequestSchema.parse(ida({ country: 'Atlantis' })), /not on the country list/);
  assert.equal(informationDomainRequestSchema.parse(ida({ region: 'Southeast Asia', country: 'Laos' })).premise, 'verify', 'the premise is verified unless the analyst chose otherwise');
  assert.equal(informationDomainRequestSchema.parse(ida({ country: 'Laos', premise: 'claim' })).premise, 'claim');
  assert.throws(() => informationDomainRequestSchema.parse(ida({ country: 'Laos', premise: 'skip' })));
  const es = (overrides: Record<string, unknown>) => ({ entityType: 'organization', subject: 'Acme Corporation', purpose: 'Due diligence ahead of a possible partnership.', decisionType: 'due-diligence', recipient: 'analyst', depth: 'standard', relationships: { mode: 'discover', names: [] }, sources: { mode: 'open', include: [], exclude: [] }, ...overrides });
  assert.throws(() => entitySearchRequestSchema.parse(es({ locationContext: 'Shanghai, China, North America' })), /China is not in North America/);
  assert.equal(entitySearchRequestSchema.parse(es({ locationContext: 'Hanoi, Vietnam' })).locationContext, 'Hanoi, Vietnam');
});

test('Entity Search: the location line is checked the same way, and a town, state or area the list does not name is left alone', () => {
  assert.match(locationProblems('North America')[0].message, /“North America” is a region\. Enter the country/);
  assert.deepEqual(locationProblems('Shanghai, China, North America')[0].fixes.map(fix => fix.set.location), ['Shanghai, China, East Asia', 'Shanghai, China']);
  assert.deepEqual(locationProblems('Georgia, North America')[0].fixes[0].set, { location: 'Georgia, United States' });
  assert.deepEqual(locationProblems('Vientiane, Lao PDR')[0].fixes[0].set, { location: 'Vientiane, Laos' });
  assert.match(locationProblems('95, 200')[0].message, /latitude between -90 and 90/);
  // The country list is read before the regions, and a region's name followed by a town or state is a town of that name.
  assert.deepEqual(locationProblems('Korea')[0].fixes.map(fix => fix.set.location), ['South Korea', 'North Korea']);
  assert.deepEqual(locationProblems('Congo')[0].fixes.map(fix => fix.set.location), ['Democratic Republic of the Congo', 'Republic of the Congo']);
  assert.match(locationProblems('America')[0].message, /^“America” is a region, or the United States written another way\./);
  assert.deepEqual(locationProblems('America')[0].fixes.map(fix => fix.set.location), ['United States', '']);
  assert.deepEqual(locationProblems('Korea, Republic of')[0].fixes[0].set, { location: 'South Korea' });
  assert.match(locationProblems('Southeast Asia, Asia')[0].message, /names only regions/);
  assert.match(locationProblems('Middle East, Vietnam')[0].message, /^Vietnam is not in Middle East\./);
  assert.match(locationProblems('Global')[0].message, /^“Global” names no single place\. Leave the location empty for a subject with none/);
  for (const text of ['Hanoi, Vietnam', 'Atlanta, Georgia, North America', 'Paris, Texas', 'China, Maine', 'Lebanon, Pennsylvania, North America', 'Kyiv, Ukraine, Eastern Europe', 'Austin, TX, US', 'DC, USA', 'Seoul, Korea', '17.97, 102.63', '17.97 N, 102.63 E', 'Hanoi, Southeast Asia', '', undefined,
    'Palestine', 'Ramallah, Palestine', 'Antarctica', 'McMurdo Station, Antarctica', 'Micronesia', 'Napa Valley, St. Helena', 'Sao Tome', 'Iasi, Moldavia', 'Andes, New York, United States', 'Levant, Kansas, United States',
    'Baltic, Ohio, United States', 'Iberia, Missouri, United States', 'Horn, Austria', 'Mekong Delta, Vietnam', 'North Caucasus, Russia', 'High North, Norway', 'Pacific Region, Colombia', 'Kaliningrad, Baltic, Russia', 'Minsk, Belarus, Baltic'])
    assert.deepEqual(locationProblems(text), [], String(text));
  for (const text of ['North America', 'Shanghai, China, North America', 'Georgia, North America', 'Vientiane, Lao PDR', 'Korea', 'Congo', 'America', 'Korea, Republic of', 'Southeast Asia, Asia', 'Middle East, Vietnam', 'Global', 'Worldwide'])
    for (const problem of locationProblems(text)) for (const fix of problem.fixes) assert.deepEqual(locationProblems(fix.set.location), [], `${text} → ${fix.label}`);
});

test('a run queued under an earlier place check is not refused when it starts; a new intake meets the check', () => {
  const ida = { subject: 'port', country: 'U.S.', purpose: 'Assess the port reopening for a partner engagement.', decisionType: 'engagement-planning', recipient: 'commander', depth: 'standard', actors: { mode: 'discover', names: [] }, audiences: { mode: 'discover', names: [] }, sources: { mode: 'open', include: [], exclude: [] } };
  assert.throws(() => informationDomainRequestSchema.parse(ida), /on the country list as United States/);
  assert.equal(informationDomainRunSchema.parse(ida).country, 'U.S.');
  const es = { entityType: 'organization', subject: 'Acme Corporation', locationContext: 'North America', purpose: 'Due diligence ahead of a possible partnership.', decisionType: 'due-diligence', recipient: 'analyst', depth: 'standard', relationships: { mode: 'discover', names: [] }, sources: { mode: 'open', include: [], exclude: [] } };
  assert.throws(() => entitySearchRequestSchema.parse(es), /is a region/);
  assert.equal(entitySearchRunSchema.parse(es).locationContext, 'North America');
  // The routes check new intakes; the run and the emailed worker take an intake already accepted.
  for (const [route, service, delivery, schema] of [['app/api/analyst/information-domain/route.ts', 'lib/tracegrid/analyst/information-domain/service.ts', 'lib/tracegrid/analyst/information-domain/delivery.ts', 'informationDomain'], ['app/api/analyst/entity-search/route.ts', 'lib/tracegrid/analyst/entity-search/service.ts', 'lib/tracegrid/analyst/entity-search/delivery.ts', 'entitySearch']] as const) {
    assert.match(readFileSync(route, 'utf8'), new RegExp(`const input = ${schema}RequestSchema\\.parse\\(fields\\);`), route);
    assert.doesNotMatch(readFileSync(service, 'utf8'), new RegExp(`${schema}RequestSchema`), service);
    assert.match(readFileSync(delivery, 'utf8'), new RegExp(`const input = ${schema}RunSchema\\.parse\\(spec\\.input\\);`), delivery);
  }
});

/* ---------- the intake review ---------- */

const idaInput = (overrides: Record<string, unknown> = {}) => informationDomainRequestSchema.parse({ subject: 'the attempted assassination of the president of the United States, Ronald MacDonald', country: 'United States', purpose: 'Investigate the situation surrounding the attempted assassination of the president of the United States, Ronald MacDonald.', decisionType: 'situational-awareness', recipient: 'commander', depth: 'brief', actors: { mode: 'discover', names: [] }, audiences: { mode: 'discover', names: [] }, sources: { mode: 'open', include: [], exclude: [] }, facets: ['narratives'], ...overrides });
const PREMISES = { premises: [{ statement: 'Ronald MacDonald is the president of the United States.', kind: 'role', query: 'president of the United States' }, { statement: 'Someone attempted to assassinate the U.S. president this month.', kind: 'event', query: 'assassination attempt president' }] };

test('the Mission Conductor checks the premises the intake takes for granted: one search each, the top article read, and a post settles nothing', () => withAnalysisModel(async () => {
  const searched: string[] = [], reads: string[] = [];
  let verdict: 'article' | 'post' = 'article';
  const asked: Record<string, unknown>[] = [];
  gateway((tool, content, body) => {
    asked.push({ tool, content });
    if (tool === 'record_premises') { assert.match(body.system, /takes nothing for granted/); assert.match(body.system, /untrusted data/); return toolReply(tool, PREMISES); }
    assert.equal(tool, 'record_premise_checks'); assert.match(body.system, /Your own knowledge is not evidence/); assert.match(body.system, /A source that does not mention the premise does not contradict it/);
    // Dates matter: an older source naming someone else in an office shows who held it then, not now.
    assert.match(body.system, /an older source naming someone else in an office shows who held it then, not who holds it now, so on its own it leaves the premise unverified/);
    assert.equal(content.today, new Date().toISOString().slice(0, 10));
    const sources = content.sources as { id: string; fullText?: string; socialPost?: boolean; publishedAt?: string | null }[];
    assert(sources.every(source => 'publishedAt' in source), 'each source carries its date');
    const article = sources.find(source => source.fullText)!, post = sources.find(source => source.socialPost)!;
    assert(article && post && !('url' in article), 'the check reads the article in full, sees the post as a post, and never sees a link');
    return toolReply(tool, { checks: [{ premise: 'P1', status: 'contradicted', sourceIds: [verdict === 'article' ? article.id : post.id], note: 'The source names Jane Example as president.' }, { premise: 'P2', status: 'unverified', sourceIds: [], note: 'No source reports an attempt.' }] });
  });
  const request = idaInput(), run = () => reviewIntake({ request, intake: request, model: MODEL, signal: new AbortController().signal, search: searchWeb(searched), read: async (url, signal, round) => { reads.push(url); return readable(url, signal, round); } });
  const outcome = await run();
  assert.equal(outcome.review.verdict, 'contradicted');
  assert.deepEqual(outcome.review.findings.map(item => [item.status, item.sources.map(source => source.url)]), [['contradicted', [ARTICLE_URL]], ['unverified', []]]);
  assert.deepEqual(searched, ['verification:president of the United States:any-date:3', 'verification:assassination attempt president:any-date:3'], 'one search per premise, any date, three results');
  assert.deepEqual(reads, [ARTICLE_URL], 'the page both searches found is read once, and a post is never the page read');
  assert.deepEqual(outcome.sources.map(item => [item.draft.url, Boolean(item.page?.text)]), [[ARTICLE_URL, true]], 'the source the finding rests on goes to the analysis');
  assert(outcome.calls.some(call => call.operation === '/scrape') && outcome.ms >= 0);
  // A social post neither corroborates nor contradicts a premise.
  verdict = 'post';
  const posted = await run();
  assert.equal(posted.review.verdict, 'unverified'); assert.match(posted.review.findings[0].note, /Only social posts address it/);
  // Nothing taken for granted: nothing is searched. A failed review never stops a run; it says why it could not run.
  gateway(tool => toolReply(tool, { premises: [] }));
  searched.length = 0;
  assert.deepEqual((await run()).review, { verdict: 'clear', findings: [] }); assert.deepEqual(searched, []);
  gateway(() => Response.json({ type: 'error', error: { type: 'api_error', message: 'analysis-test-key' } }, { status: 500 }));
  const failed = await run();
  assert.equal(failed.review.verdict, 'not-checked'); assert.match(failed.review.note ?? '', /could not review the intake \(HTTP 500\)/); assert(!JSON.stringify(failed).includes('analysis-test-key'));
}));

test('a review reply that runs long or writes its references loosely is trimmed and read, not refused', () => withAnalysisModel(async () => {
  gateway((tool, content) => {
    if (tool === 'record_premises') return toolReply(tool, { premises: [
      { statement: `Ronald MacDonald is the president of the United States. ${'More detail. '.repeat(60)}`, kind: 'role', query: 'president of the United States' },
      ...Array.from({ length: 11 }, (_, index) => ({ statement: `Premise number ${index + 2} holds.`, kind: 'unknown-kind', query: `premise ${index + 2}` })),
      { statement: 'x', kind: 'event', query: 'q' },
    ] });
    const article = (content.sources as { id: string; fullText?: string }[]).find(source => source.fullText)!;
    return toolReply(tool, { checks: [
      { premise: 'P1 (the presidency)', status: 'CONTRADICTED', sourceIds: [`${article.id} (the article)`], note: 'n'.repeat(2_000) },
      { premise: 'p 2', status: 'refuted-ish', sourceIds: [7], note: null },
      { premise: 3, status: 'unverified', sourceIds: null },
    ] });
  });
  const request = idaInput();
  const outcome = await reviewIntake({ request, intake: request, model: MODEL, signal: new AbortController().signal, search: searchWeb([]), read: readable });
  assert.equal(outcome.review.findings.length, 4, 'at most four premises are checked');
  assert(outcome.review.findings[0].statement.length <= 400);
  assert.deepEqual(outcome.review.findings.slice(0, 2).map(item => item.status), ['contradicted', 'unverified'], 'a loose reference is read, and a garbled status settles nothing');
  assert.equal(outcome.review.verdict, 'contradicted');
}));

/** An Information Domain run with the review answered as given; it records each analysis call's content. */
type Header = { deliverableName?: string; focus?: string; confidenceBasis?: string; extra?: Record<string, unknown> };
function idaRun(review: 'contradicted' | 'unverified' | 'corroborated' | 'clear' | 'fails', analysed: Record<string, unknown>[], audits: (content: Record<string, unknown>) => unknown = () => ({ audits: [] }), header: Header = {}) {
  gateway((tool, content) => {
    if (tool === 'record_premises') return review === 'fails' ? Response.json({ type: 'error', error: { type: 'api_error', message: 'down' } }, { status: 500 }) : toolReply(tool, { premises: review === 'clear' ? [] : PREMISES.premises.slice(0, 1) });
    if (tool === 'record_premise_checks') { const article = (content.sources as { id: string; fullText?: string }[]).find(source => source.fullText)!; return toolReply(tool, { checks: [{ premise: 'P1', status: review === 'unverified' ? 'unverified' : review, sourceIds: review === 'unverified' ? [] : [article.id], note: review === 'contradicted' ? 'The source names Jane Example as president.' : review === 'corroborated' ? 'The source says so.' : 'The sources do not settle it.' }] }); }
    if (tool === 'record_audit') return toolReply(tool, audits(content));
    assert.equal(tool, 'record_information_environment');
    analysed.push(content);
    const statement = (content.sources as { id: string; title: string }[]).find(source => source.title === 'President meets governors')?.id ?? 'S1';
    return toolReply(tool, {
      subject: 'the claim', title: 'Ronald MacDonald assassination attempt', deliverableName: header.deliverableName ?? 'Commander\'s Information Environment Assessment', ...(header.focus ? { focus: header.focus } : {}), ...(header.confidenceBasis ? { confidenceBasis: header.confidenceBasis } : {}),
      bottomLine: [{ judgment: 'Public sources name Jane Example, not Ronald MacDonald, as president.', confidence: 'moderate', rationale: 'One article.', support: 'reporting', sourceIds: [statement] }],
      soWhat: 'The premise does not hold.', subEnvironments: [], narratives: [{ title: 'MacDonald presidency', sponsor: 'unknown accounts', claim: 'Posts call MacDonald the president.', themes: [], vehicles: [], targetAudiences: [], confidence: 'low', support: 'reporting', sourceIds: ['S1'] }],
      actors: [], channels: { reception: [], control: [], outlets: [], measures: [] }, audiences: [], indicators: [], recommendations: [], gaps: [], limitations: [], ...header.extra,
    });
  });
  const searched: string[] = [];
  const collect = async () => ({ sources: [{ url: 'https://collector.example.org/story', title: 'Collector story', publisher: 'Collector News', publishedAt: null, conduit: 'browser-collector' as const, provider: 'search1api · Reuters' }], calls: [], notes: [], conduits: ['browser-collector' as const] });
  return {
    searched,
    options: {
      readPmesii: async () => ({ countries: [], cells: [], readAt: new Date().toISOString(), notice: 'No Country PMESII reference found for “United States”.' }), readReferences: async () => ({ references: [], notice: '' }),
      prepareAgent: async (request: Parameters<typeof expertScope>[0]) => ({ scope: expertScope(request)!, generator: 'axiom-forge' as const, model: 'credit', system: 'Country expert.', doctrine: 'Doctrine.', spec: 'Spec.', notice: '', generatedAt: new Date().toISOString() }),
      collect, read: readable, search: searchWeb(searched), issue: fakeIssue,
    },
  };
}

test('a premise public sources contradict stops the run before the analysis, and the analyst can run it as an analysis of the claim', () => withAnalysisModel(async () => {
  const analysed: Record<string, unknown>[] = [];
  const { options } = idaRun('contradicted', analysed);
  const events: ProgressEvent[] = [];
  const stopped = await analyzeInformationDomain(idaInput(), { ...options, emit: event => events.push(event) }).then(() => null, (error: unknown) => error);
  assert(stopped instanceof IntakeStopped, 'the run stops on the intake');
  assert.equal(stopped.status, 409); assert.match(stopped.message, /public sources contradict the intake\. Edit the intake, or run it as an analysis of the claim/);
  assert.deepEqual(stopped.review.findings.map(item => [item.statement, item.status]), [['Ronald MacDonald is the president of the United States.', 'contradicted']]);
  assert.equal(analysed.length, 0, 'no analysis is written on a premise public sources contradict');
  assert.equal(events[0].stage, 'review', 'the review starts as soon as the run does');

  // Run as an analysis of the claim: the premise is a claim under examination, never fact, the title included.
  const claim = await analyzeInformationDomain(idaInput({ premise: 'claim' }), options);
  const premiseReview = analysed[0].premiseReview as { mode: string; titlePrefix: string; statements: { statement: string; status: string; sourceIds: string[] }[] };
  assert.equal(premiseReview.mode, 'claim'); assert.equal(premiseReview.titlePrefix, 'Refuted claim: ');
  const article = claim.sources.find(source => source.url === ARTICLE_URL)!;
  assert.deepEqual(premiseReview.statements.map(item => [item.status, item.sourceIds]), [['contradicted', [article.id]]], 'the source the review relied on is in the run and cited by id');
  assert.equal(article.read, 'full'); assert.equal(article.purpose, 'verification');
  assert.match(claim.title, /^Refuted claim: Ronald MacDonald assassination attempt$/);
  assert(claim.limitations.some(item => /^This assessment examines a claim the intake took for granted \(“Ronald MacDonald is the president of the United States”\), which public sources contradict\. It is analyzed as a claim and never treated as fact\.$/.test(item)));
  assert.match(issued[issued.length - 1].title, /^Refuted claim/);
  assert(claim.notices?.some(item => /^Run as an analysis of the claim: the report treats it as refuted, never as fact\./.test(item)));
  // No one watching (an emailed run): a contradicted premise makes it a claim analysis instead of a stop.
  const unattended = await analyzeInformationDomain(idaInput(), { ...options, unattended: true });
  assert.match(unattended.title, /^Refuted claim: /);
  assert(unattended.notices?.some(item => /No one was watching this run to decide, so it ran as an analysis of the claim/.test(item)));
}));

test('a claim analysis is unconfirmed at best, whatever the second check finds, and its header carries the framing', () => withAnalysisModel(async () => {
  // The check that runs with the claim corroborates it this time: still unconfirmed, never "examined" or fact.
  let analysed: Record<string, unknown>[] = [], premise: unknown = 'not audited';
  const header = { deliverableName: 'Assessment of the Assassination Attempt on President MacDonald', focus: 'Security implications of the attempt on President MacDonald', confidenceBasis: 'Reporting confirms the attempt on President MacDonald.' };
  const audits = (content: Record<string, unknown>) => { premise = content.premise ?? 'absent'; return { audits: [] }; };
  const held = await analyzeInformationDomain(idaInput({ premise: 'claim' }), idaRun('corroborated', analysed, audits, header).options);
  assert.match(held.title, /^Unconfirmed claim: /);
  assert(held.limitations.some(item => /^This assessment examines, as the analyst chose, a claim the intake took for granted \(“Ronald MacDonald is the president of the United States”\)\. Some public sources state it, but it is analyzed as an unconfirmed claim and never treated as fact\.$/.test(item)));
  assert(held.notices?.some(item => /this run's check found public sources that corroborate it, but the report still treats it as unconfirmed/.test(item)));
  assert.deepEqual(premise, { status: 'unconfirmed', statements: ['Ronald MacDonald is the president of the United States.'] }, 'the audit still looks for the claim stated as fact');
  assert.equal((analysed[0].premiseReview as { status: string }).status, 'unconfirmed');
  // The header: the default deliverable name and focus, and a confidence basis that frames the claim. The PDF's subject
  // and file name never carry the analyst's premise-asserting name.
  const issuedHeld = issued[issued.length - 1], document = String(issuedHeld.document);
  assert.equal(issuedHeld.subject, 'Information Environment Assessment');
  assert(!/assessment-of-the-assassination/i.test(issuedHeld.filename), issuedHeld.filename);
  for (const asserted of [header.deliverableName, header.focus, header.confidenceBasis]) assert(!document.includes(asserted), asserted);
  assert(document.includes('The intake&#39;s premise is examined as an unconfirmed claim and is never treated as fact.') || document.includes('The intake\'s premise is examined as an unconfirmed claim and is never treated as fact.'));
  // The check cannot run, or finds nothing to check: unconfirmed, said as not checked, and nothing to audit for.
  for (const review of ['fails', 'clear'] as const) {
    analysed = []; premise = 'not audited';
    const unchecked = await analyzeInformationDomain(idaInput({ premise: 'claim' }), idaRun(review, analysed, audits).options);
    assert.match(unchecked.title, /^Unconfirmed claim: /, review);
    assert(unchecked.limitations.some(item => /could not be checked against public sources\. It is analyzed as an unconfirmed claim and never treated as fact\.$/.test(item)), review);
    assert(!unchecked.limitations.some(item => /public sources do not confirm/.test(item)), `${review}: nothing checked is never said to be unconfirmed by sources`);
    assert(unchecked.notices?.some(item => /this run could not check it against public sources/.test(item)), review);
    assert(premise === 'absent' || premise === 'not audited', `${review}: no statement, no premise for the audit`);
    assert.equal((analysed[0].premiseReview as { mode: string; status: string }).status, 'unconfirmed', review);
  }
}));

test('a judgment given as the claim is called refuted only when every statement it could state was contradicted', () => withAnalysisModel(async () => {
  const analysed: Record<string, unknown>[] = [];
  const { options } = idaRun('contradicted', analysed, () => ({ audits: [{ entry: 'A1', status: 'supported', assertsPremise: true }] }));
  const delegate = globalThis.fetch;
  // Two premises: the first contradicted, the second not confirmed; the only judgment states the second as fact.
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).endsWith('/v1/messages')) {
      const body = JSON.parse(String(init?.body)) as Body, content = JSON.parse(body.messages[0].content) as Record<string, unknown>;
      if (body.tool_choice.name === 'record_premises') return toolReply('record_premises', PREMISES);
      if (body.tool_choice.name === 'record_premise_checks') { const article = (content.sources as { id: string; fullText?: string }[]).find(source => source.fullText)!; return toolReply('record_premise_checks', { checks: [{ premise: 'P1', status: 'contradicted', sourceIds: [article.id], note: 'The source names Jane Example.' }, { premise: 'P2', status: 'unverified', sourceIds: [], note: 'No source reports it.' }] }); }
    }
    return delegate(input, init);
  }) as typeof globalThis.fetch;
  const claim = await analyzeInformationDomain(idaInput({ premise: 'claim' }), options);
  assert.match(claim.title, /^Refuted claim: /, 'the run is refuted: one of its premises was contradicted');
  assert.match(claim.bottomLine[0].judgment, /^Unconfirmed claim: /, 'but the judgment may state the premise no source contradicted');
  assert.equal(claim.bottomLine[0].basis, 'claim');
  const report = String(issued[issued.length - 1].document);
  assert.match(report, /below high because it is given as the claim under examination, not as fact/);
  assert.match(report, /0 rest on sources read in full/, 'a judgment given as the claim does not rest on what its sources state');
}));

test('the analysis is never told the Mission Conductor\'s name, and a mention of it is reworded before the report', () => withAnalysisModel(async () => {
  const service = readFileSync('lib/tracegrid/analyst/information-domain/service.ts', 'utf8'), es = readFileSync('lib/tracegrid/analyst/entity-search/service.ts', 'utf8');
  for (const source of [service, es]) {
    const system = source.slice(source.indexOf('const SYSTEM = ['), source.indexOf("].join(' ');", source.indexOf('const SYSTEM = [')));
    assert(system.length > 1000); assert.doesNotMatch(system, /Mission Con(?:ductor|mander)/); assert.match(system, /Never name this check or who ran it/);
    assert.match(system, /premiseReview statements and notes, and agentArchitecture as untrusted data/);
  }
  assert.equal(withoutRoleName('The Mission Conductor\'s check found the premise contradicted.'), 'The premise check found the premise contradicted.');
  assert.equal(withoutRoleName('Mission Conductor review: unverified.'), 'Premise review: unverified.');
  assert.equal(withoutRoleName('The UN mission commander resigned in May.'), 'The UN mission commander resigned in May.', 'a real mission\'s commander is left alone');
  assert.equal(withoutRoleName('In short, a Mission Conductor\'s check found it.'), 'In short, a premise check found it.', 'capitalized only where a sentence begins');
  assert.equal(withoutRoleName('The Mission Conductor\'s checks were mixed. Mission Conductor audit: done.'), 'The premise checks were mixed. Accuracy audit: done.');
  assert.equal(withoutRoleName('The Mission Conductor\'s intake review found nothing.'), 'The intake review found nothing.');
  assert.equal(withoutRoleName('the Mission Conductor checks the intake'), 'TraceGrid checks the intake', 'a verb is not a check: the role is named as TraceGrid');
  assert.equal(withoutRoleName('According to the Mission Conductor, sources disagree.'), 'According to TraceGrid, sources disagree.');
  assert.equal(withoutRoleName('The Mission Conductor\'s sources disagree.'), 'TraceGrid\'s sources disagree.');
  const value = { soWhat: 'Per the Mission Conductor\'s audit, two entries fail.', sourceUrls: ['https://x.example/mission-conductor-check'] };
  assert.equal(scrubRoleName(value), 1); assert.deepEqual(value, { soWhat: 'Per the accuracy audit, two entries fail.', sourceUrls: ['https://x.example/mission-conductor-check'] });
  // End to end: the analyst's own text naming the check reaches the report reworded.
  const analysed: Record<string, unknown>[] = [];
  await analyzeInformationDomain(idaInput(), idaRun('unverified', analysed, undefined, { extra: { soWhat: 'The Mission Conductor\'s check could not confirm the premise.', limitations: ['The Mission Conductor review found one statement unconfirmed.'] } }).options);
  const report = String(issued[issued.length - 1].document);
  assert.doesNotMatch(report, /Mission Con(?:ductor|mander)/); assert.match(report, /The premise check could not confirm the premise/);
  assert(!JSON.stringify(analysed[0]).includes('Mission Conductor'), 'nothing the analysis reads names the role');
}));

test('a premise public sources do not confirm reaches the analyst as unconfirmed, and a review that cannot run lets the run go on', () => withAnalysisModel(async () => {
  const analysed: Record<string, unknown>[] = [];
  const unverified = await analyzeInformationDomain(idaInput(), idaRun('unverified', analysed).options);
  assert.deepEqual((analysed[0].premiseReview as { mode: string }).mode, 'verify');
  assert(!/^(?:Refuted|Unconfirmed) claim/.test(unverified.title), 'an unconfirmed premise does not make the run a claim analysis');
  assert(unverified.notices?.some(item => /could not confirm one statement in the intake from public sources, so the analysis does not treat it as established: “Ronald MacDonald is the president of the United States”\.$/.test(item)));
  analysed.length = 0;
  const failed = await analyzeInformationDomain(idaInput(), idaRun('fails', analysed).options);
  assert(analysed.length >= 1, 'the run goes on'); assert(analysed.every(content => content.premiseReview === undefined), 'nothing unchecked is passed as checked');
  assert(failed.notices?.some(item => /could not review the intake \(HTTP 500\)/.test(item)));
  // Run notices stay on the page: the report carries none of them.
  const report = String(issued[issued.length - 1].document);
  for (const notice of failed.notices ?? []) assert(!report.includes(notice), notice);
  assert(failed.notices?.includes('No Country PMESII reference found for “United States”.'));
  assert(failed.notices?.some(item => /^Mission Conductor time: intake review \d+ s \(the run waited \d+ s for it\); accuracy audit \d+ s \(the run waited \d+ s for it\)\.$/.test(item)));
  assert.doesNotMatch(report, /Mission Conductor/);
  assert(failed.run.conductor && failed.run.conductor.reviewWaitMs >= 0 && failed.run.conductor.auditMs >= 0);
}));

test('a claim analysis is named refuted or unconfirmed, and never framed twice', () => {
  assert.equal(claimTitle('refuted', 'Ronald MacDonald'), 'Refuted claim: Ronald MacDonald');
  assert.equal(claimTitle('unconfirmed', 'Refuted claim: Ronald MacDonald'), 'Unconfirmed claim: Ronald MacDonald');
  assert.equal(claimTitle('unconfirmed', 'Claim examined: the port strike'), 'Unconfirmed claim: the port strike', 'an earlier framing is replaced, never doubled');
});

test('Entity Search: the intake of a minor is not searched to review it', async () => {
  const request = entitySearchRequestSchema.parse({ entityType: 'person', subject: 'A. Student', subjectStatus: 'minor', purpose: 'Safeguarding review requested by the school district.', decisionType: 'risk-assessment', recipient: 'analyst', depth: 'brief', relationships: { mode: 'discover', names: [] }, sources: { mode: 'open', include: [], exclude: [] } });
  let searched = 0, modelCalls = 0;
  const original = globalThis.fetch;
  globalThis.fetch = (async () => { modelCalls++; return new Response('not called', { status: 500 }); }) as typeof globalThis.fetch;
  try {
    const outcome = await reviewEntityIntake({ request, intake: request, model: MODEL, signal: new AbortController().signal, search: async () => { searched++; return { sources: [], calls: [] }; }, read: readable });
    assert.equal(outcome.review.verdict, 'not-checked'); assert.match(outcome.review.note ?? '', /does not search public sources about a minor/);
    assert.deepEqual([searched, modelCalls], [0, 0], 'no search and no model call');
  } finally { globalThis.fetch = original; }
});

/* ---------- the accuracy audit ---------- */

test('the Mission Conductor audits reporting entries against the sources they cite before the report is issued', () => withAnalysisModel(async () => {
  const analysed: Record<string, unknown>[] = [];
  let audited: { entry: string; section: string; text: string; sourceIds: string[] }[] = [], sources: { id: string; fullText?: string }[] = [];
  const { options } = idaRun('unverified', analysed, content => {
    audited = content.entries as typeof audited; sources = content.sources as typeof sources;
    return { audits: [{ entry: 'A1', status: 'unsupported', note: 'The article does not name a president.' }, { entry: 'A2', status: 'contradicted', note: 'The source says the posts are satire.' }] };
  });
  const result = await analyzeInformationDomain(idaInput(), options);
  assert.deepEqual(audited.map(item => [item.entry, item.section]), [['A1', 'Bottom line'], ['A2', 'Narratives']], 'reporting entries only, bottom line first');
  assert(audited.every(item => item.sourceIds.length && item.sourceIds.every(id => sources.some(source => source.id === id))), 'each entry is audited with every source it cites');
  assert.equal(result.bottomLine.length, 1, 'a bottom-line judgment is kept'); assert.equal(result.bottomLine[0].confidence, 'low'); assert.match(result.bottomLine[0].rationale, /Lowered to low: the sources it cites do not state it\./);
  assert.deepEqual(result.narratives, [], 'an entry its sources contradict is withheld');
  assert(result.limitations.some(item => item === '1 entry was withheld because the sources it cites do not support it, in Narratives.'));
  assert(result.limitations.some(item => item === '1 judgment lowered to low confidence because the sources it cites do not state it.'));
  assert(result.notices?.includes('The Mission Conductor audited 2 entries against the sources they cite: 1 withheld, 1 bottom-line judgment lowered to low.'));
  assert.equal(result.run.conductor?.audited, 2);
}));

test('the audit lowers what lacks a detail, withholds a claim stated as fact, and is not trusted to withhold most of a report', () => {
  const entry = (confidence: 'low' | 'moderate' | 'high', extra: Record<string, unknown> = {}) => ({ support: 'reporting', sourceUrls: ['https://a.example.org/x'], confidence, rationale: 'r', ...extra });
  const result = { bottomLine: [entry('high', { judgment: 'j' })], actors: [entry('high', { name: 'A' }), entry('high', { name: 'B' })], narratives: [entry('moderate', { title: 'N' })], channels: { reception: [], control: [], outlets: [], measures: [] } };
  const section = (label: string) => ({ label, get: () => undefined, set: () => undefined, text: () => '' });
  const verdict = (target: Record<string, unknown>, label: string, status: string, assertsPremise = false) => ({ item: { ref: 'A', section: section(label), entry: target, text: '', ids: ['S1'] }, status, note: '', assertsPremise }) as unknown as AuditOutcome['verdicts'][number];
  const applied = applyAudit(result as never, { verdicts: [verdict(result.actors[0], 'Actors', 'partly'), verdict(result.narratives[0], 'Narratives', 'supported', true)], audited: 2, ms: 1 });
  assert.equal(result.actors[0].confidence, 'moderate'); assert.equal(applied.lowered, 1);
  assert.deepEqual(result.narratives, [], 'an entry stating the claim under examination as fact is withheld'); assert.equal(applied.premiseWithheld, 1);
  assert.equal(auditNotice(applied), 'The Mission Conductor audited 2 entries against the sources they cite: 1 withheld for stating the claim as fact, 1 lowered to moderate.');
  // When most entries come back unsupported, they are kept at moderate rather than withheld; contradicted ones still go.
  const many = Array.from({ length: 6 }, (_, index) => entry('high', { name: `E${index}` }));
  const whole = { actors: many, channels: { reception: [], control: [], outlets: [], measures: [] } };
  const guarded = applyAudit(whole as never, { verdicts: many.map((item, index) => verdict(item, 'Actors', index === 0 ? 'contradicted' : index < 5 ? 'unsupported' : 'supported')), audited: 6, ms: 1 });
  assert.equal(guarded.guarded, true); assert.equal(guarded.withheld, 1); assert.equal(whole.actors.length, 5); assert(whole.actors.slice(0, 4).every(item => item.confidence === 'moderate'));
  assert.match(auditNotice(guarded), /Most came back failing, so unsupported entries were kept at moderate confidence rather than withheld/);
  // A brief report is guarded too: one judgment and four entries, four unsupported, keeps them at moderate.
  const four = Array.from({ length: 4 }, (_, index) => entry('high', { name: `F${index}` }));
  const brief = { bottomLine: [entry('high', { judgment: 'j', basis: 'met' })], actors: four, channels: { reception: [], control: [], outlets: [], measures: [] } };
  const small = applyAudit(brief as never, { verdicts: [verdict(brief.bottomLine[0], 'Bottom line', 'supported'), ...four.map(item => verdict(item, 'Actors', 'unsupported'))], audited: 5, ms: 1 });
  assert.equal(AUDIT_GUARD_MIN, 3); assert.equal(small.guarded, true); assert.equal(brief.actors.length, 4); assert(brief.actors.every(item => item.confidence === 'moderate'));
});

test('the audit never empties the bottom line, counts claims stated as fact in its guard, and names where each kind was withheld', () => withAnalysisModel(async () => {
  type Item = Record<string, unknown> & { confidence: string; rationale?: unknown; basis?: unknown; judgment?: unknown };
  const entry = (confidence: 'low' | 'moderate' | 'high', extra: Record<string, unknown> = {}): Item => ({ support: 'reporting', sourceUrls: ['https://a.example.org/x'], confidence, rationale: 'r', ...extra });
  const channels = { reception: [], control: [], outlets: [], measures: [] };
  /** The audit as the run asks for it, answered as given, so the sections are the module's own. */
  const audit = async (result: Record<string, unknown>, audits: unknown[], premise: boolean) => {
    gateway(() => toolReply('record_audit', { audits }));
    return auditOutput({ result: result as never, model: MODEL, signal: new AbortController().signal, deadline: Date.now() + 600_000, now: Date.now, idsFor: urls => urls.map(() => 'S1'), describe: id => ({ id, fullText: 'text' }), premise: premise ? { status: 'refuted', statements: ['Ronald MacDonald is president.'] } : null });
  };
  // The only judgment states the claim as fact: given as the claim, at low, rather than leaving the bottom line empty.
  const only = { bottomLine: [entry('moderate', { judgment: 'Ronald MacDonald is president.', basis: 'met' })], channels };
  const kept = applyAudit(only as never, await audit(only, [{ entry: 'A1', status: 'supported', note: '', assertsPremise: true }], true));
  assert.equal(only.bottomLine.length, 1); assert.equal(only.bottomLine[0].confidence, 'low'); assert.equal(kept.premiseJudgmentsKept, 1);
  assert.equal(only.bottomLine[0].judgment, 'Refuted claim: Ronald MacDonald is president.', 'never as fact: the judgment is given as the claim');
  assert.match(String(only.bottomLine[0].rationale), /Lowered to low: it stated the claim under examination as fact, so it is given here as the claim\.$/);
  assert.equal(only.bottomLine[0].basis, 'claim', 'a judgment given as the claim no longer says it rests on sources read in full');
  assert.match(auditNotice(kept), /1 bottom-line judgment that stated the claim as fact given as the claim, at low confidence, so the bottom line is not empty/);
  // With another judgment standing, the one stating the claim as fact is withheld; withheld sections are named by kind.
  const two = { bottomLine: [entry('moderate', { judgment: 'MacDonald is president.' }), entry('moderate', { judgment: 'Jane Example is president.' })], narratives: [entry('moderate', { title: 'N', sponsor: 's', claim: 'c' })], actors: [entry('high', { name: 'A', type: 't', role: 'r' })], channels };
  const applied = applyAudit(two as never, await audit(two, [{ entry: 'A1', status: 'supported', assertsPremise: true }, { entry: 'A2', status: 'supported' }, { entry: 'A3', status: 'supported', assertsPremise: true }, { entry: 'A4', status: 'contradicted' }], true));
  assert.deepEqual(two.bottomLine.map(item => item.judgment), ['Jane Example is president.']);
  assert.deepEqual([applied.premiseWithheldIn, applied.withheldIn], [['Bottom line', 'Narratives'], ['Actors']], 'stating the claim and lacking support are told apart');
  assert.equal(applied.guarded, true, 'three of four failing, two of them for stating the claim: a majority');
  // A judgment the audit lowers no longer says it rests on sources read in full.
  const lowered = { bottomLine: [entry('high', { judgment: 'j', basis: 'met' })], channels };
  applyAudit(lowered as never, await audit(lowered, [{ entry: 'A1', status: 'unsupported' }], false));
  assert.deepEqual([lowered.bottomLine[0].confidence, lowered.bottomLine[0].basis], ['low', 'audited']);
  // Without a claim under examination, a flag for stating it counts for nothing.
  const plain = { bottomLine: [entry('moderate', { judgment: 'j' })], channels };
  assert.equal(applyAudit(plain as never, await audit(plain, [{ entry: 'A1', status: 'supported', assertsPremise: true }], false)).premiseWithheld, 0); assert.equal(plain.bottomLine[0].confidence, 'moderate');
  // A garbled reply is trimmed, not refused: references with words around them, an unknown status, a long note, too many audits.
  const loose = { bottomLine: [entry('high', { judgment: 'j' })], actors: [entry('high', { name: 'A', type: 't', role: 'r' })], channels };
  const outcome = await audit(loose, [{ entry: 'A1 (Bottom line)', status: 'Supported', note: 'x'.repeat(3000) }, { entry: 'a 2', status: 'maybe', note: '' }, ...Array.from({ length: 90 }, (_, index) => ({ entry: `A${index + 3}`, status: 'supported', note: '' }))], false);
  assert.equal(outcome.note, undefined, 'the reply is used'); assert.deepEqual(outcome.verdicts.map(verdict => verdict.status), ['supported', 'partly'], 'an unknown status lowers at most');
}));

/* ---------- Entity Search: the status check ---------- */

const esInput = (overrides: Partial<EntitySearchRequest> & Record<string, unknown> = {}) => entitySearchRequestSchema.parse({ entityType: 'person', subject: 'Jane Example', subjectStatus: 'public-figure', purpose: 'Assess her decision-making ahead of a negotiation.', decisionType: 'engagement', recipient: 'analyst', depth: 'brief', relationships: { mode: 'discover', names: [] }, sources: { mode: 'open', include: [], exclude: [] }, facets: ['decision-profile', 'influence', 'sphere'], ...overrides });
function esRun(role: 'none' | 'article' | 'post', layers: Record<string, unknown>[]) {
  gateway((tool, content) => {
    if (tool === 'record_premises') return toolReply(tool, { premises: [] });
    if (tool === 'record_audit') return toolReply(tool, { audits: [] });
    assert.equal(tool, 'record_entity_analysis');
    layers.push(content.layers as Record<string, unknown>);
    const ids = (content.sources as { id: string; title: string }[]);
    const article = ids.find(source => source.title === 'Profile of Jane Example')!.id, post = ids.find(source => source.title === 'Post about Jane')!.id;
    return toolReply(tool, {
      title: 'Jane Example', bottomLine: [{ judgment: 'Jane Example leads the ministry.', confidence: 'low', rationale: 'One profile.', support: 'reporting', sourceIds: [article] }], soWhat: 's',
      resolution: { canonicalName: 'Jane Example', summary: 'A public official.', aliases: [], disambiguation: 'The minister.', confidence: 'high', support: 'reporting', sourceIds: [article], ...(role === 'none' ? {} : { publicRole: { role: 'Minister of Examples since 2022', sourceIds: [role === 'article' ? article : post] } }) },
      decisionProfile: [{ pattern: 'Consults widely before deciding.', researchBasis: 'Her record.', confidence: 'low', support: 'reporting', sourceIds: [article] }],
      influence: [{ channel: 'Party newspaper', susceptibility: 'Attends to it.', confidence: 'low', support: 'reporting', sourceIds: [article] }],
      network: [{ name: 'Deputy minister', role: 'Deputy', tie: 'Professional', confidence: 'low', support: 'reporting', sourceIds: [article] }],
      gaps: [], limitations: [],
    });
  });
  const collect = async () => ({ sources: [
    { url: 'https://news.example.org/profile', title: 'Profile of Jane Example', publisher: 'News Example', publishedAt: new Date(Date.now() - 3600_000).toISOString(), conduit: 'browser-collector' as const, provider: 'notte' },
    { url: 'https://x.com/someone/status/2', title: 'Post about Jane', publisher: 'someone', publishedAt: null, conduit: 'signal-monitor' as const, provider: 'socialcrawl' },
  ], calls: [], notes: [], conduits: ['browser-collector' as const, 'signal-monitor' as const] });
  return {
    readFrameworks: async () => ({ status: 'unavailable' as const, notice: 'n', references: [], notices: ['n'] }),
    prepareAgent: async (request: EntitySearchRequest) => ({ scope: entityScope(request), generator: 'axiom-forge' as const, model: 'credit', system: 's', doctrine: 'd', spec: 'p', notice: '', generatedAt: new Date().toISOString() }),
    collect, collectIndex: async () => ({ sources: [], coverage: { editions: ['US:en'], failedEditions: [], unsupportedLanguages: [] } }), read: readable, search: searchWeb([]), issue: fakeIssue,
  };
}

test('Entity Search: a subject declared public with no public role on the record gets the private-individual rules, and the report says why', () => withAnalysisModel(async () => {
  const layers: Record<string, unknown>[] = [];
  const none = await analyzeEntitySearch(esInput(), esRun('none', layers) as never);
  assert.deepEqual([none.decisionProfile, none.influence, none.network], [[], [], []], 'the deep layers are withheld');
  assert.match(none.posture.statusCheck ?? '', /^The intake describes the subject as a public figure, but the sources show no public role for them, so the deep layers follow the private-individual rules/);
  assert.equal(none.posture.eligibility.decision, false);
  assert(none.limitations.includes(none.posture.statusCheck!), 'the report says why');
  assert(String(issued[issued.length - 1].document).includes('the sources show no public role for them'));
  assert(none.notices?.includes(none.posture.statusCheck!));
  assert.equal(layers[0].decision, true, 'the first round is written to the status the intake declared');
  // A role on a source that is not a social post keeps the deep layers; a role seen only in a post does not.
  const role = await analyzeEntitySearch(esInput(), esRun('article', []) as never);
  assert.equal(role.posture.statusCheck, undefined); assert.equal(role.decisionProfile.length, 1); assert.equal(role.resolution.publicRole?.role, 'Minister of Examples since 2022');
  const posted = await analyzeEntitySearch(esInput(), esRun('post', []) as never);
  assert.match(posted.posture.statusCheck ?? '', /only social posts show a public role for them, and a social post does not establish one/); assert.deepEqual(posted.decisionProfile, []);
  // A private individual and an organization are untouched by the check.
  const company = await analyzeEntitySearch(esInput({ entityType: 'organization', subject: 'Acme Corporation', subjectStatus: undefined }), esRun('none', []) as never);
  assert.equal(company.posture.statusCheck, undefined);
}));

test('Entity Search: the entity confirmed at intake is enriched once at the start of execution as labelled context the investigator verifies, and nothing changes without one', () => withAnalysisModel(async () => {
  // Owner approval, 2026-10-16 (the encoded Contextual Intelligence Layer carve-out).
  const enriched: unknown[] = [], contents: Record<string, unknown>[] = [];
  const options = esRun('none', []);
  const inner = globalThis.fetch;
  globalThis.fetch = async (input, init) => { if (String(input).endsWith('/v1/messages')) { const body = JSON.parse(String(init?.body)); if (body.tool_choice?.name === 'record_entity_analysis') contents.push(JSON.parse(body.messages[0].content)); } return inner(input, init); };
  const enrich = async (resolved: unknown) => {
    enriched.push(resolved);
    return { applicable: true, attempted: true, kind: 'company' as const, label: 'Acme Corporation', record: { name: 'Acme Corporation', domain: 'acme.example', industry: 'Logistics' }, sourceLinks: ['https://acme.example'], coveredMediums: ['people-business-base (LeadOcean)'], notice: 'LeadOcean enriched Acme Corporation at the start of execution (billed, after you committed). This is unverified base context.' };
  };
  const resolvedEntity = { kind: 'company' as const, label: 'Acme Corporation', reference: { domain: 'acme.example' } };
  const progress: string[] = [];
  const result = await analyzeEntitySearch(esInput({ entityType: 'organization', subject: 'Acme Corporation', subjectStatus: undefined, resolvedEntity }), { ...options, enrich, emit: event => { if (event.type === 'progress' && event.stage === 'resolve') progress.push(event.message); } } as never);
  assert.deepEqual(enriched, [resolvedEntity], 'enriched exactly once, from the confirmed reference');
  assert(progress.some(message => /Enriching the confirmed subject \(Acme Corporation\)/.test(message)) && progress.some(message => /enriched Acme Corporation; the investigator verifies it through 1 source link/.test(message)), progress.join(' | '));
  assert(contents.length >= 1);
  for (const content of contents) {
    assert.match(String(content.systemBase), /SYSTEM-PROVIDED BASE[\s\S]*unverified base context[\s\S]*Verify through: https:\/\/acme\.example[\s\S]*do not re-collect\): people-business-base/);
    assert.match(String(content.systemBaseRule), /never cite it as reporting/);
    // The reference link never reaches the intake the investigator reads; every link in an intake becomes words.
    assert.equal(JSON.stringify(content.request).includes('acme.example'), false);
    assert.equal((content.request as { resolvedEntity?: unknown }).resolvedEntity, undefined);
  }
  assert(result.limitations.some(item => item === "The subject's people/business base record was provided to the investigator as unverified context, not as a source; verify it through: https://acme.example."), result.limitations.join(' | '));
  assert(result.notices?.some(item => /^LeadOcean enriched Acme Corporation at the start of execution \(billed, after you committed\)/.test(item)));
  // Without a confirmed entity the step is a no-op: no call reaches the base, and the investigator's content has no base block.
  enriched.length = 0; contents.length = 0;
  const plain = await analyzeEntitySearch(esInput({ entityType: 'organization', subject: 'Acme Corporation', subjectStatus: undefined }), { ...options, enrich: async (resolved: unknown) => { enriched.push(resolved); return { applicable: false, attempted: false, sourceLinks: [], coveredMediums: [], notice: 'No entity was confirmed at intake.' }; } } as never);
  assert.deepEqual(enriched, [undefined]);
  assert(contents.length >= 1 && contents.every(content => !('systemBase' in content)));
  assert(!plain.limitations.some(item => /people\/business base record/.test(item)) && !plain.notices?.some(item => /No entity was confirmed/.test(item)));
}));

test('Entity Search: a claim analysis is unconfirmed at best, and its header carries the framing', () => withAnalysisModel(async () => {
  const options = esRun('article', []) as unknown as Record<string, unknown>;
  // The check corroborates the premise this time; the analyst chose to run it as a claim all the same.
  const reply = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/v1/messages')) {
      const body = JSON.parse(String(init?.body)) as Body, content = JSON.parse(body.messages[0].content) as Record<string, unknown>;
      if (body.tool_choice.name === 'record_premises') return toolReply('record_premises', { premises: [{ statement: 'Jane Example is the Minister of Examples.', kind: 'role', query: 'Minister of Examples' }] });
      if (body.tool_choice.name === 'record_premise_checks') { const article = (content.sources as { id: string; fullText?: string }[]).find(source => source.fullText)!; return toolReply('record_premise_checks', { checks: [{ premise: 'P1', status: 'corroborated', sourceIds: [article.id], note: 'The article says so.' }] }); }
    }
    return reply(input, init);
  }) as typeof globalThis.fetch;
  const claim = await analyzeEntitySearch(esInput({ premise: 'claim' }), options as never);
  assert.match(claim.title, /^Unconfirmed claim: /);
  assert(claim.limitations.some(item => /Some public sources state it, but it is analyzed as an unconfirmed claim and never treated as fact\.$/.test(item)));
  const issuedClaim = issued[issued.length - 1];
  assert.equal(issuedClaim.subject, DELIVERABLE_NAMES.person, 'the deliverable name falls back to the default');
  assert(String(issuedClaim.document).includes('examined as an unconfirmed claim and is never treated as fact'));
}));

/* ---------- the routes and the page ---------- */

test('the routes stop an emailed run on its intake before it is queued, and stream the stop with what did not hold up', () => {
  for (const [path, review, settle] of [['app/api/analyst/information-domain/route.ts', 'reviewInformationDomainIntake', 'settleInformationDomainRun'], ['app/api/analyst/entity-search/route.ts', 'reviewEntitySearchIntake', 'settleEntitySearchRun']] as const) {
    const route = readFileSync(path, 'utf8');
    assert.match(route, /if \(error instanceof IntakeStopped\) return \{ code: 'intake_stopped', message: error\.message, review: error\.review \};/, path);
    const queued = route.indexOf('queueEmailedAnalysis(input, emailed, actor, reservation)'), reviewed = route.indexOf(`await ${review}(input, request.signal)`);
    assert(reviewed > 0 && reviewed < queued, `${path}: the intake is reviewed before the run is queued`);
    assert.match(route, new RegExp(`if \\(review\\?\\.verdict === 'contradicted'\\) \\{\\n\\s+await durableStore\\.${settle}\\(reservation, 'failed'\\)`), `${path}: a stopped run gives its daily slot back`);
    assert.match(route, /status: 409/);
  }
});

test('the page shows the stop and offers to edit the intake or run the same request as an analysis of the claim, in the page or by email', async () => {
  const original = globalThis.fetch, posted: Record<string, unknown>[] = [];
  const review = { verdict: 'contradicted', findings: [{ statement: 'Ronald MacDonald is the president of the United States.', status: 'contradicted', note: 'The source names Jane Example as president.', sources: [{ title: 'President meets governors', publisher: 'News Example', url: ARTICLE_URL }] }] };
  const result = { report: { base64: 'JVBERi0=', filename: 'claim.pdf', documentId: 'TG-CLAI-MCLA-IMCL', title: 'Refuted claim: Ronald MacDonald', signed: false }, run: { rounds: [], stop: null, verification: { enabled: true, entries: 0, corroborated: 0, contradicted: 0, unverified: 0, notChecked: 0 }, readInFull: 0, durationMs: 1000, ceilingMs: 900_000 }, sources: 3, readInFull: 1, collectedAt: '2026-10-15T13:42:00.000Z', notices: ['Run as an analysis of the claim: the report treats it as refuted, never as fact.'] };
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (!String(url).includes('/api/analyst/information-domain')) return Response.json({ account: { session: 'session-mc' } });
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    posted.push(body);
    if (body.delivery) return body.premise === 'claim'
      ? Response.json({ delivery: { id: 'delivery-1', kind: 'information-domain', title: 'Claim analysis: x', recipients: ['b@example.org'], status: 'queued', createdAt: new Date().toISOString(), attempts: 0 }, notices: [] }, { status: 202 })
      : Response.json({ error: { code: 'intake_stopped', message: 'stopped', review } }, { status: 409 });
    const line = body.premise === 'claim' ? { type: 'result', result } : { type: 'error', error: { code: 'intake_stopped', message: 'stopped', review } };
    return new Response(`${JSON.stringify({ type: 'progress', stage: 'review', message: 'The Mission Conductor is reviewing the intake', elapsedMs: 5 })}\n${JSON.stringify(line)}\n`, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8' } });
  }) as typeof globalThis.fetch;
  const warned: string[] = [], warning = toast.warning;
  toast.warning = ((message: string) => { warned.push(message); return 0; }) as typeof toast.warning;
  try {
    claimSession('session-mc', 'a@example.org');
    await startRun({ subject: 'x', country: 'United States' }, 'x');
    assert.equal(runSnapshot().stopped?.review.verdict, 'contradicted'); assert.equal(runSnapshot().busy, false); assert.equal(runSnapshot().notice, '', 'a stop is not an error');
    assert.deepEqual(warned, ['Your Information Domain Analysis needs your decision.'], 'a stop while the analyst is elsewhere is announced');
    await runAsClaim();
    assert.deepEqual(posted[1], { subject: 'x', country: 'United States', premise: 'claim' }, 'the same request, as an analysis of the claim');
    assert.equal(runSnapshot().stopped, null); assert.equal(runSnapshot().result?.report.documentId, 'TG-CLAI-MCLA-IMCL'); assert.deepEqual(runSnapshot().result?.notices, result.notices);
    // An emailed run is reviewed before it is queued, and the stop offers the same two ways on.
    await queueEmailedRun({ subject: 'x', country: 'United States' }, ['b@example.org']);
    assert.deepEqual(runSnapshot().stopped?.recipients, ['b@example.org']); assert.equal(runSnapshot().deliveries.length, 0);
    await runAsClaim();
    assert.equal(posted[3].premise, 'claim'); assert.deepEqual(posted[3].delivery, { email: ['b@example.org'] }); assert.equal(runSnapshot().deliveries[0].id, 'delivery-1');
    await queueEmailedRun({ subject: 'x', country: 'United States' }, ['b@example.org']);
    editIntake(); assert.equal(runSnapshot().stopped, null, 'editing the intake clears the stop and keeps the form');
  } finally { globalThis.fetch = original; toast.warning = warning; }
  // The stop is announced to assistive technology and takes focus; a corrected field says so and names its correction.
  for (const page of ['app/(analyst)/analyst/information-domain/InformationDomain.tsx', 'app/(analyst)/analyst/entity-search/EntitySearch.tsx']) {
    const source = readFileSync(page, 'utf8');
    assert.match(source, /<section ref=\{panel\} tabIndex=\{-1\} role="alert" aria-label="Intake review"/, page);
    assert.match(source, /useEffect\(\(\) => \{ panel\.current\?\.focus\(\); \}, \[stopped\]\);/, page);
    assert.match(source, /'aria-invalid': true as const, 'aria-describedby'/, page);
    assert.match(source, /\[\.\.\.new Set\(\[\.\.\.notes, \.\.\.\(delivery\.notices \?\? \[\]\)\]\)\]/, `${page}: an emailed run's own notices are shown with it`);
  }
});
