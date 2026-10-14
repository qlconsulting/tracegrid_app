import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dashboardSnapshot } from '../lib/tracegrid/dashboard/projection';
import { dashboardSourceGroup, dashboardSourceUrl } from '../lib/tracegrid/dashboard/source-category';
import { dashboardRunTimeRange } from '../lib/tracegrid/dashboard/run-time';
import { clusterGlobePoints, holdGlobePlot } from '../lib/tracegrid/dashboard/globe-plot';
import { globeClusterDetails } from '../lib/tracegrid/dashboard/cluster-details';
import { evidenceSources } from '../lib/tracegrid/dashboard/signal-source';
import { COMBATANT_MEDIA } from '../lib/tracegrid/combatant-media';
import { dashboardFixture, dashboardNow } from './dashboard-fixtures';
import { globeSourceFixture, globeSourceSnapshot } from './dashboard-globe-fixtures';
import { BASE_CONNECTION } from '../lib/tracegrid/conductor/base-calls';

test('the reported X, BBC and Google News sources classify without governance metadata', () => {
  const data = globeSourceSnapshot();
  assert.equal(data.mapSignals.length, 7);
  assert.deepEqual(data.mapSignals.map(source => source.sourceGroup), ['social', 'media', 'media', 'media', 'official', 'research', 'other']);
  assert.equal(data.sourceCategories, 5);
  assert.equal(data.sourceCount, 7);
  assert.equal(data.mapSignals[0].sourceUrl, 'https://x.com/transit/status/12345');
  assert.equal(data.mapSignals[1].sourceUrl, 'https://www.bbc.com/news/articles/ferry-update');
  const cluster = data.mapZones.find(zone => zone.memberIds?.includes(data.mapSignals[0].id))!;
  const details = globeClusterDetails(cluster, data.mapSignals);
  assert.equal(details.volume, 4);
  assert.equal(details.groups.find(group => group.key === 'social')!.percentage, 25);
  assert.equal(details.groups.find(group => group.key === 'media')!.percentage, 75);
  assert.equal(details.groups.find(group => group.key === 'other')!.percentage, 0);
  assert.equal(details.links.length, 4);
  assert.deepEqual(details.timestamps, ['2026-09-29T15:11:00Z']);
});

test('base-read results with no category use their individual source URLs without changing evidence', () => {
  const fixture = globeSourceFixture();
  fixture.evidence.connectionId = BASE_CONNECTION;
  fixture.evidence.toolId = 'base:search';
  fixture.run.collection = [fixture.evidence];
  const before = structuredClone(fixture.state);
  const data = dashboardSnapshot(fixture.state, fixture.actor, [], dashboardNow);
  assert.equal(data.mapSignals.length, 7);
  assert.equal(data.mapSignals[0].sourceGroup, 'social');
  assert.equal(data.mapSignals[1].sourceGroup, 'media');
  assert.deepEqual(fixture.state, before);
  assert.equal(fixture.evidence.governance, undefined);
});

test('specific hosts classify each page rather than inheriting an envelope category for all pages', () => {
  for (const category of [undefined, 'web', 'foreign-media', 'x']) {
    assert.equal(dashboardSourceGroup('https://x.com/a/status/1', category), 'social');
    assert.equal(dashboardSourceGroup('https://www.bbc.co.uk/news/1', category), 'media');
    assert.equal(dashboardSourceGroup('https://news.google.com/articles/1', category), 'media');
  }
  for (const url of ['https://mobile.twitter.com/a', 'https://www.reddit.com/r/news', 'https://bsky.app/profile/a', 'https://t.me/publicchannel/1']) assert.equal(dashboardSourceGroup(url), 'social');
  assert.equal(dashboardSourceGroup('https://kyivindependent.com/story', undefined, COMBATANT_MEDIA), 'media');
  assert.equal(dashboardSourceGroup('https://www.gov.uk/notice'), 'official');
  assert.equal(dashboardSourceGroup('https://www.nato.int/statement'), 'official');
  assert.equal(dashboardSourceGroup('https://mit.edu/paper'), 'research');
  assert.equal(dashboardSourceGroup('https://pubmed.ncbi.nlm.nih.gov/123'), 'research');
});

