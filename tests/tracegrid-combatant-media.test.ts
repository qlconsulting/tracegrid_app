import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMBATANT_COMMANDS, COMBATANT_MEDIA, MONITOR_LIMIT, checkOutletPage, monitorName, prepareMediaMonitors, relevantMedia, type RivalAdsClient } from '../lib/tracegrid/combatant-media';

test('priority outlets stay within the Rival Ads plan and match only named countries', async () => {
  assert.equal(COMBATANT_MEDIA.length, MONITOR_LIMIT);
  const count = (command: string, country: string) => COMBATANT_MEDIA.filter(item => item.command === command && item.country === country).length;
  assert.equal(count('USNORTHCOM', 'United States') > count('USNORTHCOM', 'Greenland'), true);
  assert.equal(count('USINDOPACOM', 'China') > count('USINDOPACOM', 'Japan'), true);
  assert.equal(count('USSOUTHCOM', 'Venezuela') > count('USSOUTHCOM', 'Cuba'), true);
  assert.equal(count('USAFRICOM', 'Somalia') > count('USAFRICOM', 'Kenya'), true);
  assert.equal(new Set(COMBATANT_MEDIA.map(item => item.key)).size, COMBATANT_MEDIA.length);
  for (const command of COMBATANT_COMMANDS) {
    const countries = new Set(COMBATANT_MEDIA.filter(item => item.command === command).map(item => item.country));
    assert.equal(countries.size, 5, command);
    for (const country of countries) assert.equal(COMBATANT_MEDIA.filter(item => item.command === command && item.country === country).length >= 1, true, country);
  }
  assert.equal(relevantMedia('Assess coverage from Ukraine.').filter(item => item.country === 'Ukraine').length, 4);
  const ukraine = relevantMedia('Assess Ukrainian narrative coverage for USEUCOM.');
  assert.equal(ukraine.some(item => item.country === 'Ukraine' && item.outlet === 'Ukrinform'), true);
  assert.equal(ukraine.some(item => item.country === 'China'), false);
  assert.equal(relevantMedia('Review Indian Ocean weather.').some(item => item.country === 'India'), false);
  const page = await checkOutletPage(COMBATANT_MEDIA[0], async () => new Response('<html>ok</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
  assert.equal(page.ok, true);
  const keep = COMBATANT_MEDIA[0];
  const monitors = [{ id: 'keep', name: monitorName(keep), domain: keep.domain }, { id: 'old', name: 'France 24 (France)', domain: 'france24.com' }];
  const client: RivalAdsClient = {
    async listMonitors() { return monitors.filter(item => item.id !== 'old' || !retired.includes('old')); },
    async createMonitor(input) { const id = `new-${input.googleDomain}`; monitors.push({ id, name: input.name, domain: input.googleDomain }); return { id }; },
    async deleteMonitor(id) { retired.push(id); },
    async monitorAds() { return { period: 'day', ads: [] }; },
  };
  const retired: string[] = [];
  const prepared = await prepareMediaMonitors(COMBATANT_MEDIA.slice(0, 2), client, new Map([['USEUCOM:France:france24.com', 'old']]));
  assert.deepEqual(retired, ['old']);
  assert.equal(prepared.created.length, 1);
  assert.equal(prepared.cleared.includes('USEUCOM:France:france24.com'), true);
  assert.equal(prepared.remaining, MONITOR_LIMIT - 2);
});
