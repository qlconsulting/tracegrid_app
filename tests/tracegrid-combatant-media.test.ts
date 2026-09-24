import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMBATANT_MEDIA, MONITOR_LIMIT, checkOutletPage, prepareMediaMonitors, relevantMedia, type RivalAdsClient } from '../lib/tracegrid/combatant-media';

test('priority outlets stay within the Rival Ads plan and match only named countries', async () => {
  assert.equal(COMBATANT_MEDIA.length <= MONITOR_LIMIT - 1, true);
  assert.equal(new Set(COMBATANT_MEDIA.map(item => item.key)).size, COMBATANT_MEDIA.length);
  const ukraine = relevantMedia('Assess Ukrainian narrative coverage for USEUCOM.');
  assert.equal(ukraine.some(item => item.country === 'Ukraine' && item.outlet === 'Ukrinform'), true);
  assert.equal(ukraine.some(item => item.country === 'China'), false);
  assert.equal(relevantMedia('Review Indian Ocean weather.').some(item => item.country === 'India'), false);
  const page = await checkOutletPage(COMBATANT_MEDIA[0], async () => new Response('<html>ok</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
  assert.equal(page.ok, true);
  const monitors = Array.from({ length: 76 }, (_, index) => ({ id: `m${index}`, name: `Existing ${index}` }));
  const client: RivalAdsClient = {
    async listMonitors() { return monitors; },
    async createMonitor(input) { const id = `new-${input.googleDomain}`; monitors.push({ id, name: input.name }); return { id }; },
    async monitorAds() { return { period: 'day', ads: [] }; },
  };
  const prepared = await prepareMediaMonitors(COMBATANT_MEDIA, client);
  assert.equal(prepared.created.length, 1);
  assert.equal(prepared.remaining, 0);
  assert.equal(prepared.skipped.length, COMBATANT_MEDIA.length - 1);
});
