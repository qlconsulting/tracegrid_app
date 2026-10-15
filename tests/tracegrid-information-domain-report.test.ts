import assert from 'node:assert/strict';
import { test } from 'node:test';
import { delink, informationDomainRequestSchema, outcomeOf, type InformationDomainResult, type InformationSource } from '../lib/tracegrid/analyst/information-domain/contract';
import { imageLink, itemsFrom, leadImage, scrapeItem } from '../lib/tracegrid/analyst/information-domain/collectors';
import { DELIVERABLE_NAME, FIGURE_WITHHELD, HEADLINES_ONLY, SOCIAL_ONLY, WITHHELD_AMOUNT, breakable, checkStatedFigures, checkedFigures, informationDomainReport, isOfficial, line, renderInformationDomainReport, sourceStatus, type ReportDraft } from '../lib/tracegrid/analyst/information-domain/report';
import { citeClaims, settleConfidence, stripLinks } from '../lib/tracegrid/analyst/information-domain/service';
import { resultLine } from '../lib/tracegrid/analyst/information-domain/stream';
import { accountOf, hashtagsIn, isPost, mentionsIn, platformOf, sightingsOf, socialTallies } from '../lib/tracegrid/analyst/information-domain/social';

/*
 * Information Domain Analysis in the TraceGrid Report Standard (owner direction, 2026-10-14): every statement cited,
 * nothing cut for length, circulating claims presented as speculative until a source read in full outside social media
 * settles them, with their sightings; images only when the analyst turns them on.
 */

const NOW = '2026-10-14T12:00:00.000Z';
const hoursAgo = (hours: number) => new Date(Date.parse(NOW) - hours * 3_600_000).toISOString();
const SOURCES: InformationSource[] = [
  { id: 'S1', url: 'https://x.com/watcher1/status/1001', title: 'Reports of a drone strike near the port fuel depot #PortStrike @PortAuthority', publisher: '@watcher1 (x)', publishedAt: hoursAgo(6), conduit: 'signal-monitor', provider: 'socialcrawl · x', purpose: 'collection', imageUrl: 'https://pbs.twimg.com/media/strike1.jpg' },
  { id: 'S2', url: 'https://x.com/watcher2/status/1002', title: 'Drone strike at the port? Smoke over the depot #portstrike #Fuel', publisher: '@watcher2 (x)', publishedAt: hoursAgo(5), conduit: 'signal-monitor', provider: 'socialcrawl · x', purpose: 'collection' },
  { id: 'S3', url: 'https://t.me/channelx/123', title: 'Explosion heard at the port fuel depot', publisher: 'channelx (telegram)', publishedAt: hoursAgo(4), conduit: 'signal-monitor', provider: 'socialcrawl · telegram', purpose: 'collection' },
  { id: 'S4', url: 'https://portnews.example.com/terminal', title: 'Terminal reopens after crane repairs', publisher: 'Port News', publishedAt: hoursAgo(20), conduit: 'browser-collector', provider: 'notte', purpose: 'collection', read: 'full', readBy: 'rtrvr', imageUrl: 'https://portnews.example.com/images/terminal.jpg' },
  { id: 'S5', url: 'https://wire.example.com/denial', title: 'Port officials deny missile strike', publisher: 'Wire Service', publishedAt: hoursAgo(3), conduit: 'news-index', provider: 'Google News', edition: 'en-US', purpose: 'verification', read: 'full', readBy: 'rtrvr' },
];
const [S1, S2, S3, S4, S5] = SOURCES;
const TEXTS = new Map([['S4', 'The terminal reopened on Monday. Delays affected 25 percent of cargo, up from 10 percent in September, and losses reached $25 million.'], ['S5', 'Port officials said no missile struck the terminal on Tuesday.']]);
const request = (overrides: Record<string, unknown> = {}) => informationDomainRequestSchema.parse({ subject: 'Port strike reports', country: 'Jordan', purpose: 'Assess what circulates about the port for the operations cell.', decisionType: 'engagement-planning', recipient: 'commander', depth: 'standard', languages: ['English'], actors: { mode: 'discover', names: [] }, audiences: { mode: 'discover', names: [] }, sources: { mode: 'open', include: [], exclude: [] }, facets: ['narratives', 'actors', 'channels', 'recommendations'], ...overrides });
const cited = (...sources: InformationSource[]) => ({ support: 'reporting' as const, sourceUrls: sources.map(source => source.url) });

function draft(overrides: Partial<ReportDraft> = {}): ReportDraft {
  return {
    subject: 'Port strike reports', deliverableName: 'Port Information Environment Brief', title: 'Port strike reports', focus: 'What circulates about the port, and what is confirmed', confidenceBasis: 'Two articles read in full; the strike reports rest on social posts.',
    bottomLine: [{ judgment: 'Reports of a drone strike on the port circulate on X and Telegram but are unconfirmed', confidence: 'moderate', rationale: 'Three posts and no official confirmation', basis: 'exhausted', ...cited(S1, S3) }],
    soWhat: 'Unconfirmed reports can drive fuel buying.\n\nOfficials deny a missile strike.',
    countryContext: [], subEnvironments: [], culture: [], relations: [], symbols: [], audienceLines: [], cyber: [],
    narratives: [
      { title: 'Port under attack', sponsor: 'Anonymous accounts', claim: 'The port was struck by drones', themes: ['security'], vehicles: ['X', 'Telegram'], targetAudiences: ['residents'], ...cited(S1, S2) },
      { title: 'Aid pledge', sponsor: 'Port authority', claim: 'Officials pledged $40 million in aid', themes: [], vehicles: [], targetAudiences: [], ...cited(S4) },
      { title: 'Losses', sponsor: 'Port News', claim: 'Losses reached $25 million', themes: [], vehicles: [], targetAudiences: [], ...cited(S4) },
    ],
    actors: [{ name: 'Port authority [official]', type: 'state', role: 'Operates the terminal', ...cited(S4) }],
    channels: { reception: [], control: [], outlets: [], measures: [{ measure: 'Cargo delayed', value: '25 percent', asOf: '2026-10-13', area: 'media', ...cited(S4) }] },
    audiences: [], indicators: [],
    recommendations: [{ action: 'Publish a verified status update', rationale: 'It answers the rumor', risks: 'Repeating the rumor', performanceIndicators: ['Update published'], effectIndicators: [], confidence: 'moderate', ...cited(S5) }],
    gaps: [{ gap: 'No imagery has been confirmed', impact: 'The strike claims stay unconfirmed' }], limitations: ['Counts describe this run’s sample.'],
    claims: [
      { claim: 'A drone struck the port fuel depot', attribution: 'X and Telegram accounts', status: 'unconfirmed', confidence: 'low', rationale: 'Only social posts report it', sourceUrls: [S1.url, S2.url, S3.url], resolvedBy: [], imageSourceUrls: [S1.url], sightings: sightingsOf([S1, S2, S3]) },
      { claim: 'A missile hit the terminal', status: 'contradicted', confidence: 'low', rationale: 'Officials deny it', sourceUrls: [S2.url], resolvedBy: [S5.url], imageSourceUrls: [], sightings: sightingsOf([S2]), verification: { status: 'contradicted', note: 'Officials said no missile struck the terminal', sourceUrls: [S5.url] } },
    ],
    figures: [{ section: 'media', visual: { type: 'bar', title: 'Cargo delayed', caption: 'Port News figures; they do not show which cargo.', unit: '%', bars: [{ label: 'October', value: 25 }, { label: 'September', value: 10 }], evidenceIds: ['S4'] } }],
    sources: SOURCES,
    coverage: { editions: ['en-US'], failedEditions: [], unsupportedLanguages: [], conduits: ['browser-collector', 'signal-monitor', 'news-index'], calls: [{ conduit: 'signal-monitor', provider: 'socialcrawl', operation: 'search', outcome: 'collected', returned: 3, kept: 3, purpose: 'collection' }], notes: [] },
    pmesii: { countries: [], cells: [], notice: '', readAt: NOW },
    agent: { scope: { level: 'country', focus: 'Jordan', label: 'Country expert: Jordan', within: [] }, generator: 'axiom-forge', model: 'credit', system: '', doctrine: '', spec: '', notice: '', generatedAt: NOW },
    analysisModel: 'credit',
    run: { rounds: [{ round: 1, high: 0, moderate: 1, low: 0, readRequested: 2, read: 2, unreadable: 0, searches: ['port strike'], newSources: 2, analysisMs: 1_000 }], stop: { reason: 'exhausted', detail: 'Every available source was read.' }, verification: { enabled: true, entries: 0, corroborated: 0, contradicted: 0, unverified: 0, notChecked: 0 }, claims: { entries: 1, confirmed: 0, contradicted: 1, unconfirmed: 0, notChecked: 0 }, readInFull: 2, durationMs: 60_000, ceilingMs: 900_000 },
    sentiment: null, collectedAt: NOW,
    ...overrides,
  } as ReportDraft;
}
const sectionOf = (built: ReturnType<typeof informationDomainReport>, title: string) => built.report.sections.find(section => section.title === title);

