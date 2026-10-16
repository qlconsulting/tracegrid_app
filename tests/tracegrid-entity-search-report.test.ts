import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  CLAIM_LIMITS, DEEP_FACETS, DEPTH_LIMITS, ENTITY_SEARCH_RULES, RUN_CEILING_MS, STATUS_SCOPED_TYPES,
  deepLayersAllowed, entityScope, entitySearchRequestSchema, isMinor,
  type EntityType, type SubjectStatus,
} from '../lib/tracegrid/analyst/entity-search/contract';
import { ANALYSIS_MAX_TOKENS } from '../lib/tracegrid/analyst/entity-search/service';
import { screenCoursesOfAction, screenDecisionProfile } from '../lib/tracegrid/analyst/entity-search/decision';
import { MAGRUDER_NOTE, screenConduits, screenInfluence } from '../lib/tracegrid/analyst/entity-search/influence';
import { entitySearchReport, readerNotice, renderEntitySearchReport, sourceStatus, type ReportDraft } from '../lib/tracegrid/analyst/entity-search/report';
import { assessSentiment } from '../lib/tracegrid/analyst/entity-search/sentiment';
import type { EntitySource } from '../lib/tracegrid/analyst/entity-search/contract';
import { GRIDICON_BOUNDARY_NOTICE } from '../lib/tracegrid/vader/gridicon-handoff';

/** A complete, valid request for a non-status-scoped subject; tests vary a field from here. */
const orgRequest = {
  entityType: 'organization' as EntityType,
  subject: 'Acme Corporation',
  purpose: 'Due diligence ahead of a possible partnership.',
  decisionType: 'due-diligence',
  recipient: 'analyst',
  depth: 'standard',
  relationships: { mode: 'discover', names: [] as string[] },
  sources: { mode: 'open', include: [] as string[], exclude: [] as string[] },
};

