const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('tsx')] }));
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const catalog = require('../lib/tracegrid/mcp-registry.json');

(async () => {
  // Exercise the actual server page with a controlled identity boundary. No login/API calls.
  const server = await esbuild.build({ entryPoints: ['app/(workspace)/agents/page.tsx'], bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', packages: 'external', plugins: [{ name: 'identity-fixtures', setup(build) {
    build.onResolve({ filter: /^server-only$|^next\/navigation$|^@\/lib\/tracegrid\/runtime\/identity$|^@\/components\/tracegrid\/pages\/AgentOpsCenter$/ }, args => ({ path: args.path, namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: args.path === 'server-only' ? '' : args.path === 'next/navigation' ? 'export function redirect(url){throw new Error("redirect:"+url)}' : args.path.includes('identity') ? 'export async function verifiedIdentity(){return globalThis.__agentDirectoryActor}' : 'export default function AgentOpsCenter(){return null}', loader: 'js' }));
  } }] });
  const loaded = new Module(path.resolve('tests/directory-server.cjs'), module);
  loaded.filename = path.resolve('tests/directory-server.cjs');
  loaded.paths = Module._nodeModulePaths(path.resolve('tests'));
  loaded._compile(server.outputFiles[0].text, loaded.filename);
  const pageFor = async actor => { globalThis.__agentDirectoryActor = actor; return (await loaded.exports.default()).props.agentDirectory; };
  globalThis.__agentDirectoryActor = null;
  await assert.rejects(() => loaded.exports.default(), /redirect:\/login/);
  const actors = [
    { subject: 'recAdminA', email: 'quintin@tracegrid.ai', role: 'administrator' },
    { subject: 'recAdminB', email: 'another.admin@example.test', role: 'administrator' },
    { subject: 'recUser', email: 'quintin@tracegrid.ai', role: 'user' },
    { subject: 'recWorker', email: 'worker@example.test', role: 'worker' },
  ];
  const directories = [];
  for (const actor of actors) directories.push({ actor, directory: await pageFor(actor) });
  for (const { actor, directory } of directories) {
    assert.equal(directory.length, actor.role === 'administrator' ? catalog.agents.length : 0);
    for (const item of directory) assert.deepEqual(Object.keys(item).sort(), ['id', 'name', 'role', 'summary']);
  }
  delete globalThis.__agentDirectoryActor;
  console.log('PASS server page: both administrators, non-admin owner email, worker, unauthenticated redirect, display-only fields');

  const html = await (await fetch('http://127.0.0.1:3000/login')).text();
  const styles = await Promise.all([...html.matchAll(/<link[^>]+href="([^"]+\.css(?:\?[^"]*)?)"/g)].map(async match => (await fetch(new URL(match[1].replaceAll('&amp;', '&'), 'http://127.0.0.1:3000'))).text()));
  assert(styles.length > 0, 'Preview stylesheet required for viewport checks');
  const build = await esbuild.build({ stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import{RuntimeRegistryProvider}from'./components/tracegrid/runtime-state';import AgentOpsCenter from'./components/tracegrid/pages/AgentOpsCenter';createRoot(document.getElementById('root')).render(<main className="p-4"><RuntimeRegistryProvider><AgentOpsCenter agentDirectory={window.directory}/></RuntimeRegistryProvider></main>);`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"test"', 'process.env': '{}' } });
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium' });
  try {
    for (const width of [1440, 390]) for (const { actor, directory } of directories) {
      const context = await browser.newContext({ viewport: { width, height: 1000 } });
      const page = await context.newPage();
      let unavailable = false;
      const unexpected = [], errors = [];
      const registry = { agents: [], connections: [], tools: [], grants: [], missions: [], tasks: [], invocations: [], evidence: [], handoffs: [], cognitiveRuns: [], conductorRuns: [], activeMissionId: null };
      page.on('pageerror', error => errors.push(error.message));
      await context.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== 'https://agent-directory.test' || request.method() !== 'GET') { unexpected.push(request.method() + ' ' + url.pathname); return route.abort(); }
        if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles.join('\n')}</style></head><body class="bg-slate-950 text-white"><div id="root"></div></body></html>` });
        if (url.pathname === '/tracegrid-logo-transparent.svg') return route.fulfill({ path: path.resolve('public/tracegrid-logo-transparent.svg'), contentType: 'image/svg+xml' });
        if (url.pathname === '/api/runtime') return route.fulfill({ status: unavailable ? 503 : 200, contentType: 'application/json', body: JSON.stringify(unavailable ? { error: { message: 'Controlled registry unavailable' } } : { registry, readiness: { ready: true, dependencies: [] } }) });
        unexpected.push(url.pathname);return route.fulfill({ status: 404, body: 'Unexpected request' });
      });
      try {
        await page.goto('https://agent-directory.test/');
        await page.evaluate(value => { window.directory = value; }, directory);
        await page.addScriptTag({ content: build.outputFiles[0].text });
        await page.getByRole('button', { name: 'Sync Status' }).waitFor();
        await page.waitForFunction(() => !document.querySelector('header button').disabled);
        const cards = page.locator('[data-agent-id]');
        assert.equal(await cards.count(), directory.length);
        if (directory.length) {
          assert.equal(await cards.getByText('Idle', { exact: true }).count(), directory.length);
          await cards.first().getByRole('button', { name: /^View / }).click();
          await page.getByRole('dialog').getByText('No mission is active in this view.', { exact: false }).waitFor();
          await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
        }
        unavailable = true;
        await page.getByRole('button', { name: 'Sync Status' }).click();
        await page.getByRole('alert').filter({ hasText: 'Controlled registry unavailable' }).waitFor();
        assert.equal(await cards.count(), directory.length);
        if (directory.length) assert.equal(await cards.getByText('Unavailable', { exact: true }).count(), directory.length);
        else await page.getByText('Agent records are currently unavailable.', { exact: true }).waitFor();

        // Recovery keeps runtime names and additional IDs without duplicate cards.
        unavailable = false;
        registry.agents = [{ id: 'a1', name: 'Saved conductor name', role: 'Orchestration' }, { id: 'custom-agent', name: 'Saved extra agent', role: 'Collection' }];
        await page.getByRole('button', { name: 'Sync Status' }).click();
        await page.getByRole('button', { name: 'View Saved conductor name details', exact: true }).waitFor();
        assert.equal(await cards.count(), directory.length ? directory.length + 1 : 2);
        assert.equal(await page.locator('[data-agent-id="a1"]').count(), 1);
        assert.equal(await page.getByRole('alert').count(), 0);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(unexpected, []);assert.deepEqual(errors, []);
        console.log('PASS', width, actor.subject, 'empty, unavailable, recovery, no mission calls, no writes, viewport');
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error);process.exitCode = 1; });