test('social detail is counted from the posts collected: platforms, accounts, hashtags, mentions and sightings', () => {
  assert.deepEqual(SOURCES.map(platformOf), ['X', 'X', 'Telegram', 'Web', 'News']);
  assert.deepEqual(SOURCES.map(accountOf), ['@watcher1', '@watcher2', 'channelx', 'Port News', 'Wire Service']);
  assert.equal(accountOf({ ...S1, publisher: 'x' }), '@watcher1', 'the account comes from the post link when the publisher only names the platform');
  // A social link is a post however it was found: a search result, a check or a page the analyst named.
  const thread: InformationSource = { id: 'S9', url: 'https://www.reddit.com/r/jordan/comments/abc/port_fire/', title: 'Port fire thread', publisher: 'Reddit', publishedAt: hoursAgo(2), conduit: 'browser-collector', provider: 'notte', read: 'full' };
  assert.equal(isPost(thread), true);
  assert.deepEqual([platformOf(thread), accountOf(thread)], ['Reddit', 'r/jordan']);
  assert.deepEqual([accountOf({ ...thread, publisher: '', url: 'https://www.youtube.com/@portwatch/videos' }), accountOf({ ...thread, publisher: 'Bluesky', url: 'https://bsky.app/profile/port.example.com/post/1' }), accountOf({ ...thread, publisher: '', url: 'https://www.instagram.com/p/xyz/' })], ['@portwatch', '@port.example.com', 'Unknown account']);
  assert.equal(isPost({ ...S5, url: 'https://x.com/agency/status/1', conduit: 'reference-directory' }), false, 'an official reference document is never a post');
  assert.deepEqual(hashtagsIn('Smoke #PortStrike and #Fuel, not a#tag or &#39;'), ['#PortStrike', '#Fuel']);
  assert.deepEqual(mentionsIn('cc @PortAuthority and mail@example.com'), ['@PortAuthority']);

  const social = socialTallies(SOURCES);
  assert.equal(social.posts.length, 3);
  assert.deepEqual(social.accounts.map(found => [found.name, found.count]), [['@watcher1 (X)', 1], ['@watcher2 (X)', 1], ['channelx (Telegram)', 1]]);
  assert.deepEqual(social.hashtags.map(found => [found.name, found.count, found.accounts, found.ids]), [['#PortStrike', 2, ['@watcher1', '@watcher2'], ['S1', 'S2']], ['#Fuel', 1, ['@watcher2'], ['S2']]], 'hashtags are counted case-insensitively');
  assert.deepEqual(social.mentions.map(found => [found.name, found.accounts]), [['@PortAuthority', ['@watcher1']]]);

  assert.deepEqual(sightingsOf([S1, S2, S3, S4]), {
    mentions: 4, posts: 3, articles: 1, platforms: [{ platform: 'X', mentions: 2 }, { platform: 'Telegram', mentions: 1 }, { platform: 'Web', mentions: 1 }],
    accounts: ['@watcher1', '@watcher2', 'channelx'], unidentified: 0, outlets: ['Port News'], firstSeen: S4.publishedAt, lastSeen: S3.publishedAt,
  });
  assert.equal(sightingsOf([{ ...S1, publishedAt: null }]).firstSeen, null);
});

test('a circulating claim stays unconfirmed until a cited source read in full outside social media settles it', () => {
  const unread = { ...S4, id: 'S6', url: 'https://portnews.example.com/unread', read: undefined };
  const { kept, dropped, held } = citeClaims([
    { claim: 'A drone struck the port fuel depot', status: 'confirmed', confidence: 'high', rationale: 'Many posts say so.', sourceIds: ['S1', 'S2', 'S3'], resolvedBy: ['S1'], imageIds: ['S1', 'S2', 'S4'], verifyQuery: 'port depot drone strike' },
    { claim: 'A missile hit the terminal', status: 'contradicted', confidence: 'moderate', rationale: 'Officials deny it.', sourceIds: ['S2'], resolvedBy: ['S5'] },
    { claim: 'The terminal reopened', status: 'confirmed', confidence: 'high', rationale: 'The port says so.', sourceIds: ['S4'], resolvedBy: ['S4'] },
    { claim: 'Cranes were damaged', status: 'confirmed', confidence: 'moderate', rationale: 'An article says so.', sourceIds: ['S6'], resolvedBy: ['S6'] },
    { claim: 'Nobody saw this', confidence: 'low', rationale: 'Uncited.', sourceIds: ['S99'] },
    { claim: '   ', confidence: 'low', rationale: 'Empty.', sourceIds: ['S1'] },
  ], [...SOURCES, unread], true);
  assert.equal(dropped, 2);
  assert.equal(held, 2, 'marked confirmed on a post, and on an article not read in full');
  const [drone, missile, reopened, cranes] = kept;
  assert.equal(drone.status, 'unconfirmed');
  assert.equal(drone.confidence, 'low', 'seen only in social posts, an unconfirmed claim is low');
  const reported = citeClaims([{ claim: 'A drone struck the port fuel depot', confidence: 'high', rationale: 'Posts and an article.', sourceIds: ['S1', 'S4'] }], SOURCES, false).kept[0];
  assert.deepEqual([reported.status, reported.confidence], ['unconfirmed', 'moderate'], 'an unconfirmed claim is never high confidence');
  assert.match(drone.rationale, /Kept unconfirmed: no cited source read in full outside social media confirms it\.$/);
  assert.deepEqual(drone.resolvedBy, []);
  assert.deepEqual(drone.imageSourceUrls, [S1.url], 'only cited sightings that carry an image');
  assert.deepEqual(drone.sightings.platforms, [{ platform: 'X', mentions: 2 }, { platform: 'Telegram', mentions: 1 }]);
  assert.equal(drone.verifyQuery, 'port depot drone strike');
  assert.equal(missile.status, 'contradicted');
  assert.equal(missile.confidence, 'low');
  assert.deepEqual(missile.resolvedBy, [S5.url]);
  assert.equal(reopened.status, 'confirmed');
  assert.equal(reopened.confidence, 'high');
  assert.deepEqual(reopened.resolvedBy, [S4.url]);
  assert.equal(cranes.status, 'unconfirmed');
  // A social thread read in full is still a post, and a source the deciding analysis did not read in full settles nothing.
  const thread: InformationSource = { id: 'S7', url: 'https://www.reddit.com/r/jordan/comments/abc/port_fire/', title: 'Port fire thread', publisher: 'Reddit', publishedAt: hoursAgo(2), conduit: 'browser-collector', provider: 'notte', read: 'full' };
  assert.equal(citeClaims([{ claim: 'A fire broke out at the port', status: 'confirmed', confidence: 'high', rationale: 'A thread says so.', sourceIds: ['S7'], resolvedBy: ['S7'] }], [...SOURCES, thread], false).kept[0].status, 'unconfirmed');
  assert.equal(citeClaims([{ claim: 'The terminal reopened', status: 'confirmed', confidence: 'high', rationale: 'Port News.', sourceIds: ['S4'], resolvedBy: ['S4'] }], SOURCES, false, new Set(['S5'])).kept[0].status, 'unconfirmed', 'S4 was read after the analysis that marked it');
  const confirmedLow = citeClaims([{ claim: 'The terminal reopened', status: 'confirmed', confidence: 'low', rationale: 'Port News.', sourceIds: ['S4', 'S1'], resolvedBy: ['S4'] }], SOURCES, false).kept[0];
  assert.deepEqual([confirmedLow.status, confirmedLow.confidence], ['confirmed', 'moderate'], 'a confirmed claim is at least moderate confidence');
  const referenceOnly = { ...S5, id: 'S8', url: 'https://gov.example.org/baseline.pdf', conduit: 'reference-directory' as const, publishedAt: '2019-03-01T00:00:00.000Z' };
  const withReference = citeClaims([{ claim: 'A drone struck the depot', confidence: 'low', rationale: 'Posts.', sourceIds: ['S1', 'S8'] }, { claim: 'Only background', confidence: 'low', rationale: 'Reference.', sourceIds: ['S8'] }], [...SOURCES, referenceOnly], false);
  assert.deepEqual([withReference.dropped, withReference.background], [0, 1], 'an official reference document is background, not a sighting, and is counted as such');
  assert.deepEqual([withReference.kept[0].sightings.mentions, withReference.kept[0].sightings.firstSeen], [1, S1.publishedAt]);
  assert.deepEqual(citeClaims([{ claim: 'A drone struck the port fuel depot', confidence: 'low', rationale: 'Posts.', sourceIds: ['S1'], imageIds: ['S1'] }], SOURCES, false).kept[0].imageSourceUrls, [], 'no images unless the analyst turns them on');
});

