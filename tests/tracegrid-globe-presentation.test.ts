import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dashboardSourceGroups } from '../lib/tracegrid/dashboard/source-category';
import { clusterGlobePoints } from '../lib/tracegrid/dashboard/globe-plot';
import { signalMarkers, signalTheme, recentSignals, signalTime } from '../components/tracegrid/dashboard/signal-presentation';

test('each existing source category has its own consistent presentation color', () => {
  const themes = dashboardSourceGroups.map(([group, label]) => {
    const theme = signalTheme(group); assert.equal(theme.label, label); return theme;
  });
  assert.equal(new Set(themes.map(theme => theme.color)).size, 5);
  assert.equal(signalTheme('unknown'), signalTheme('other'));
});

test('annotations preserve every source coordinate and use the existing cluster counts', () => {
  const points = [
    { id: 'a', lat: 24, lng: 45, sourceGroup: 'social' },
    { id: 'b', lat: 24, lng: 45, sourceGroup: 'media' },
    { id: 'c', lat: 50, lng: 0, sourceGroup: 'official' },
  ];
  const zones = clusterGlobePoints(points), before = structuredClone({ points, zones });
  const markers = signalMarkers(points, zones);
  assert.deepEqual(markers.filter(marker => marker.kind === 'signal').map(marker => [marker.lat, marker.lng]), points.map(point => [point.lat, point.lng]));
  const hotspots = markers.filter(marker => marker.kind === 'hotspot');
  assert.equal(hotspots.length, 1); assert.equal(hotspots[0].zone.count, 2);
  assert.deepEqual(hotspots[0].groups, ['social', 'media']);
  assert.equal(hotspots[0].point.id, 'a');
  assert.deepEqual({ points, zones }, before);
});

test('no invented hotspots when saved clusters are absent, single-source or have no current members', () => {
  const point = { id: 'a', lat: 24, lng: 45, sourceGroup: 'social' };
  assert.equal(signalMarkers([point], []).length, 1);
  assert.equal(signalMarkers([point], clusterGlobePoints([point])).length, 1);
  assert.deepEqual(signalMarkers([], clusterGlobePoints([point, { ...point, id: 'b' }])), []);
});

test('new signals sort by recorded collection time without changing the globe snapshot order', () => {
  const points = [
    { id: 'a', lat: 1, lng: 2, timestamp: '2026-10-14T19:30:00Z' },
    { id: 'b', lat: 1, lng: 2, timestamp: '2026-10-14T19:32:00Z' },
    { id: 'c', lat: 1, lng: 2, timestamp: 'invalid' },
  ];
  const before = structuredClone(points);
  assert.deepEqual(recentSignals(points).map(point => point.id), ['b', 'a', 'c']);
  assert.deepEqual(points, before);
  assert.equal(signalTime(points[0].timestamp), '2026-10-14 19:30:00 UTC');
  assert.equal(signalTime('invalid'), 'Collection time unavailable');
  assert.equal(signalTime(), 'Collection time unavailable');
});
