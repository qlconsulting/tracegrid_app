import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { COMMAND_SOURCE_REFERENCE } from '../lib/tracegrid/command-source-catalog';
import { countriesInReference, outletsToRemember, referenceCoverageGap, referenceForMission, scrubReferenceUrl, sourceReferenceSyncPlan } from '../lib/tracegrid/command-source-reference';
import { MONITOR_LIMIT } from '../lib/tracegrid/combatant-media';

test('the directory is an open outlet list and is not the Rival Ads slot list', () => {
  const keys = new Set(COMMAND_SOURCE_REFERENCE.map(item => item.key));
  assert.equal(keys.size, COMMAND_SOURCE_REFERENCE.length);
  assert.ok(COMMAND_SOURCE_REFERENCE.length > MONITOR_LIMIT);
  assert.ok(COMMAND_SOURCE_REFERENCE.filter(item => item.country === 'United States' && item.category === 'us-media').length >= 30);
  assert.ok(COMMAND_SOURCE_REFERENCE.filter(item => item.country === 'United States' && item.category === 'us-local').length >= 40);
  assert.ok(COMMAND_SOURCE_REFERENCE.filter(item => item.country === 'Mexico' && item.category === 'foreign-media').length >= 12);
  assert.ok(COMMAND_SOURCE_REFERENCE.filter(item => item.country === 'United Kingdom' && item.category === 'foreign-media').length >= 18);
  assert.ok(COMMAND_SOURCE_REFERENCE.filter(item => item.country === 'Germany' && item.category === 'foreign-media').length >= 15);
  assert.ok(COMMAND_SOURCE_REFERENCE.every(item => item.url.startsWith('https://') && item.origin === 'seed'));
  for (const country of ['Russia', 'Cuba', 'North Korea', 'Iran', 'Ukraine']) assert.ok(countriesInReference(country).includes(country));
  const categories = ['foreign-media', 'foreign-local', 'think-tanks', 'academic', 'web', 'intelligence', 'foreign-government', 'media-journals', 'defense'];
  const countries = [...new Set(COMMAND_SOURCE_REFERENCE.filter(item => item.side === 'country').map(item => item.country))];
  for (const country of countries) for (const category of categories) assert.ok(COMMAND_SOURCE_REFERENCE.some(item => item.country === country && item.category === category), `${country} ${category}`);
  for (const command of ['USNORTHCOM', 'USSOUTHCOM', 'USEUCOM', 'USAFRICOM', 'USCENTCOM', 'USINDOPACOM']) {
    assert.ok(COMMAND_SOURCE_REFERENCE.some(item => item.name === command && item.category === 'defense' && item.url.includes('.mil')));
  }
});

test('a country mission includes that country and the U.S. equivalents, not another command', () => {
  const rows = referenceForMission('Assess Ukrainian narrative coverage.');
  assert.ok(rows.some(item => item.country === 'Ukraine' && item.name === 'Kyiv Independent'));
  assert.ok(rows.some(item => item.country === 'United States' && item.category === 'us-media' && item.name === 'Associated Press'));
  assert.equal(rows.some(item => item.country === 'China'), false);
  const selected = referenceForMission('Assess Ukrainian narrative coverage.', new Set(['foreign-media']));
  assert.ok(selected.every(item => item.category === 'foreign-media'));
  assert.equal(referenceCoverageGap('No country is named.', []), null);
  assert.match(referenceCoverageGap('Assess Ukrainian narrative coverage.', [], { mode: 'selected', sources: ['foreign-media'] }) ?? '', /Ukraine foreign-media/);
  const covered = COMMAND_SOURCE_REFERENCE.filter(item => item.country === 'Ukraine' && item.category === 'foreign-media').map(item => item.url);
  assert.equal(referenceCoverageGap('Assess Ukrainian narrative coverage.', [covered[0]], { mode: 'selected', sources: ['foreign-media'] }), null);
});

test('collection can add an outlet that was not already known and does not add a social host', () => {
  const found = outletsToRemember('Read Iranian official statements.', [
    { url: 'https://www.example-outlet.ir/story', category: 'foreign-media' },
    { url: 'https://www.iranintl.com/en/story', category: 'foreign-media' },
    { url: 'https://www.facebook.com/page', category: 'foreign-media' },
  ]);
  assert.deepEqual(found.map(item => item.url), ['https://example-outlet.ir/']);
  assert.equal(found[0].origin, 'discovered');
  assert.equal(found[0].key.startsWith('discovered:'), true);
  const plan = sourceReferenceSyncPlan([{ id: 'recDiscovered', key: found[0].key, url: found[0].url }, { id: 'recOld', key: 'gone', url: 'https://old.example/' }], [found[0]]);
  assert.deepEqual(plan.removeIds, ['recOld']);
});

test('a scrub records reachability and does not change the outlet URL', async () => {
  const checked = await scrubReferenceUrl('https://apnews.com/', async () => new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }));
  assert.deepEqual(checked, { ok: true, status: 200 });
  const blocked = await scrubReferenceUrl('https://facebook.com/', async () => { throw new Error('should not fetch'); });
  assert.equal(blocked.ok, false);
});

test('the weekly scrub automation is not the Rival Ads job', () => {
  const code = readFileSync(new URL('../automation/command-source-reference-weekly.mjs', import.meta.url), 'utf8');
  assert.equal(/rival|RIVAL|monitor/i.test(code), false);
  assert.match(code, /tblxJ17aow4CuFJ7xCT/);
  assert.match(code, /skip=/);
  assert.doesNotMatch(code, /tblcrgK1sk5tjJEqxLN/);
});