test('figures must cite collected sources that state every number, and images need the toggle and a source that carries one', () => {
  const figures = [
    { section: 'media' as const, type: 'bar' as const, title: 'Cargo delayed', caption: 'Port News figures.', unit: '%', bars: [{ label: 'October', value: 25 }, { label: 'September', value: 10 }], sourceIds: ['S4'] },
    { section: 'media' as const, type: 'bar' as const, title: 'Cargo delayed', caption: 'A number no source states.', unit: '%', bars: [{ label: 'October', value: 40 }, { label: 'September', value: 10 }], sourceIds: ['S4'] },
    { section: 'media' as const, type: 'bar' as const, title: 'One bar', caption: 'Too few bars.', bars: [{ label: 'October', value: 25 }], sourceIds: ['S4'] },
    { type: 'bar' as const, title: 'Uncited', caption: 'No collected source.', bars: [{ label: 'October', value: 25 }, { label: 'September', value: 10 }], sourceIds: ['S99'] },
    { section: 'claims' as const, type: 'image' as const, caption: 'Smoke over the depot', imageId: 'S1' },
    { section: 'claims' as const, type: 'image' as const, caption: 'No image here', imageId: 'S2' },
    { type: 'table' as const, title: 'Posts', columns: ['Account', 'Platform'], rows: [['@watcher1', 'X']], sourceIds: ['S1'] },
  ];
  const off = checkedFigures(figures, SOURCES, TEXTS, false);
  assert.deepEqual(off.kept.map(figure => [figure.section, figure.visual.type]), [['media', 'bar'], ['situation', 'table']]);
  assert.equal(off.dropped, 5);
  const on = checkedFigures(figures, SOURCES, TEXTS, true);
  const image = on.kept.find(figure => figure.visual.type === 'image')!;
  assert.equal(on.dropped, 4);
  assert.equal(image.section, 'claims');
  assert.equal(image.visual.evidenceId, 'S1');
  assert.equal(image.visual.caption, 'Unverified image from an X post by @watcher1, 2026-10-14. Smoke over the depot');
});

