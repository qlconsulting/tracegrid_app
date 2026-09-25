import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMMAND_SITES, COUNTRY_OFFICIAL_PAGES, PLANNING_FRAME, commandsForText, countriesForText, readCommandSites, readPlanningContext } from '../lib/tracegrid/combatant-command-sites';

test('a named country selects only the combatant command that owns it', () => {
  assert.deepEqual(commandsForText('Assess Ukrainian narrative coverage.'), ['USEUCOM']);
  assert.deepEqual(commandsForText('What changed in the Middle East this week?'), ['USCENTCOM']);
  assert.deepEqual(commandsForText('Compare China and Iran reporting.'), ['USCENTCOM', 'USINDOPACOM']);
  assert.deepEqual(commandsForText('Greenland shipping notice.'), ['USNORTHCOM']);
  assert.deepEqual(commandsForText('Review the Pacific Rail freight contract.'), []);
  assert.deepEqual(commandsForText('No place is named.'), []);
});

test('command pages are read before planning and the same place returns the same pages', async () => {
  const calls: string[] = [];
  const read = async (url: string) => { calls.push(url); return { text: `Public text from ${url}` }; };
  const first = await readCommandSites('Follow the Iran government report.', read);
  const second = await readCommandSites('Follow the Iran government report.', read);
  assert.deepEqual(first.map(item => item.url), [COMMAND_SITES.USCENTCOM.website, COMMAND_SITES.USCENTCOM.news]);
  assert.deepEqual(first.map(item => item.kind), ['website', 'news']);
  assert.equal(first.every(item => item.retrieved && item.text.includes(item.url)), true);
  assert.deepEqual(second, first);
  assert.deepEqual(calls, [...first.map(item => item.url), ...second.map(item => item.url)]);
});

test('a named country adds its official page and the frame stays the United States', async () => {
  assert.equal(PLANNING_FRAME, 'United States');
  assert.deepEqual(countriesForText('What changed in the Middle East this week?'), []);
  assert.deepEqual(countriesForText('Follow the Iran government report.'), ['Iran']);
  const read = async (url: string) => ({ text: `Official text ${url}` });
  const context = await readPlanningContext('Follow the Iran government report.', read);
  assert.equal(context.frameOfReference, 'United States');
  assert.deepEqual(context.commandSites.map(item => item.url), [COMMAND_SITES.USCENTCOM.website, COMMAND_SITES.USCENTCOM.news]);
  assert.deepEqual(context.countrySites.map(item => item.url), [COUNTRY_OFFICIAL_PAGES.Iran]);
  assert.equal(context.countrySites[0].retrieved, true);
  const region = await readPlanningContext('What changed in the Middle East this week?', read);
  assert.equal(region.frameOfReference, 'United States');
  assert.deepEqual(region.countrySites, []);
  assert.equal(region.commandSites.length, 2);
  const unnamed = await readPlanningContext('Review the Pacific Rail freight contract.', read);
  assert.equal(unnamed.frameOfReference, 'United States');
  assert.deepEqual(unnamed.commandSites, []);
  assert.deepEqual(unnamed.countrySites, []);
});

test('a failed news page is reported and does not invent text', async () => {
  const read = async (url: string) => { if (url.includes('PUBLIC-RELEASES')) throw new Error('timed out'); return { text: 'CENTCOM homepage' }; };
  const pages = await readCommandSites('Syria', read);
  assert.equal(pages[0].retrieved, true);
  assert.equal(pages[1].retrieved, false);
  assert.equal(pages[1].text, '');
  assert.match(pages[1].error ?? '', /timed out/);
});