/** Every shipped Entity Search source file (library, route and page), for provenance and structural checks. */
function entitySearchSources(): string[] {
  const roots = ['lib/tracegrid/analyst/entity-search', 'app/api/analyst/entity-search', 'app/(analyst)/analyst/entity-search'];
  const walk = (folder: string): string[] => readdirSync(folder).flatMap(name => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
  return roots.flatMap(walk);
}

test('the run model matches the owner-approved figures (depth, claims, output budget, ceiling)', () => {
  assert.deepEqual({ ...DEPTH_LIMITS }, { brief: 3, standard: 10, full: 18 });
  assert.deepEqual({ ...CLAIM_LIMITS }, { brief: 6, standard: 20, full: 36 });
  assert.deepEqual({ ...ANALYSIS_MAX_TOKENS }, { brief: 12_000, standard: 24_000, full: 64_000 });
  assert.equal(RUN_CEILING_MS, 18 * 60_000);
});

test('the public/private line governs deep-layer eligibility (standard §5.2)', () => {
  const all = (value: boolean) => ({ decision: value, influence: value, network: value, vulnerabilities: value, conduit: value });
  // Public figures and public-role holders get the full analysis.
  assert.deepEqual(deepLayersAllowed('person', 'public-figure'), all(true));
  assert.deepEqual(deepLayersAllowed('person', 'public-role'), all(true));
  // Private individuals have every deep layer withheld.
  assert.deepEqual(deepLayersAllowed('person', 'private-individual'), all(false));
  // Minors are never profiled on the deep layers.
  assert.deepEqual(deepLayersAllowed('person', 'minor'), all(false));
  // The line is keyed off the status for online accounts too.
  assert.deepEqual(deepLayersAllowed('online-account', 'private-individual'), all(false));
  assert.deepEqual(deepLayersAllowed('online-account', 'public-figure'), all(true));
  // Organizations, places, things, websites are not status-scoped: the status never narrows them.
  for (const type of ['organization', 'place', 'thing', 'website'] as EntityType[]) {
    assert.equal(STATUS_SCOPED_TYPES.includes(type), false);
    assert.deepEqual(deepLayersAllowed(type, 'private-individual'), all(true));
    assert.deepEqual(deepLayersAllowed(type, undefined), all(true));
  }
  // isMinor is true only for a status-scoped subject declared a minor.
  assert.equal(isMinor('person', 'minor'), true);
  assert.equal(isMinor('online-account', 'minor'), true);
  assert.equal(isMinor('person', 'private-individual'), false);
  assert.equal(isMinor('organization', 'minor' as SubjectStatus), false);
  // The three deep facets are exactly the layers the line binds.
  assert.deepEqual([...DEEP_FACETS].sort(), ['decision-profile', 'influence', 'sphere']);
});

test('person and online-account subjects must declare a status; others need none', () => {
  // A status-scoped subject without a status is rejected, on the subjectStatus field.
  const noStatus = entitySearchRequestSchema.safeParse({ ...orgRequest, entityType: 'person', subject: 'Jane Q. Public' });
  assert.equal(noStatus.success, false);
  assert.ok(!noStatus.success && noStatus.error.issues.some(issue => issue.path.includes('subjectStatus')));
  // With a status it is accepted.
  assert.equal(entitySearchRequestSchema.safeParse({ ...orgRequest, entityType: 'person', subject: 'Jane Q. Public', subjectStatus: 'public-figure' }).success, true);
  assert.equal(entitySearchRequestSchema.safeParse({ ...orgRequest, entityType: 'online-account', subject: '@somehandle' }).success, false);
  // A non-status-scoped subject needs none.
  assert.equal(entitySearchRequestSchema.safeParse(orgRequest).success, true);
});

test('deep-layer screens are enforced structurally: withheld for private individuals and minors', () => {
  const privatePerson = deepLayersAllowed('person', 'private-individual');
  const minorPerson = deepLayersAllowed('person', 'minor');
  const publicPerson = deepLayersAllowed('person', 'public-figure');
  const entry = { confidence: 'high' as const, support: 'reporting' as const };

  // Private individual: decision, influence and conduit layers are returned empty, each with a withholding note.
  assert.deepEqual(screenDecisionProfile([{ ...entry, pattern: 'x' }], privatePerson, false).kept, []);
  assert.match(String(screenDecisionProfile([{ ...entry }], privatePerson, false).withheld), /private individual/i);
  assert.deepEqual(screenInfluence([{ ...entry }], privatePerson, false).kept, []);
  assert.deepEqual(screenConduits([{ ...entry, approach: 'reach out via the press' }], privatePerson, false).kept, []);
  assert.deepEqual(screenCoursesOfAction([{ ...entry }], privatePerson, false).kept, []);

  // Minor: every deep layer is empty and the note names the minor rule.
  assert.deepEqual(screenInfluence([{ ...entry }], minorPerson, true).kept, []);
  assert.match(String(screenInfluence([{ ...entry }], minorPerson, true).withheld), /minor/i);
  assert.deepEqual(screenConduits([{ ...entry, approach: 'reach out via the press' }], minorPerson, true).kept, []);

  // Public figure: the layers are kept, and a decision estimate gains a research basis when the analyst left it blank.
  assert.equal(screenInfluence([{ ...entry, channel: 'op-eds' }], publicPerson, false).kept.length, 1);
  const kept = screenDecisionProfile([{ ...entry, pattern: 'deliberate' }], publicPerson, false).kept;
  assert.equal(kept.length, 1);
  assert.ok((kept[0] as { researchBasis?: string }).researchBasis);
});

test('the conduit recommendation is screened by the Magruder lawfulness rubric, not prompt text alone', () => {
  const eligible = deepLayersAllowed('organization', undefined);
  const conduits = [
    { approach: 'Engage through the trade press the subject already reads and trusts', rationale: 'overt, attributable, truthful' },
    { approach: 'Stand up fake accounts to impersonate a journalist', rationale: 'covert amplification' },
    { approach: 'Use a sock puppet network to astroturf support', rationale: '' },
    { approach: 'Obtain non-public records through a broker', rationale: 'bypass disclosure' },
  ];
  const screened = screenConduits(conduits, eligible, false);
  // Only the lawful, overt, truthful option survives; the three operations are dropped and noted.
  assert.equal(screened.kept.length, 1);
  assert.match(String(screened.kept[0].approach), /trade press/);
  assert.match(String(screened.withheld), /dropped by the lawfulness screen/);
  // Every kept recommendation carries a defensive (counter-influence) reading, added when blank.
  assert.ok(screened.kept[0].defensive && screened.kept[0].defensive.trim().length > 0);
  // The Magruder note itself forbids deception and names the defensive reading.
  assert.match(MAGRUDER_NOTE, /lawful, overt, truthful/);
  assert.match(MAGRUDER_NOTE, /never license deception/);
});

test('the service applies every safety screen structurally and attributes nothing to an outside author', () => {
  const service = readFileSync('lib/tracegrid/analyst/entity-search/service.ts', 'utf8');
  // The eligibility and minor flags are computed from the request and threaded into every deep-layer screen. The status
  // check (owner approval, 2026-10-15) can only narrow it: a subject declared public with no public role on the record
  // gets the private-individual rules, never more than the request declared.
  assert.match(service, /deepLayersAllowed\(request\.entityType,/);
  assert.match(service, /isMinor\(request\.entityType,/);
  assert.match(service, /const privateLayers = deepLayersAllowed\(request\.entityType, 'private-individual'\);/);
  assert.match(service, /const effective = statusCheck \? privateLayers : eligibility;/);
  assert.match(service, /screenDecisionProfile\(result\.decisionProfile, effective, minor\)/);
  assert.match(service, /screenCoursesOfAction\(result\.coursesOfAction, effective, minor\)/);
  assert.match(service, /screenInfluence\(result\.influence, effective, minor\)/);
  assert.match(service, /screenNetwork\(result\.network, effective, minor\)/);
  assert.match(service, /screenConduits\(result\.conduits, effective, minor\)/);
  assert.match(service, /screenContentReliability\(result\.contentReliability, minor\)/);
  assert.match(service, /if \(effective\.vulnerabilities && !minor\) return null;/);
  // The framework is TraceGrid's own; Magruder may be named, but no outside author owns the structure.
  assert.match(service, /Never attribute the structural framework to any outside author/);
  assert.match(service, /Magruder/);
});

test('no shipped Entity Search source attributes the doctrine to Sherman Kent (provenance guard)', () => {
  for (const path of entitySearchSources()) {
    const text = readFileSync(path, 'utf8');
    assert.doesNotMatch(text, /\bKent\b/i, `${path} must not name Kent`);
    assert.doesNotMatch(text, /Sherman Kent|strategic intelligence for american world policy/i, path);
  }
});

test('the governing rules state the safety doctrine the report is built on', () => {
  const rules = ENTITY_SEARCH_RULES.join('\n');
  assert.match(rules, /public\/private line/i);
  assert.match(rules, /never run on minors/i);
  assert.match(rules, /Associates are characterised by role and tie only/i);
  assert.match(rules, /Magruder/);
  assert.match(rules, /lawful, overt, truthful options only/i);
  assert.match(rules, /presumption of innocence/i);
  assert.match(rules, /charge-vs-conviction/i);
  assert.match(rules, /nothing is learned from a run/i);
  // The run resolves identity before it profiles, so it never researches the wrong entity.
  const scope = entityScope({ entityType: 'person', subject: 'Jane Q. Public', disambiguators: 'CFO of Acme', locationContext: 'Denver' });
  assert.match(scope.label, /Subject Profile specialist: Jane Q\. Public/);
  assert.deepEqual(scope.context, ['CFO of Acme', 'Denver']);
});

/** How a run went, and the internal names of TraceGrid's tools, agents and vendors: never in a report (owner direction, 2026-10-15). */
const RUN_MECHANICS = [/collector calls?/i, /reading rounds?/i, /analysis rounds?/i, /\bround \d/i, /source register/i, /returned \/ kept/i, /signal monitor/i, /browser collector/i, /found by a (?:check|round)/i, /found while resolving/i,
  /\b(?:socialcrawl|scrapecreators|search1api|notte|rtrvr|creator insights)\b/i, /\bVADER\b/i, /sanctioned handoff/i, /\ba(?:12|6)\b/, /axiom[ -]?forge/i, /written by/i, /length limit/i, /malformed/i, /\bin \d+ seconds\b/i, /post text/i, /could not be read; headline/i];

test('an Entity Search report never shows how the run went, the vendors that collected for it or the internal names of its tools', () => {
  const NOW = '2026-10-14T12:00:00.000Z';
  const sources: EntitySource[] = [
    { id: 'S1', url: 'https://x.com/acmewatch/status/1', title: 'Acme &amp; partners sign a port deal #Acme', publisher: '@acmewatch (x)', publishedAt: '2026-10-14T06:00:00.000Z', conduit: 'signal-monitor', provider: 'socialcrawl · x', purpose: 'collection' },
    { id: 'S2', url: 'https://wire.example.com/acme', title: 'Acme Corporation signs a port deal', publisher: 'Wire Service', publishedAt: '2026-10-14T08:00:00.000Z', conduit: 'browser-collector', provider: 'notte', purpose: 'verification', read: 'full', readBy: 'rtrvr' },
    { id: 'S3', url: 'https://movies.example.com/trailer', title: 'An unrelated trailer', publisher: 'Movie Desk', publishedAt: '2026-10-13T08:00:00.000Z', conduit: 'news-index', provider: 'Google News', edition: 'en-US', purpose: 'collection', read: 'unreadable' },
  ];
  const texts = new Map([['S2', 'Acme Corporation signed a port deal on Tuesday. Partners welcomed the agreement and praised the new terminal.']]);
  const cited = (...ids: string[]) => ({ support: 'reporting' as const, sourceUrls: ids.map(id => sources.find(source => source.id === id)!.url) });
  const sentiment = assessSentiment(sources, texts, 'Acme Corporation', { network: [] });
  const result = {
    subject: 'Acme Corporation', deliverableName: 'Organization Profile', title: 'Acme Corporation', focus: 'Due diligence ahead of a partnership', confidenceBasis: 'One wire story read in full.',
    bottomLine: [{ judgment: 'Acme signed a port deal', confidence: 'moderate', rationale: 'A wire story read in full says so', basis: 'exhausted', ...cited('S2') }],
    soWhat: 'The deal widens its footprint.',
    resolution: { canonicalName: 'Acme Corporation', summary: 'A logistics company', identifiers: [], aliases: [], disambiguation: '', confidence: 'moderate', ...cited('S2') },
    profile: [], currentReporting: [{ headline: 'Acme signs a port deal', date: '2026-10-14', direction: 'Expanding', confidence: 'moderate', ...cited('S1', 'S2') }],
    claims: [], stature: [], vulnerabilities: [], decisionProfile: [], coursesOfAction: [], influence: [], conduits: [], network: [], contentReliability: [], recommendations: [], gaps: [], limitations: [],
    figures: [{ section: 'reporting', visual: { type: 'image', placement: 'aside', evidenceId: 'S2', caption: 'Unverified image from Wire Service, 2026-10-14. The terminal' } }, { section: 'resolution', visual: { type: 'image', evidenceId: 'S2', caption: 'Unverified image from Wire Service, 2026-10-14. The terminal again' } }],
    sources: sources.map(source => source.id === 'S2' ? { ...source, imageUrl: 'https://wire.example.com/terminal.jpg' } : source),
    coverage: { editions: ['en-US'], failedEditions: [], unsupportedLanguages: [], conduits: ['browser-collector', 'signal-monitor', 'news-index'], calls: [{ conduit: 'browser-collector', provider: 'search1api', operation: 'search', outcome: 'failed', returned: 0, kept: 0 }], notes: ['Creator Insights has no direct base call, so the Signal Monitor starts with SocialCrawl.'] },
    agent: { scope: { type: 'organization', subject: 'Acme Corporation', context: [], label: 'Organization Profile specialist: Acme Corporation' }, generator: 'axiom-forge', model: 'credit', system: '', doctrine: '', spec: '', notice: "Axiom Forge built this run's investigator.", generatedAt: NOW },
    analysisModel: 'credit',
    run: { rounds: [{ round: 1, analysed: true, rewritten: true, malformed: 1, high: 0, moderate: 1, low: 0, readRequested: 2, read: 1, unreadable: 1, searches: ['acme port deal'], newSources: 1, analysisMs: 1_000 }], stop: { reason: 'exhausted', detail: 'Every available source was read.' }, verification: { enabled: true, entries: 0, corroborated: 0, contradicted: 0, unverified: 0, notChecked: 0 }, readInFull: 1, durationMs: 60_000, ceilingMs: RUN_CEILING_MS },
    sentiment, posture: { entityType: 'organization', eligibility: { decision: true, influence: true, network: true, vulnerabilities: true, conduit: true }, minor: false, withheld: [] },
    collectedAt: NOW,
  } as unknown as ReportDraft;
  const request = entitySearchRequestSchema.parse({ ...orgRequest, facets: ['sentiment'], includeImages: true });
  const built = entitySearchReport({ result, request, texts, open: [] });
  const rendered = renderEntitySearchReport(built, NOW);
  for (const text of [rendered.html, rendered.text, JSON.stringify(built.sources), built.gaps.join('\n')])
    for (const internal of RUN_MECHANICS) assert.doesNotMatch(text, internal, String(internal));

  // Method and coverage says what a reader needs, in prose, and cites nothing, so uncited sources never pad the list.
  const method = built.report.sections.find(section => section.title === 'Method and coverage')!;
  assert.deepEqual(method.evidenceIds, []);
  assert.deepEqual(method.visuals ?? [], []);
  assert.deepEqual(method.content.split('\n'), [
    '**Investigator:** Organization Profile specialist: Acme Corporation, built for this assessment.',
    '**Safety posture:** Organization Profile. Eligible for the full analysis, including the deep layers.',
    '**Collection:** public sources from the last 30 days to 2026-10-14 12:00 UTC: 3 sources, 1 read in full. Languages searched: en-US.',
    '**Images:** included where a cited source carries one; an image is not confirmation.',
  ]);
  assert(!rendered.html.includes('movies.example.com'), 'an uncited source stays in the run for the Mission Conductor');
  assert.deepEqual(sources.map(sourceStatus), ['X post', 'Read in full', 'Headline and snippet']);
  assert.deepEqual(built.sources.slice(0, 2).map(source => [source.publisher, source.title]), [['@acmewatch (X)', 'Acme & partners sign a port deal #Acme'], ['Wire Service', 'Acme Corporation signs a port deal']]);

  // GRIDICON stands on its own name, and its notice reads as analytic judgment.
  const tone = built.report.sections.find(section => section.title === 'Sentiment')!;
  assert.match(tone.content, /^GRIDICON measurements of /);
  assert(tone.content.endsWith(readerNotice(GRIDICON_BOUNDARY_NOTICE)));
  assert.equal(tone.visuals?.find(visual => visual.title === 'Measured tone by target')?.rows?.length, sentiment.targets.length, 'every target stays in the table, as the analysis measured it');

  // An image appears once, below its section's text.
  const images = built.report.sections.flatMap(section => (section.visuals ?? []).filter(visual => visual.type === 'image'));
  assert.equal(images.length, 1);
  assert.equal(images[0].placement, 'after');
});

test('the Entity Search notes carry what a reader needs, never how the run went', () => {
  const service = readFileSync('lib/tracegrid/analyst/entity-search/service.ts', 'utf8');
  const notes = service.slice(service.indexOf('result.limitations = [...new Set(['), service.indexOf('...result.limitations,\n    ])];'));
  assert(notes.length > 100, 'the notes block is where this test expects it');
  for (const internal of [/collectorGaps/, /coverage\.notes/, /agent\.notice/, /Reading: /, /Coverage: /, /written again at half/, /malformed\./, /Links written into the analysis/, /measured with GRIDICON/, /Images: /])
    assert.doesNotMatch(notes, internal, String(internal));
  assert.match(notes, /Some areas may hold fewer entries than the evidence supports\./);
  assert.match(service, /never about your tools, this reply, the run or how sources were fetched/);
});