test('the analysis is laid out in the Report Standard with every statement cited, and claims are speculative until confirmed', () => {
  const built = informationDomainReport({ result: draft(), request: request(), texts: TEXTS, open: [{ subject: 'Confirm or refute: A drone struck the port fuel depot', read: ['S4', 'S99'], search: ['port depot drone strike'] }] });
  const { report } = built;
  assert.equal(report.format, 'General');
  assert.equal(report.deliverableName, 'Port Information Environment Brief');
  // The core areas the evidence supports, in the owner's product order, then the optional analyses, gaps and method.
  assert.deepEqual(report.sections.map(section => section.title), ['What is happening', 'Why it matters', 'Media ecosystem', 'Social media', 'Narratives', 'Circulating claims', 'Actors', 'Recommendation', 'Intelligence gaps', 'What happens next', 'Method and coverage']);
  assert.match(report.bottomLine ?? '', /^Reports of a drone strike on the port circulate on X and Telegram but are unconfirmed\. \(Moderate confidence; seen only in social posts, unconfirmed\) \[S1, S3\]$/);
  assert.match(sectionOf(built, 'What is happening')!.content, /Three posts and no official confirmation\. Seen only in social posts; unconfirmed\. \[S1, S3\]$/);
  // Why it matters: the purpose, then the analyst's reading of it, cited to the judgments.
  assert.deepEqual(sectionOf(built, 'Why it matters')!.content.split('\n'), ['**Purpose of this assessment:** Assess what circulates about the port for the operations cell.', 'Unconfirmed reports can drive fuel buying.', 'Officials deny a missile strike. [S1, S3]']);
  assert.equal(report.confidence?.level, 'Moderate');
  assert.match(report.confidence?.basis ?? '', /lowest confidence among the 1 bottom-line judgment; 0 rest on sources read in full\./);

  const claims = sectionOf(built, 'Circulating claims')!;
  assert.equal(claims.headline, 'Speculative until confirmed');
  const [first, second] = claims.content.split('\n');
  assert.match(first, /^- \*\*Unconfirmed — speculative: A drone struck the port fuel depot\.\*\* Low confidence that it is accurate\. Attributed to X and Telegram accounts\. Seen 3 times \(X 2, Telegram 1\); first seen 2026-10-14 06:00 UTC, last seen 2026-10-14 08:00 UTC\. Accounts: @watcher1, @watcher2, channelx\./);
  assert.match(first, /\[S1, S2, S3\]$/);
  assert.match(second, /^- \*\*Refuted: A missile hit the terminal\.\*\*.* Refuted by \[S5\]\. Check: contradicted, Officials said no missile struck the terminal\. \[S5\] \[S2\]$/);
  const callout = claims.visuals?.find(visual => visual.type === 'callout');
  assert.match(callout?.text ?? '', /none is established as fact as of 2026-10-14 12:00 UTC: treat them as leads to confirm, not findings\. Counts describe this run's sample/);
  const sightings = claims.visuals?.find(visual => visual.type === 'table' && visual.title?.startsWith('Sightings: A drone'));
  assert.deepEqual(sightings?.columns, ['Seen', 'Where, and what it says', 'Source']);
  assert.deepEqual(sightings?.rows, [['2026-10-14 06:00 UTC', '@watcher1 · X\nReports of a drone strike near the port fuel depot #PortStrike @PortAuthority', '[S1]'], ['2026-10-14 07:00 UTC', '@watcher2 · X\nDrone strike at the port? Smoke over the depot #portstrike #Fuel', '[S2]'], ['2026-10-14 08:00 UTC', 'channelx · Telegram\nExplosion heard at the port fuel depot', '[S3]']], 'every sighting, in the order it was seen');
  const tags = sectionOf(built, 'Social media')!.visuals?.find(visual => visual.title === 'Hashtags');
  assert.deepEqual(tags?.columns, ['Hashtag', 'Posts', 'Platforms', 'Sources']);
  assert.deepEqual(tags?.rows?.[0], ['#PortStrike\nUsed by @watcher1, @watcher2', '2', 'X', '[S1, S2]'], 'a hashtag shares its cell with the accounts that used it, so two columns of unbroken words never sit side by side');
  assert.deepEqual(sectionOf(built, 'Social media')!.visuals?.find(visual => visual.title === 'Accounts mentioned in posts')?.rows, [['@PortAuthority\nBy @watcher1', '1', '[S1]']]);
  assert(!claims.visuals?.some(visual => visual.type === 'image'), 'no images when the analyst left them off');
  assert(!built.sources.some(source => source.imageUrl), 'and no image links in the sources');

  // Social media counts what the run collected; it never estimates.
  const social = sectionOf(built, 'Social media')!;
  assert.match(social.content, /^TraceGrid collected 3 social posts on X, Telegram for this run\. The counts below describe this sample, not platform-wide volume or reach/);
  assert.deepEqual(social.visuals?.map(visual => visual.title), ['Posts collected by platform', 'Accounts that posted', 'Hashtags', 'Accounts mentioned in posts']);
  assert.deepEqual(social.visuals?.[0].rows, [['X', '2', '2', '[S1, S2]'], ['Telegram', '1', '1', '[S3]']]);

  // An amount no collected source states is withheld in place, so the entry still stands; one a source states carries the source-reported note.
  const narratives = sectionOf(built, 'Narratives')!;
  assert(!narratives.content.includes('$40 million'), 'the unsupported amount is withheld');
  assert(narratives.content.includes(`What it claims: Officials pledged ${WITHHELD_AMOUNT} in aid. [S4]`));
  assert(narratives.content.includes('Losses reached $25 million'));
  assert.match(narratives.content, /source-reported and not independently verified/);
  assert(narratives.content.includes(`The port was struck by drones. Themes: security. Vehicles: X, Telegram. Target audiences: residents. ${SOCIAL_ONLY} [S1, S2]`), 'reporting that rests only on posts says so');
  assert.equal(built.withheld, 0);
  assert(built.gaps.some(gap => gap.startsWith('1 entry keeps its place with an amount withheld, because the collected sources do not state it in that form; check the cited sources for the figure: Narratives: “Aid pledge (sponsor: Port authority). What it claims: Officials pledged (amount withheld')));
  assert(!built.gaps.some(gap => gap.includes('$40 million')), 'the gaps never repeat the withheld amount');
  // The analyst's named unknowns are their own section; the frame keeps the limitations.
  assert.equal(sectionOf(built, 'Intelligence gaps')!.content, '- **No imagery has been confirmed.** Impact: The strike claims stay unconfirmed.');
  assert(!built.gaps.some(gap => gap.includes('No imagery has been confirmed')));

  // Model text never reads as a citation, and figures sit in the section the analyst chose.
  assert.match(sectionOf(built, 'Actors')!.visuals![0].rows![0][0], /^Port authority \(official\) \(state\)$/);
  const media = sectionOf(built, 'Media ecosystem')!;
  assert.deepEqual(media.visuals?.map(visual => visual.title), ['Media measures', 'Cargo delayed']);
  assert.match(sectionOf(built, 'What happens next')!.content, /^- \*\*Confirm or refute: A drone struck the port fuel depot\.\*\* Read in full: \[S4\]\. Search: “port depot drone strike”\.$/);

  // Method and coverage cites every source and says how each was used.
  const method = sectionOf(built, 'Method and coverage')!;
  assert.deepEqual([...method.evidenceIds].sort(), ['S1', 'S2', 'S3', 'S4', 'S5']);
  const register = method.visuals?.find(visual => visual.title === 'Source register');
  assert.deepEqual(register?.rows?.map(row => row[0]), ['[S1]', '[S2]', '[S3]', '[S4]', '[S5]']);
  assert.equal(register?.rows?.[0][3], 'X post text · Signal Monitor via socialcrawl · x');
  assert.equal(sourceStatus(S5), 'Read in full by rtrvr · found by a check search');
  assert.match(method.content, /\*\*Images:\*\* not included; turn images on in the intake to include them\./);
  assert.match(method.content, /circulating claims 0 confirmed, 1 refuted, 1 unconfirmed\./);
  // Social media holds only what TraceGrid counted here, so the method says so rather than calling it analysed.
  assert.match(method.content, /^\*\*Core areas:\*\* covered: Media ecosystem, Narratives, Intelligence gaps; counted by TraceGrid only, not analysed: Social media; not covered, because they did not bear on the purpose or the evidence did not support them: Cultural overview, Religion and worldview, Symbolism, Target audience analysis, Audience lines, Cyber\. Accuracy comes before depth/m);
});

test('images appear only when the analyst turns them on, and a name claiming official authorship falls back to the TraceGrid name', () => {
  const built = informationDomainReport({ result: draft({ deliverableName: 'Official DoD Port Assessment' }), request: request({ includeImages: true }), texts: TEXTS, open: [] });
  assert.equal(built.report.deliverableName, DELIVERABLE_NAME);
  const image = sectionOf(built, 'Circulating claims')!.visuals?.find(visual => visual.type === 'image');
  assert.equal(image?.evidenceId, 'S1');
  assert.match(image?.caption ?? '', /^Unverified image from an X post by @watcher1, 2026-10-14, carried with the claim “A drone struck the port fuel depot”\. It shows what the source presents, not confirmation\.$/);
  assert.deepEqual(built.sources.filter(source => source.imageUrl).map(source => source.id), ['S1', 'S4']);
  assert.match(sectionOf(built, 'Method and coverage')!.content, /\*\*Images:\*\* included where a cited source carries one and the analyst placed it\./);

  // The locked renderer draws it, as a draft for analyst review; the browser never receives this markup.
  const rendered = renderInformationDomainReport(built, NOW);
  assert.match(rendered.documentId, /^TG-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert(rendered.html.includes('TraceGrid | Information Environment Assessment • Open-source assessment'));
  assert(rendered.html.includes('Draft · analyst review required'));
  assert(rendered.html.includes('https://pbs.twimg.com/media/strike1.jpg'));
  assert(!rendered.html.includes('Official DoD'));
});

test('withholding is as narrow as the checks allow, and the summary passes the same checks', () => {
  const result = draft({
    bottomLine: [
      { judgment: 'The militia received $40 million from abroad', confidence: 'low', rationale: 'One report', basis: 'exhausted', ...cited(S4) },
      { judgment: 'Trust in state media is low', confidence: 'moderate', rationale: 'Analyst knowledge', basis: 'exhausted', support: 'expert-context', sourceUrls: [], verification: { status: 'contradicted', note: 'A survey reports high trust', sourceUrls: [S5.url] } },
    ],
    actors: [
      { name: 'Militia', type: 'non-state', role: 'Received $40 million', ...cited(S4), confidence: 'low' },
      { name: 'Port authority', type: 'state', role: 'Operates the terminal', ...cited(S4), confidence: 'moderate' },
    ],
    narratives: [], claims: [{ claim: 'Donors sent $40M to the militia', status: 'unconfirmed', confidence: 'low', rationale: 'Posts say so', sourceUrls: [S1.url], resolvedBy: [], imageSourceUrls: [], sightings: sightingsOf([S1]) }],
  });
  const built = informationDomainReport({ result, request: request(), texts: TEXTS, open: [] });
  // The summary: an unstated amount is withheld in place, and expert context says what its check found.
  assert.deepEqual(built.report.bottomLine?.split('\n'), [
    `The militia received ${WITHHELD_AMOUNT} from abroad. (Low confidence) [S4]`,
    'Trust in state media is low. (Moderate confidence; analyst expert context, check contradicted) [S5]',
  ]);
  assert.doesNotMatch(JSON.stringify(built.report), /\$40 million/);
  // The table keeps every row; only the unstated amount is withheld.
  assert.deepEqual(sectionOf(built, 'Actors')!.visuals![0].rows!.map(row => row.slice(0, 2)), [['Militia (non-state)', `Received ${WITHHELD_AMOUNT}`], ['Port authority (state)', 'Operates the terminal']]);
  // A claim quoted as the post wrote it stands as it is.
  assert.match(sectionOf(built, 'Circulating claims')!.content, /Unconfirmed — speculative: Donors sent \$40M to the militia\./);
  assert.equal(built.withheld, 0);
  assert(built.gaps.some(gap => gap.startsWith('3 entries keep their place with an amount withheld')));
});

test('figures are checked number by number, and what rests only on posts or images is labelled', () => {
  const { kept, dropped } = checkedFigures([
    { section: 'media', type: 'table', title: 'Market data', columns: ['Item', 'Value'], rows: [['Delayed cargo', '25 percent'], ['Share price', '$41.17']], sourceIds: ['S4'] },
    { section: 'claims', type: 'timeline', title: 'Reported strikes', items: [{ date: '2026-10-14', text: 'Drone strike reported at the depot' }, { date: '2026-10-14 06:00', text: 'First post on the strike' }, { date: '2026-10-15', text: 'Second strike reported' }, { date: '2026-10-14', text: 'Strike killed 14' }], sourceIds: ['S1', 'S3'] },
    { section: 'media', type: 'image', caption: 'The reopened terminal', imageId: 'S4' },
    // S4 was published on the 13th, and 13 appears nowhere in what it says: a chart value never passes on a publication date.
    { section: 'media', type: 'bar', title: 'Strikes by day', caption: 'Port News.', bars: [{ label: 'Monday', value: 13 }, { label: 'Tuesday', value: 10 }], sourceIds: ['S4'] },
  ], SOURCES, TEXTS, true);
  assert.equal(dropped, 1);
  const [table, timeline, image] = kept.map(figure => figure.visual);
  assert.deepEqual(table.rows, [['Delayed cargo', '25 percent']], 'a row whose number no cited source states is left out');
  assert.deepEqual(timeline.items, [{ date: '2026-10-14', text: 'Drone strike reported at the depot' }, { date: '2026-10-14 06:00', text: 'First post on the strike' }], 'a date or time must be stated or be when a cited source was published; a count never passes on a date');
  assert.equal(timeline.caption, SOCIAL_ONLY);
  assert.equal(image.caption, 'Unverified image from Port News, 2026-10-13. The reopened terminal', 'every image is labelled unverified, whoever published it');
});

test('model text is made safe for a report line', () => {
  assert.equal(line('A [S1] claim\n\nwith **bold**  and  spaces'), 'A (S1) claim with bold and spaces');
  assert.equal(line(undefined), '');
});

test('collectors keep only public, stable images a source carries', () => {
  assert.equal(imageLink('https://pbs.twimg.com/media/abc.jpg'), 'https://pbs.twimg.com/media/abc.jpg');
  assert.equal(imageLink({ url: 'https://example.com/photo.jpg' }), 'https://example.com/photo.jpg');
  for (const unstable of ['http://example.com/photo.jpg', 'https://scontent.cdninstagram.com/v/photo.jpg?oh=abc&oe=123', 'https://example.com/photo.jpg?X-Amz-Signature=abc', 'https://example.com/photo.jpg?token=abc', 'https://example.com/static/logo.png', 'https://example.com/avatar/u1.png', 'https://localhost/photo.jpg', 'https://example.com/photo.jpg#frag'])
    assert.equal(imageLink(unstable), undefined, unstable);
  assert.equal(leadImage('<meta property="og:image" content="https://news.example.com/lead.jpg"><img src="https://news.example.com/second.png">'), 'https://news.example.com/lead.jpg');
  assert.equal(leadImage('![logo](https://news.example.com/logo.png) text ![Scene](https://news.example.com/scene.webp)'), 'https://news.example.com/scene.webp');
  assert.equal(leadImage('<img src="https://news.example.com/chart.svg">'), undefined, 'photographs only');
  assert.equal(itemsFrom([{ url: 'https://news.example.com/a', title: 'A story', thumbnail: 'https://news.example.com/a.jpg' }])[0].imageUrl, 'https://news.example.com/a.jpg');
  const video = scrapeItem('youtube', { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Port footage', channel: { title: 'Port Watch' }, publishedTime: '2026-10-14T10:00:00Z' });
  assert.equal(video?.imageUrl, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
  const reddit = scrapeItem('reddit', { permalink: '/r/news/comments/abc/port/', subreddit: 'news', author: 'user1', title: 'Port fire', created_utc: Date.parse('2026-10-14T10:00:00Z') / 1000, preview: { images: [{ source: { url: 'https://preview.redd.it/fire.jpg?width=640&amp;s=abc123' } }] } });
  assert.equal(reddit?.imageUrl, 'https://preview.redd.it/fire.jpg?width=640&s=abc123');
});

test('the page receives the issued PDF and a run summary, never the analysis itself', () => {
  const result = { ...draft(), report: { base64: 'JVBERi0=', filename: 'port.pdf', documentId: 'TG-AAAA-BBBB-CCCC', title: 'Port strike reports', signed: true } } as InformationDomainResult;
  result.run = { ...result.run, rounds: [{ ...result.run.rounds[0], searches: ['militia financing Aqaba depot'] }] };
  const outcome = outcomeOf(result);
  assert.deepEqual(Object.keys(outcome).sort(), ['collectedAt', 'readInFull', 'report', 'run', 'sources']);
  assert.equal(outcome.sources, 5);
  assert.equal(outcome.readInFull, 2);
  assert.doesNotMatch(JSON.stringify(outcome), /drone strike|Port News|watcher1|militia/, 'no analysis text, search, source or account leaves in the outcome');
  assert.deepEqual(outcome.run.rounds.map(round => [round.round, round.read, round.searches]), [[1, 2, []]]);
});

test('every core area the evidence supports is laid out in the owner\'s order, each entry with its confidence', () => {
  const ministry: InformationSource = { id: 'S6', url: 'https://www.mfa.gov.jo/en/statement', title: 'Ministry statement on the port', publisher: 'Ministry of Foreign Affairs', publishedAt: hoursAgo(2), conduit: 'browser-collector', provider: 'notte', read: 'full', readBy: 'rtrvr' };
  const law: InformationSource = { id: 'S7', url: 'https://laws.example.gov.jo/press.pdf', title: 'Press and Publications Law', publisher: 'Official document · Law', publishedAt: '2012-01-01T00:00:00.000Z', conduit: 'reference-directory', provider: 'TraceGrid country reference', purpose: 'reference' };
  const headline: InformationSource = { id: 'S8', url: 'https://news.example.org/tv', title: 'Television still reaches most homes', publisher: 'News Desk', publishedAt: hoursAgo(30), conduit: 'news-index', provider: 'Google News' };
  assert.deepEqual([ministry, law, headline, S1, S4].map(isOfficial), [true, true, false, false, false]);
  const sources = [...SOURCES, ministry, law, headline];
  const texts = new Map([...TEXTS, ['S6', 'The ministry said 48.4 percent of residents use the internet, most of them by phone.']]);
  const result = draft({
    sources,
    culture: [
      { aspect: 'population', finding: 'Most people live in cities', implication: 'Urban channels reach most of the audience', support: 'expert-context', sourceUrls: [], confidence: 'low', verification: { status: 'not-checked', note: 'The run reached its time ceiling before this was checked.' } },
      { aspect: 'languages', finding: 'Arabic is the official language', implication: 'Content must be in Arabic', ...cited(S4), confidence: 'high' },
    ],
    relations: [{ date: '1949', event: 'The United States recognized Jordan', support: 'expert-context', sourceUrls: [], confidence: 'moderate', verification: { status: 'corroborated', note: 'A State Department history says so.', sourceUrls: [S5.url] } }],
    channels: {
      reception: [{ factor: 'Tribal networks', effect: 'Messages travel through family and tribal elders', ...cited(S4), confidence: 'moderate' }],
      control: [{ mechanism: 'Licensing', description: 'Outlets need a license', ...cited(ministry), confidence: 'high' }],
      outlets: [{ name: 'Jordan TV', platform: 'Television', owner: 'State', ...cited(headline), confidence: 'moderate' }],
      measures: [{ measure: 'Internet users', value: '48.4 percent', asOf: '2026', area: 'social', ...cited(ministry), confidence: 'high' }, { measure: 'Cargo delayed', value: '25 percent', asOf: '2026-10-13', area: 'media', ...cited(S4), confidence: 'moderate' }],
    },
    symbols: [{ symbol: 'The Hashemite crown', meaning: 'Royal legitimacy', use: 'Official messaging invokes it; misuse reads as disrespect', ...cited(S4), confidence: 'moderate' }],
    audiences: [{ name: 'Port workers', traits: 'Unionized', access: 'Mobile phones and WhatsApp', vulnerabilities: 'Job losses', ...cited(S4), confidence: 'moderate' }],
    audienceLines: [{ audience: 'Port workers', platforms: ['WhatsApp', 'Facebook'], content: 'The terminal is open and jobs are safe', appeal: 'logos', rationale: 'Workers fear closures', measuresOfPerformance: ['Messages delivered'], measuresOfEffect: ['Fewer closure rumors'], risks: 'Seen as spin', ...cited(S4), confidence: 'moderate' }],
    cyber: [{ layer: 'physical', description: 'Fiber and mobile towers line the port road', ...cited(S4), confidence: 'moderate' }, { layer: 'persona', description: 'Workers follow port news on Facebook pages', ...cited(S1), confidence: 'moderate' }],
    gaps: [{ gap: 'Displacement statistics', impact: 'The size of the affected audience is unknown' }],
  });
  const built = informationDomainReport({ result, request: request(), texts, open: [] });
  assert.deepEqual(built.report.sections.map(section => section.title), ['What is happening', 'Why it matters', 'Cultural overview', 'Religion and worldview', 'Symbolism', 'Media ecosystem', 'Social media', 'Narratives', 'Circulating claims', 'Actors', 'Target audience analysis', 'Audience lines', 'Cyber', 'Recommendation', 'Intelligence gaps', 'Method and coverage']);

  const culture = sectionOf(built, 'Cultural overview')!;
  assert.deepEqual(culture.content.split('\n'), [
    '- **Population:** Most people live in cities. What it means here: Urban channels reach most of the audience. Low confidence. Analyst expert context, not collected reporting; check not checked: The run reached its time ceiling before this was checked.',
    '- **Languages:** Arabic is the official language. What it means here: Content must be in Arabic. High confidence. [S4]',
  ]);
  assert.deepEqual(culture.visuals?.[0].rows, [['1949', 'The United States recognized Jordan', 'Moderate', 'Expert context, check corroborated [S5]']]);
  assert.equal(sectionOf(built, 'Religion and worldview')!.content, '- **Tribal networks:** Messages travel through family and tribal elders. Moderate confidence. [S4]');
  assert.equal(sectionOf(built, 'Symbolism')!.content, '- **The Hashemite crown:** Royal legitimacy. Use and misuse: Official messaging invokes it; misuse reads as disrespect. Moderate confidence. [S4]');

  // Media ecosystem: control and access, outlets, media measures, and the official releases TraceGrid counted itself.
  const media = sectionOf(built, 'Media ecosystem')!;
  // Outlets are cards, so a row never runs wider than the page.
  assert.deepEqual(media.content.split('\n').slice(0, 3), ['- **Licensing:** Outlets need a license. High confidence. [S6]', '**Outlets**', `- **Jordan TV** (Television). Owner: State. Moderate confidence. ${HEADLINES_ONLY} [S8]`]);
  assert.match(media.content, /\nTraceGrid collected 2 official and government releases and documents for this run \(1 from the TraceGrid country reference\)/);
  assert.deepEqual(media.visuals?.map(visual => visual.title), ['Media measures', 'Official and government releases collected', 'Cargo delayed']);
  assert.deepEqual(media.visuals?.[1].rows, [['2026-10-14 10:00 UTC', 'Ministry of Foreign Affairs', 'Ministry statement on the port', 'Official or government site', '[S6]'], ['2012-01-01 00:00 UTC', 'Official document · Law', 'Press and Publications Law', 'Official country document', '[S7]']]);
  const social = sectionOf(built, 'Social media')!;
  assert.deepEqual(social.visuals?.map(visual => visual.title), ['Reach', 'Posts collected by platform', 'Accounts that posted', 'Hashtags', 'Accounts mentioned in posts']);
  assert.deepEqual(social.visuals?.[0].rows, [['Internet users', '48.4 percent', '2026', 'High', '[S6]']]);

  assert.equal(sectionOf(built, 'Target audience analysis')!.content, '- **Port workers:** Unionized. Access: Mobile phones and WhatsApp. Vulnerabilities: Job losses. Moderate confidence. [S4]');
  const lines = sectionOf(built, 'Audience lines')!;
  assert.equal(lines.content, '- **Port workers · Logos (reason):** “The terminal is open and jobs are safe” Messenger not named; attribute it openly before use. Platforms: WhatsApp, Facebook. Workers fear closures. Measures of performance: Messages delivered. Measures of effect: Fewer closure rumors. Risks: Seen as spin. Moderate confidence. [S4]');
  assert.equal(lines.visuals?.[0].label, 'Proposals for your decision');
  // Cyber: the layers in order, the persona layer marked as where audiences are reached.
  assert.deepEqual(sectionOf(built, 'Cyber')!.visuals?.[0].rows, [['Persona', 'Workers follow port news on Facebook pages', 'Where audiences are reached', 'Moderate', `${SOCIAL_ONLY} [S1]`], ['Physical', 'Fiber and mobile towers line the port road', '—', 'Moderate', '[S4]']]);
  assert.equal(sectionOf(built, 'Intelligence gaps')!.content, '- **Displacement statistics.** Impact: The size of the affected audience is unknown.');
  assert.match(sectionOf(built, 'Method and coverage')!.content, /^\*\*Core areas:\*\* covered: Cultural overview, Religion and worldview, Symbolism, Media ecosystem, Social media, Narratives, Target audience analysis, Audience lines, Cyber, Intelligence gaps\. Accuracy comes before depth/m);
  assert.equal(built.withheld, 0);
});

test('each entry carries only the confidence its support allows: accuracy comes before depth', () => {
  const thread: InformationSource = { id: 'S9', url: 'https://www.reddit.com/r/jordan/comments/abc/port_fire/', title: 'Port fire thread', publisher: 'Reddit', publishedAt: hoursAgo(2), conduit: 'browser-collector', provider: 'notte', read: 'full' };
  const unread: InformationSource = { id: 'S8', url: 'https://news.example.org/tv', title: 'Television still reaches most homes', publisher: 'News Desk', publishedAt: hoursAgo(30), conduit: 'news-index', provider: 'Google News' };
  const sources = [...SOURCES, thread, unread];
  const fact = (confidence: 'low' | 'moderate' | 'high', support: Record<string, unknown>) => ({ aspect: 'other', finding: 'f', implication: 'i', confidence, ...support });
  const empty = { bottomLine: [], subEnvironments: [], relations: [], symbols: [], actors: [], audiences: [], cyber: [], indicators: [], recommendations: [], channels: { reception: [], control: [], outlets: [], measures: [] } };
  const result = {
    ...empty,
    culture: [
      fact('high', cited(S4)), fact('high', cited(unread)), fact('high', cited(thread)), fact('high', cited(S1, S2)),
      fact('moderate', { support: 'expert-context', sourceUrls: [], verification: { status: 'not-checked' } }),
      fact('moderate', { support: 'expert-context', sourceUrls: [], verification: { status: 'contradicted', sourceUrls: [S5.url] } }),
      fact('high', { support: 'expert-context', sourceUrls: [], verification: { status: 'corroborated', sourceUrls: [S5.url] } }),
      fact('low', cited(S4)),
    ],
    narratives: [{ title: 't', sponsor: 's', claim: 'c', themes: [], vehicles: [], targetAudiences: [], confidence: 'high', ...cited(S1, S2) }],
    audienceLines: [{ audience: 'a', platforms: [], content: 'c', appeal: 'ethos', rationale: 'r', measuresOfPerformance: [], measuresOfEffect: [], confidence: 'high', support: 'expert-context', sourceUrls: [] }],
  };
  // The final analysis had S4 and S5 in full; a social thread read in full never counts.
  const lowered = settleConfidence(result as never, sources, new Set(['S4', 'S5']));
  assert.deepEqual(result.culture.map(entry => entry.confidence), ['high', 'moderate', 'low', 'low', 'low', 'low', 'moderate', 'low']);
  assert.equal(result.narratives[0].confidence, 'moderate', 'what circulates may rest on posts, at most moderate');
  assert.equal(result.audienceLines[0].confidence, 'moderate', 'a proposal on expert context is at most moderate');
  assert.deepEqual(lowered, { expert: 2, posts: 3, unread: 1 });
});

test('a figure keeps its place when only its wording holds an unstated amount', () => {
  const result = draft({ narratives: [], claims: [{ claim: 'The militia received $40 million from abroad', status: 'unconfirmed', confidence: 'low', rationale: 'Posts say so', sourceUrls: [S1.url, S2.url], resolvedBy: [], imageSourceUrls: [], sightings: sightingsOf([S1, S2]) }] });
  const built = informationDomainReport({ result, request: request(), texts: TEXTS, open: [] });
  const claims = sectionOf(built, 'Circulating claims')!;
  assert.match(claims.content, /Unconfirmed — speculative: The militia received \(amount withheld: not stated this way in the collected sources\) from abroad\./);
  const table = claims.visuals?.find(visual => visual.type === 'table');
  assert.equal(table?.title, `Sightings: The militia received ${WITHHELD_AMOUNT} from abroad`);
  assert.deepEqual(table?.rows?.map(row => row.at(-1)), ['[S1]', '[S2]'], 'every sighting stays');
  assert.doesNotMatch(JSON.stringify(built), /\$40 million/);
  assert(built.gaps.some(gap => gap.includes('Circulating claims, “Sightings: The militia received (amount withheld') && gap.includes('the table\'s wording')));
  assert.equal(built.withheld, 0);
});

test('every figure an entry states must be stated by the sources it cites, or it is withheld', () => {
  const ministry: InformationSource = { id: 'S6', url: 'https://www.mfa.gov.jo/en/statement', title: 'Ministry statement', publisher: 'Ministry of Foreign Affairs', publishedAt: '2026-10-14T10:00:00.000Z', conduit: 'browser-collector', provider: 'notte', read: 'full' };
  const sources = [...SOURCES, ministry];
  const texts = new Map([...TEXTS, ['S6', 'The ministry said 48.4 percent of residents use the internet. In 2025, Jordan ranked 132nd of 180 on press freedom.']]);
  const result = draft({
    sources,
    bottomLine: [{ judgment: 'The militia received $40 million, and 25 percent of cargo was delayed', confidence: 'low', rationale: 'One report', basis: 'exhausted', ...cited(S4) }],
    culture: [{ aspect: 'infrastructure', finding: '4G covers 99 percent of the country', implication: 'Mobile reaches nearly everyone', ...cited(ministry), confidence: 'moderate' },
      { aspect: 'population', finding: 'About 11 million people live here', implication: 'A young population', support: 'expert-context', sourceUrls: [], confidence: 'moderate', verification: { status: 'corroborated', note: 'A ministry page.', sourceUrls: [ministry.url] } }],
    relations: [{ date: '1949', event: 'The United States recognized Jordan', ...cited(ministry), confidence: 'moderate' }, { date: '2026-10-14', event: 'The ministry briefed reporters', ...cited(ministry), confidence: 'moderate' }],
    channels: { reception: [], control: [], outlets: [{ name: 'Roya TV', platform: 'Television', reach: '3 million daily viewers', ...cited(ministry), confidence: 'moderate' }],
      measures: [{ measure: 'Internet users', value: '48.4 percent', asOf: '2026', area: 'social', ...cited(ministry), confidence: 'high' }, { measure: 'Social media users', value: '88.2 percent', asOf: '2026', area: 'social', ...cited(ministry), confidence: 'high' }, { measure: 'Press freedom', value: '132nd of 180', asOf: '2025', area: 'media', ...cited(ministry), confidence: 'moderate' }] },
    claims: [{ claim: 'A drone strike killed 14 at the depot', status: 'unconfirmed', confidence: 'low', rationale: 'Posts', sourceUrls: [S1.url, S2.url], resolvedBy: [], imageSourceUrls: [], sightings: sightingsOf([S1, S2]) }],
  });
  const checked = checkStatedFigures(result, sources, texts);
  assert.equal(result.bottomLine[0].judgment, `The militia received ${FIGURE_WITHHELD}, and 25 percent of cargo was delayed`);
  assert.equal(result.culture[0].finding, `4G covers ${FIGURE_WITHHELD} of the country`, 'a name such as 4G is not a figure');
  assert.equal(result.culture[1].confidence, 'low', 'expert context whose corroborating source does not state its figure is low');
  assert.equal(result.culture[1].finding, 'About 11 million people live here', 'expert context keeps its words, at low confidence');
  assert.deepEqual(result.relations.map(entry => entry.date), ['2026-10-14'], 'an event whose date its sources do not state is left out; a publication date stands');
  assert.equal(result.channels.outlets[0].reach, `${FIGURE_WITHHELD} daily viewers`);
  assert.deepEqual(result.channels.measures.map(entry => entry.value), ['48.4 percent', '132nd of 180'], 'a measure whose value its sources do not state is left out');
  assert.equal(result.claims[0].claim, `A drone strike killed ${FIGURE_WITHHELD} at the depot`);
  assert.equal(checked.lowered, 1);
  assert.equal(checked.dropped.length, 2);
  assert(checked.redacted.every(item => !/\$40 million|99 percent|3 million|killed 14/.test(item)), 'the gaps never repeat a withheld figure');
  assert(checked.dropped.every(item => !/88\.2|1949/.test(item)));
});

test('links never reach the analyst or the report in any form, and the result line streams in pieces', () => {
  assert.equal(delink('see https://www.cbsnews.com/live?ref=1, t.co/abc, example.com?id=1&session=2, host.example.com:8443/a, кремль.рф/news and www.host.com#frag'), 'see cbsnews.com, t.co, example.com, host.example.com, кремль.рф and host.com');
  assert.equal(delink('U.S. policy, e.g. this; reuters.com reported; mail info@example.com'), 'U.S. policy, e.g. this; reuters.com reported; mail info@example.com', 'abbreviations, bare domains and addresses are not links');
  const analysis = { narratives: [{ claim: 'See rsf.org/en/country/jordan and https://x.com/a/status/1 for more.', sourceUrls: ['https://x.com/a/status/1'] }], note: 'No links here (or brackets)' };
  assert.equal(stripLinks(analysis), 1);
  assert.equal(analysis.narratives[0].claim, 'See rsf.org and for more.');
  assert.deepEqual(analysis.narratives[0].sourceUrls, ['https://x.com/a/status/1'], 'citations are not prose');
  assert.equal(analysis.note, 'No links here (or brackets)', 'text without a link is left exactly as written');
  const outcome = { report: { base64: 'QUJD'.repeat(400_000), filename: 'port "brief".pdf', documentId: 'TG-AAAA-BBBB-CCCC', title: 'Port — brief', signed: true }, run: { rounds: [], stop: null, verification: { enabled: true, entries: 0, corroborated: 0, contradicted: 0, unverified: 0, notChecked: 0 }, readInFull: 0, durationMs: 1, ceilingMs: 1 }, sources: 1, readInFull: 0, collectedAt: NOW };
  const pieces = [...resultLine(outcome as never)];
  assert(pieces.length > 3);
  assert.equal(pieces.join(''), `${JSON.stringify({ type: 'result', result: outcome })}\n`);
});

test('official releases, accounts and measures are counted as they are, never guessed', () => {
  const at = (url: string): InformationSource => ({ id: 'S0', url, title: 't', publisher: 'p', publishedAt: null, conduit: 'browser-collector', provider: 'notte' });
  for (const url of ['https://www.state.gov/x', 'https://www.gov.uk/x', 'https://www.gov.scot/x', 'https://www.diplomatie.gouv.fr/x', 'https://www.gob.mx/x', 'https://www.mofa.go.jp/x', 'https://www.canada.ca/x', 'https://www.gc.ca/x', 'https://www.nato.int/x', 'https://www.kremlin.ru/x', 'https://mea.gov.in/x', 'https://www.india.nic.in/x', 'https://www.unhcr.org/x', 'https://www.imf.org/x'])
    assert.equal(isOfficial(at(url)), true, url);
  for (const url of ['https://admin.co/x', 'https://go.co/x', 'https://www.shop.go.to/x', 'https://www.governance.example.com/x', 'https://x.com/StateDept/status/1'])
    assert.equal(isOfficial(at(url)), false, url);
  // Posts whose account cannot be read are counted apart; a site name is not an account; case does not split one.
  const facebook = (id: string): InformationSource => ({ id, url: `https://www.facebook.com/permalink.php?story_fbid=${id}`, title: 'A post', publisher: '', publishedAt: null, conduit: 'signal-monitor', provider: 'scrapecreators · facebook' });
  const found: InformationSource = { id: 'S20', url: 'https://x.com/Watcher1/status/9', title: 'A post', publisher: 'x.com', publishedAt: null, conduit: 'browser-collector', provider: 'notte' };
  assert.equal(accountOf(found), '@Watcher1');
  const posts = [S1, found, facebook('S21'), facebook('S22'), facebook('S23')];
  const built = informationDomainReport({ result: draft({ sources: posts }), request: request(), texts: TEXTS, open: [] });
  const social = sectionOf(built, 'Social media')!;
  assert.deepEqual(social.visuals?.find(visual => visual.title === 'Posts collected by platform')?.rows, [['Facebook', '3', '0 (+3 not identified)', '[S21, S22, S23]'], ['X', '2', '1', '[S1, S20]']]);
  assert.deepEqual(social.visuals?.find(visual => visual.title === 'Accounts that posted')?.rows?.map(row => row.slice(0, 2)), [['@watcher1 (X)', '2'], ['Account not identified (Facebook)', '3']], 'posts with no readable account are not the most active account; they follow the named ones');
  const seen = sightingsOf([S1, found, facebook('S21'), facebook('S22')]);
  assert.deepEqual([seen.accounts, seen.unidentified], [['@watcher1'], 2], 'a claim\'s accounts are named once whatever their case, and posts with no readable account are counted, never named');
  const claimed = informationDomainReport({ result: draft({ sources: posts, claims: [{ claim: 'A drone struck the depot', status: 'unconfirmed', confidence: 'low', rationale: 'Posts say so', sourceUrls: [S1.url, found.url, posts[2].url, posts[3].url], resolvedBy: [], imageSourceUrls: [], sightings: seen }] }), request: request(), texts: TEXTS, open: [] });
  assert.match(sectionOf(claimed, 'Circulating claims')!.content, /Accounts: @watcher1; and 2 posts whose account could not be identified\./);
  // A measure the analyst did not place goes where what it measures belongs.
  const placed = informationDomainReport({ result: draft({ channels: { reception: [], control: [], outlets: [], measures: [{ measure: 'Press freedom rank', value: '132nd', ...cited(S4), confidence: 'moderate' }, { measure: 'Internet users', value: '25 percent', ...cited(S4), confidence: 'moderate' }] } }), request: request(), texts: new Map([['S4', 'It ranked 132nd. 25 percent use the internet.']]), open: [] });
  assert.deepEqual(sectionOf(placed, 'Media ecosystem')!.visuals?.find(visual => visual.title === 'Media measures')?.rows?.map(row => row[0]), ['Press freedom rank']);
  assert.deepEqual(sectionOf(placed, 'Social media')!.visuals?.find(visual => visual.title === 'Reach')?.rows?.map(row => row[0]), ['Internet users']);
});

test('no table runs past the page: wide words wrap between letters, and long citation lists between groups', () => {
  const real = '#JordanianPortWorkersStrike2026 @jordan_port_news_updates_channel, /api/v1/telegram/channel/messages';
  assert.equal(breakable(real), real, 'real handles, hashtags and paths are left exactly as written');
  const long = '#JordanianPortWorkersStrikeAqabaContainerTerminalSolidarityCampaign2026';
  const wrapped = breakable(long), parts = wrapped.split('\u200b');
  assert.equal(wrapped.replaceAll('\u200b', ''), long, 'only invisible wrap marks are added');
  assert(parts.length > 2 && parts.every(part => part.length <= 26), parts.join(' | '));
  assert.doesNotMatch(wrapped, /\d\u200b|\u200b\d/, 'never beside a digit, so no number is split or made');
  assert.doesNotMatch(breakable('Sector7Sector7Sector7Sector7Sector7Sector7Sector7Sector7'), /\d\u200b|\u200b\d/);
  assert.notEqual(breakable('W'.repeat(30)), 'W'.repeat(30), 'wide letters count as wide');
  const japanese = 'アカバ港の労働者のストライキに関する報告と港湾当局の声明と政府の発表と国営メディアの報道';
  assert.equal(breakable(japanese), japanese, 'scripts the browser already wraps are left alone');
  // A hashtag nine posts used cites them in groups of four, which the renderer can wrap between.
  const posts = Array.from({ length: 9 }, (_, index): InformationSource => ({ ...S1, id: `S${index + 1}`, url: `https://x.com/watcher${index + 1}/status/${index + 1}`, publisher: `@watcher${index + 1} (x)`, imageUrl: undefined }));
  const built = informationDomainReport({ result: draft({ sources: posts }), request: request(), texts: TEXTS, open: [] });
  const social = sectionOf(built, 'Social media')!;
  assert.equal(social.visuals?.find(visual => visual.title === 'Hashtags')?.rows?.[0].at(-1), '[S1, S2, S3, S4]\u200b[S5, S6, S7, S8]\u200b[S9]');
  assert.equal(social.visuals?.find(visual => visual.title === 'Posts collected by platform')?.rows?.[0].at(-1), '[S1, S2, S3, S4]\u200b[S5, S6, S7, S8]\u200b[S9]');
  const rendered = renderInformationDomainReport(built, NOW).html;
  assert.match(rendered, /<\/a><\/sup>\u200b<sup /, 'each group is its own unbroken run, joined without a space');
});