test('recorded metadata covers unknown publishers and federated social hosts', () => {
  for (const [category, group] of [['mastodon', 'social'], ['us-government', 'official'], ['academic', 'research'], ['think-tanks', 'research'], ['foreign-local', 'media'], ['web', 'other']]) {
    assert.equal(dashboardSourceGroup('https://some-source.org/page', category), group);
  }
});

test('hostname matching is bounded and never guesses from URL paths or news-like text', () => {
  for (const url of ['https://notx.com/post', 'https://x.com.attacker.org/post', 'https://bbc.com.attacker.org/news', 'https://news-unknown.org/bbc.com', 'https://example.org/?url=https://bbc.com', 'https://google.com/search?q=news', 'https://unknown.org/paper']) assert.equal(dashboardSourceGroup(url), 'other', url);
});

test('unsafe URLs never become clickable links or leak query credentials into the projection', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,test', 'http://bbc.com/story', 'https://user:password@bbc.com/story', 'https://localhost/page', 'https://127.0.0.1/page', 'https://intranet.local/page', 'https://bbc.com:8443/story', 'https://bbc.com/story?api_key=DO_NOT_EXPOSE']) {
    assert.equal(dashboardSourceUrl(url), null, url);
    const fixture = dashboardFixture();
    fixture.evidence.data = { url, location: { lat: 49, lng: -123 } };
    const data = dashboardSnapshot(fixture.state, fixture.actor, [fixture.completion], dashboardNow);
    assert.equal(data.mapSignals.length, 0, url);
    assert(!JSON.stringify(data).includes('DO_NOT_EXPOSE'));
    const point = { id: 'unsafe', lat: 0, lng: 0, sourceUrl: url };
    assert.equal(globeClusterDetails(clusterGlobePoints([point])[0], [point]).links.length, 0);
  }
});

test('distinct same-outlet articles survive extraction; exact duplicates do not multiply links', () => {
  const first = { url: 'https://bbc.com/news/one', title: 'Reported in Yemen' };
  const sources = evidenceSources({ results: [first, first, { ...first, url: 'https://bbc.com/news/two' }] });
  assert.deepEqual(sources.map(source => source.url), ['https://bbc.com/news/one', 'https://bbc.com/news/two']);
  const points = ['a', 'b'].map(id => ({ id, lat: 1, lng: 2, sourceUrl: first.url, sourceGroup: 'media', timestamp: '2026-10-14T18:12:00Z' }));
  const details = globeClusterDetails(clusterGlobePoints(points)[0], points);
  assert.equal(details.volume, 2);
  assert.equal(details.links.length, 1);
});

test('retains exact source paths and query strings instead of constructing publisher homepages', () => {
  const fixture = dashboardFixture();
  const url = 'https://bbc.com/news/article?id=123&language=en#section';
  fixture.evidence.data = { sourceUrl: url, location: { lat: 1, lng: 2 } };
  const data = dashboardSnapshot(fixture.state, fixture.actor, [fixture.completion], dashboardNow);
  assert.equal(data.mapSignals[0].sourceUrl, url);
  assert.equal(globeClusterDetails(data.mapZones[0], data.mapSignals).links[0].url, url);
});

test('a popup uses actual cluster membership even after the weighted center moves', () => {
  const points = [0, 8, 11, 14, 16].map((lat, index) => ({ id: String(index), lat, lng: 0, sourceGroup: index ? 'media' : 'social', sourceUrl: `https://example.org/story-${index}` }));
  const zones = clusterGlobePoints(points);
  assert.equal(zones.length, 1);
  assert(zones[0].lat > 8, 'First point is outside the former bounding-box reconstruction');
  const details = globeClusterDetails(zones[0], points);
  assert.equal(details.volume, 5);
  assert.equal(details.links.length, 5);
  assert.equal(details.groups.find(group => group.key === 'social')!.percentage, 20);
});

