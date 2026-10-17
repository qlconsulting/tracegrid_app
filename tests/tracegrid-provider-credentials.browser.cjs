/* Real admin component with controlled grant snapshots; refresh never dispatches provider tools. */
const assert = require('node:assert/strict');
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('tsx')] }));
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const supplied = alias => ({ state: 'supplied', label: 'Key supplied', detail: `${alias} is granted and available. Test the connection to verify it.`, aliases: [alias], selectedAlias: alias, canTest: true, relatedSecrets: [] });
const missing = alias => ({ state: 'missing', label: 'Secret required', detail: `Grant ${alias} to this app.`, aliases: [alias], canTest: false, relatedSecrets: [] });
const item = (id, name, status) => ({ id, name, kind: 'mcp', description: 'Controlled provider description', endpoint: `https://${id}.test/mcp`, docs: `https://${id}.test/docs`, agentIds: ['a7'], connection: { id, enabled: true, health: 'Not configured', lastCheckedAt: null }, toolCount: 0, credentialStatus: status });
(async () => {
 const build = await esbuild.build({ stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import ProviderIntegrations from './components/tracegrid/components/admin/ProviderIntegrations';createRoot(document.getElementById('root')).render(<ProviderIntegrations/>);`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"test"', 'process.env': '{}' }, plugins: [{ name: 'controlled-runtime', setup(build) { build.onResolve({ filter: /runtime-state$/ }, () => ({ path: 'runtime', namespace: 'test' })); build.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ loader: 'js', contents: `export function useRuntimeRegistry(){return {registry:{agents:[]},readiness:{canConfigure:true},refresh:async()=>{}};}export async function runtimeCommand(){throw Error('No runtime mutation expected');}` })); } }] });
 const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium' });
 try {
  for (const width of [1440, 390]) {
   const context = await browser.newContext({ viewport: { width, height: 1000 } }), page = await context.newPage(), errors = [], actions = []; let phase = 0;
   page.on('pageerror', error => errors.push(error.message));
   await context.route('https://credentials.test/**', route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<html><body><div id="root"></div></body></html>' });
    actions.push({ path, method: request.method() }); assert.equal(request.method(), 'GET'); assert.equal(path, '/api/provider-integrations');
    if (phase === 3) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Credential grant metadata is unavailable.' } }) });
    const providers = [item('apollo-mcp', 'Apollo MCP', phase === 1 ? supplied('APOLLO_API_KEY') : missing('APOLLO_API_KEY')), item('worldmonitor', 'World Monitor MCP', missing('WORLDMONITOR_API_KEY')), item('govinfo-mcp', 'GovInfo MCP', supplied('GOV_INFO_API_KEY')), item('paperguide-mcp', 'Paperguide MCP', { state: 'token-required', label: 'Access token required', detail: 'Add the separate OAuth access token.', aliases: [], canTest: false, relatedSecrets: ['PAPER_GUIDE_API_KEY'] }), item('pubmed-mcp', 'PubMed MCP', { state: 'not-required', label: 'No secret required', detail: 'This public endpoint needs no key.', aliases: [], canTest: true, relatedSecrets: ['PUB_MED_API_KEY'] }), item('pearch-mcp', 'Pearch MCP', { state: 'runtime-unavailable', label: 'Granted · runtime update needed', detail: 'PEARCH_API_KEY is granted but unavailable in this running app.', aliases: ['PEARCH_API_KEY'], selectedAlias: 'PEARCH_API_KEY', canTest: false, relatedSecrets: [] })];
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ providers, pendingCredentials: ['TRACETIFY_API_KEY'], checkedAt: '2026-09-28T17:00:00Z' }) });
   });
   await page.goto('https://credentials.test/'); await page.addScriptTag({ content: build.outputFiles[0].text });
   const apollo = page.getByRole('region', { name: 'Apollo MCP', exact: true });
   await apollo.getByText('Secret required', { exact: true }).waitFor(); assert(await apollo.getByRole('button', { name: 'Test connection' }).isDisabled());
   phase = 1; await page.getByRole('button', { name: 'Refresh catalog', exact: true }).click();
   await apollo.getByText('Key supplied', { exact: true }).waitFor(); assert(await apollo.getByRole('button', { name: 'Test connection' }).isEnabled());
   await apollo.getByText('Connection: Not configured', { exact: true }).waitFor();
   await page.getByRole('button', { name: 'Credentials supplied · 2', exact: true }).click(); assert.equal(await page.getByRole('region', { name: 'World Monitor MCP', exact: true }).count(), 0);
   await page.getByRole('combobox', { name: 'Available connection', exact: true }).selectOption('govinfo-mcp');
   await page.getByRole('region', { name: 'GovInfo MCP', exact: true }).getByText(/GOV_INFO_API_KEY is granted/).waitFor();
   await page.getByRole('button', { name: 'Credentials needed · 2', exact: true }).click();
   await page.getByRole('combobox', { name: 'Available connection', exact: true }).selectOption('paperguide-mcp');
   await page.getByRole('region', { name: 'Paperguide MCP', exact: true }).getByText(/These do not replace the separate access token/).waitFor();
   await page.getByRole('button', { name: 'No key needed · 1', exact: true }).click(); await page.getByText('No secret required', { exact: true }).waitFor();
   await page.getByRole('button', { name: 'Runtime update needed · 1', exact: true }).click(); assert(await page.getByRole('region', { name: 'Pearch MCP', exact: true }).getByRole('button', { name: 'Test connection' }).isDisabled());
   await page.getByRole('button', { name: 'All connections · 6', exact: true }).click();
   await page.getByRole('combobox', { name: 'Available connection', exact: true }).selectOption('apollo-mcp');
   phase = 2; await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await apollo.getByText('Secret required', { exact: true }).waitFor();
   phase = 3; await page.getByRole('button', { name: 'Refresh catalog', exact: true }).click(); await page.getByText('Credential grant metadata is unavailable.', { exact: true }).waitFor(); assert.equal(await page.getByText('Key supplied', { exact: true }).count(), 0);
   phase = 0; await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await apollo.getByText('Secret required', { exact: true }).waitFor(); assert.equal(await page.getByText('Credential grant metadata is unavailable.', { exact: true }).count(), 0);
   assert.equal(actions.some(action => action.method !== 'GET'), false); assert.deepEqual(errors, []);
   console.log(`PASS ${width}: grants refresh, revocation, aliases, OAuth distinction, filters and unavailable metadata; zero writes`); await context.close();
  }
 } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
