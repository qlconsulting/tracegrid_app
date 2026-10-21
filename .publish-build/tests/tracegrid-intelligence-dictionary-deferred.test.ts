import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseHTML } from 'linkedom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { IntelligenceDictionaryProvider, useIntelligenceDictionary } from '../components/tracegrid/intelligence-dictionary';

const { window, document } = parseHTML('<html><body></body></html>');
Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true });
const requests: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  requests.push(String(input));
  return new Response(JSON.stringify({ revision: 'pmesii-pt-baseline', tools: [], countries: [], doctrine: [] }), { headers: { 'Content-Type': 'application/json' } });
}) as typeof fetch;
const dictionaryRequests = () => requests.filter(url => url === '/api/intelligence-dictionary').length;

async function mount(sessionId: string, child: () => ReturnType<typeof createElement>) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => { root.render(createElement(IntelligenceDictionaryProvider, { sessionId, children: createElement(child) })); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  return { container, unmount: () => act(async () => { root.unmount(); }) };
}

test('the intake page and other non-dashboard workspace pages trigger no /api/intelligence-dictionary request', async () => {
  requests.length = 0;
  const page = await mount('intake-session', () => createElement('form', { 'aria-label': 'Mission intake' }, 'Mission intake'));
  assert.equal(dictionaryRequests(), 0);
  await page.unmount();
  assert.equal(dictionaryRequests(), 0);
});

test('the dashboard consumer loads the dictionary once per session and receives it', async () => {
  requests.length = 0;
  let seen: unknown = null;
  const Dashboard = () => { seen = useIntelligenceDictionary(); return createElement('section', null, 'dashboard'); };
  const first = await mount('dashboard-session', Dashboard);
  assert.equal(dictionaryRequests(), 1);
  assert.equal((seen as { revision?: string } | null)?.revision, 'pmesii-pt-baseline');
  await first.unmount();
  const second = await mount('dashboard-session', Dashboard);
  assert.equal(dictionaryRequests(), 1);
  assert.equal((seen as { revision?: string } | null)?.revision, 'pmesii-pt-baseline');
  await second.unmount();
});

test('only the dashboard stream consumes the intelligence dictionary in the client tree', () => {
  const files: string[] = [];
  const walk = (dir: string) => { for (const name of readdirSync(dir)) { const path = join(dir, name); if (statSync(path).isDirectory()) walk(path); else if (/\.(tsx?|jsx?)$/.test(name)) files.push(path.replaceAll('\\', '/')); } };
  walk('components'); walk('app');
  const consumers = files.filter(path => !path.endsWith('components/tracegrid/intelligence-dictionary.tsx') && /\buseIntelligenceDictionary\(|\/api\/intelligence-dictionary/.test(readFileSync(path, 'utf8')));
  assert.deepEqual(consumers.filter(path => !path.startsWith('app/api/intelligence-dictionary/')), ['components/tracegrid/dashboard/data/useDashboardStream.js']);
  assert.doesNotMatch(readFileSync('app/(workspace)/layout.tsx', 'utf8'), /fetch\(|useIntelligenceDictionary/);
});