test('category filters keep links and volume limited to the selected medium', () => {
  const snapshot = globeSourceSnapshot();
  for (const [category, count] of [['social', 1], ['media', 3], ['official', 1], ['research', 1], ['other', 1]] as const) {
    const plot = holdGlobePlot(1, category, snapshot.mapSignals, snapshot.mapZones, [], null);
    assert.equal(plot.points.length, count);
    const details = plot.zones.map(zone => globeClusterDetails(zone, plot.points));
    assert.equal(details.flatMap(item => item.links).length, count);
    assert(details.every(item => item.groups.find(group => group.key === category)!.percentage === 100));
  }
});

test('unknown or missing source links remain explicit, never replaced by guessed homepages', () => {
  const point = { id: 'legacy', lat: 1, lng: 2, source: 'bbc.com', timestamp: 'invalid' };
  const details = globeClusterDetails(clusterGlobePoints([point])[0], [point]);
  assert.deepEqual(details.links, []);
  assert.deepEqual(details.timestamps, []);
  assert.equal(details.highestFrequencySource, 'bbc.com');
});

test('ongoing run range uses actual saved start and last update rather than intake search filters', () => {
  const { state, actor, run, completion } = dashboardFixture();
  run.mission!.startDate = '2001-01-01'; run.mission!.endDate = '2002-01-01';
  run.mission!.timeZone = 'America/Los_Angeles';
  const data = dashboardSnapshot(state, actor, [completion], dashboardNow);
  assert.equal(data.mission!.timeRange, '2026-09-29 15:00:00 UTC — Ongoing · Last recorded update: 2026-09-29 15:29:00 UTC');
  assert(!data.mission!.timeRange.includes('2001'));
  assert(!data.mission!.timeRange.includes('15:30:00'));
  assert.equal(dashboardSnapshot(state, actor, [completion], dashboardNow + 3600000).mission!.timeRange, data.mission!.timeRange, 'Polling must not invent an end time');
});

test('finished runs use recorded end times and uncertain runs never pretend to have ended', () => {
  const { run } = dashboardFixture();
  for (const status of ['completed', 'failed', 'cancelled', 'conditional', 'escalated'] as const) {
    run.run.status = status;
    assert.equal(dashboardRunTimeRange(run), '2026-09-29 15:00:00 UTC — 2026-09-29 15:29:00 UTC');
  }
  run.lifecycle = { status: 'Complete', ended: true, completedAt: '2026-09-29T15:25:00Z', persistedAt: '2026-09-29T15:29:00Z', workspaceResetAt: null };
  assert.equal(dashboardRunTimeRange(run), '2026-09-29 15:00:00 UTC — 2026-09-29 15:25:00 UTC');
  delete run.lifecycle;
  for (const status of ['blocked', 'indeterminate'] as const) {
    run.run.status = status;
    assert.match(dashboardRunTimeRange(run), /Not finished · Last recorded update:/);
  }
});

test('invalid timestamps do not fabricate run dates or reverse the interval', () => {
  const { run } = dashboardFixture();
  run.run.updatedAt = 'invalid';
  assert.equal(dashboardRunTimeRange(run), '2026-09-29 15:00:00 UTC — Ongoing');
  run.run.status = 'failed';
  assert.equal(dashboardRunTimeRange(run), '2026-09-29 15:00:00 UTC — End time not recorded');
  run.run.updatedAt = '2026-09-28T15:00:00Z';
  assert.match(dashboardRunTimeRange(run), /End time not recorded/);
  run.run.createdAt = 'invalid';
  assert.equal(dashboardRunTimeRange(run), 'Run start not recorded');
});

test('source links, categories and run times never cross session boundaries or mutate saved execution', () => {
  const fixture = globeSourceFixture();
  const before = structuredClone(fixture.state);
  dashboardSnapshot(fixture.state, fixture.actor, [fixture.completion], dashboardNow);
  assert.deepEqual(fixture.state, before);
  const data = dashboardSnapshot(fixture.state, { ...fixture.actor, workspaceSessionId: 'different-session' }, [fixture.completion], dashboardNow);
  assert.equal(data.mission, null);
  assert.deepEqual(data.mapSignals, []);
  assert.equal(data.sourceCategories, 0);
});
