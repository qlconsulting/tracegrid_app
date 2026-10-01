/* Actual Admin selectors with isolated registry/provider fixtures; no external operations. */
const assert = require('node:assert/strict');
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('tsx')] }));
const { chromium } = require('/usr/local/lib/node_modules/playwright');

const connection = (id, name, providerId, overrides = {}) => ({ id, name, providerId, kind: 'mcp', enabled: true, health: 'Connected', revision: 1, credential: { kind: 'none' }, ...overrides });
const tool = (id, connectionId, overrides = {}) => ({ id, connectionId, connectionRevision: 1, title: `Capability ${id}`, remoteName: id, available: true, source: 'discovered', effect: 'read', approvedForHarmlessTest: false, inputSchema: { type: 'object', properties: { query: { type: 'string' } } }, ...overrides });
const connections = [connection('miro', 'MiroMiro MCP', 'miromiro-mcp'), connection('notte', 'Notte MCP', 'notte-mcp'), connection('empty', 'Empty MCP', 'empty'), connection('offline', 'Offline MCP', 'offline', { health: 'Disconnected' })];
const registry = {
 connections,
 tools: [...Array.from({ length: 180 }, (_, i) => tool(`miro-${i}`, 'miro')), tool('notte-read', 'notte'), tool('notte-write', 'notte', { effect: 'write' }), tool('pending', 'notte', { available: false, source: 'declared-mcp-function' }), tool('stale', 'notte', { connectionRevision: 0 }), tool('offline-read', 'offline')],
 agents: [{ id: 'a8', name: 'Artifact Extraction Agent', role: 'Artifacts' }, { id: 'a10', name: 'Technical Analysis Agent', role: 'Technical analysis' }, { id: 'a3', name: 'Browser Collector', role: 'Collection' }],
 missions: [], tasks: [], invocations: [], evidence: [], handoffs: [], grants: [], conductorRuns: [],
};
const providers = connections.map(item => ({ id: item.providerId, name: item.name, kind: 'mcp', description: 'Isolated selector fixture', endpoint: `https://${item.id}.test/mcp`, docs: `https://${item.id}.test/docs`, agentIds: ['a8'], connection: item, toolCount: registry.tools.filter(tool => tool.connectionId === item.id).length, credentialStatus: { state: 'supplied', label: 'Key supplied', detail: 'Credential is available.', aliases: [], canTest: true, relatedSecrets: [] } }));

(async () => {
 const html = await (await fetch('http://127.0.0.1:3000/login')).text();
 const styles = await Promise.all([...html.matchAll(/<link[^>]+href="([^"]+\.css(?:\?[^\"]*)?)"/g)].map(async match => (await fetch(new URL(match[1].replaceAll('&amp;', '&'), 'http://127.0.0.1:3000'))).text()));
 assert(styles.length);
 const build = await esbuild.build({
  stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import IntegrationAccessManager from './components/tracegrid/components/admin/IntegrationAccessManager';import{Harness}from'selector-runtime';createRoot(document.getElementById('root')).render(<Harness><IntegrationAccessManager/></Harness>);`, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"test"', 'process.env': '{}' },
  plugins: [{ name: 'isolated-admin-selectors', setup(build) {
   build.onResolve({ filter: /runtime-state$|^selector-runtime$/ }, () => ({ path: 'runtime', namespace: 'selector' }));
   build.onLoad({ filter: /.*/, namespace: 'selector' }, () => ({ loader: 'jsx', resolveDir: process.cwd(), contents: `import{createContext,useContext,useState}from'react';const Context=createContext(null);const refresh=async()=>{};window.commands=[];export function Harness({children}){const[registry,setRegistry]=useState(${JSON.stringify(registry)}),[canConfigure,setCanConfigure]=useState(true);window.setRegistry=setRegistry;window.setCanConfigure=setCanConfigure;return <Context.Provider value={{registry,readiness:{ready:true,canConfigure},refresh,error:''}}>{children}</Context.Provider>}export const useRuntimeRegistry=()=>useContext(Context);export const RuntimeDependencyNotice=()=>null;export async function runtimeCommand(command){window.commands.push(command);return {};}` }));
   build.onResolve({ filter: /\/(ConductorFoundation|AgentConfigurationManager|AgentSkillsManager|AgentLearningTables)$/ }, args => ({ path: args.path, namespace: 'unrelated' }));
   build.onLoad({ filter: /.*/, namespace: 'unrelated' }, () => ({ loader: 'js', contents: 'export default function Unrelated(){return null;}' }));
  } }],
 });
 const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium' });
 try {
  for (const width of [1440, 390]) {
   const context = await browser.newContext({ viewport: { width, height: 1000 } }), page = await context.newPage(), errors = [], writes = [];
   page.on('pageerror', error => errors.push(error.message));
   await context.route('https://selectors.test/**', route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (request.method() !== 'GET') { writes.push(path); return route.abort(); }
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: `<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles.join('\n')}</style></head><body class="bg-slate-950"><div id="root" class="mx-auto max-w-5xl p-4"></div></body></html>` });
    if (path === '/api/provider-integrations') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ providers, pendingCredentials: [] }) });
    return route.fulfill({ status: 404, body: '' });
   });
   await page.goto('https://selectors.test/'); await page.addScriptTag({ content: build.outputFiles[0].text });
   const catalog = page.getByRole('combobox', { name: 'Available connection', exact: true });
   await catalog.waitFor();
   assert.equal(await page.locator('section[aria-label$="MCP"]').count(), 1);
   await catalog.selectOption('notte-mcp');
   await page.getByRole('region', { name: 'Notte MCP', exact: true }).waitFor();
   const exposed = page.getByRole('combobox', { name: 'Exposed tool', exact: true });
   assert.equal(await exposed.locator('option').count(), 180);
   assert.equal(await page.getByLabel('Selected tool contract', { exact: true }).count(), 1);
   assert.equal(await page.locator('details').count(), 1);
   const initialHeight = await page.locator('body').evaluate(el => el.scrollHeight);
   await page.evaluate(() => window.setRegistry(current => ({ ...current, tools: current.tools.filter(tool => tool.connectionId !== 'miro' || tool.id === 'miro-0') })));
   await page.waitForFunction(() => document.querySelector('select[aria-label]') !== null && [...document.querySelectorAll('label')].some(label => label.firstChild?.textContent === 'Exposed tool' && label.querySelector('select')?.options.length === 1));
   const singleToolHeight = await page.locator('body').evaluate(el => el.scrollHeight);
   assert(Math.abs(initialHeight - singleToolHeight) < 80, 'Showing 180 tool choices should not lengthen the page');
   await page.evaluate(tools => window.setRegistry(current => ({ ...current, tools })), registry.tools);
   await page.waitForFunction(() => [...document.querySelectorAll('label')].some(label => label.firstChild?.textContent === 'Exposed tool' && label.querySelector('select')?.options.length === 180));
   await exposed.selectOption('miro-179');
   await page.getByLabel('Selected tool contract', { exact: true }).getByRole('heading', { name: 'Capability miro-179' }).waitFor();
   const connectionSelect = page.getByRole('combobox', { name: 'MCP or API connection', exact: true });
   await connectionSelect.selectOption('notte');
   assert.equal(await exposed.inputValue(), 'notte-read');
   assert.equal(await exposed.locator('option').count(), 4);
   await exposed.selectOption('pending');
   assert(await page.getByRole('combobox', { name: 'Reviewed effect for Capability pending', exact: true }).isDisabled());
   assert(await page.getByRole('checkbox', { name: 'Approved harmless test' }).isDisabled());
   await exposed.selectOption('notte-write');
   assert(await page.getByRole('checkbox', { name: 'Approved harmless test' }).isDisabled());
   const alignmentConnection = page.getByRole('combobox', { name: 'Alignment connection', exact: true });
   const alignmentTool = page.getByRole('combobox', { name: 'Alignment exposed tool', exact: true });
   assert.equal(await alignmentConnection.locator('option').count(), 2);
   await alignmentTool.selectOption('miro-179');
   assert.match(await page.getByLabel('Selected tool alignment', { exact: true }).innerText(), /Artifact Extraction Agent, Technical Analysis Agent/);
   await alignmentConnection.selectOption('notte');
   assert.equal(await alignmentTool.inputValue(), 'notte-read');
   assert.equal(await alignmentTool.locator('option').count(), 2, 'Unavailable/stale tools excluded from alignment');
   assert.deepEqual(await page.evaluate(() => window.commands), [], 'Browsing selectors must not mutate the registry');
   await page.getByRole('combobox', { name: 'Reviewed effect for Capability notte-write', exact: true }).selectOption('read');
   assert.deepEqual(await page.evaluate(() => window.commands), [{ action: 'review-mcp-tool', toolId: 'notte-write', effect: 'read', approvedForHarmlessTest: false }]);
   await page.evaluate(() => window.setRegistry(current => ({ ...current, tools: current.tools.filter(tool => tool.id !== 'notte-write') })));
   assert.equal(await exposed.inputValue(), 'notte-read');
   await connectionSelect.selectOption('empty');
   await page.getByText('No exposed tools are available for this connection. Run a connection test to check its capabilities.').waitFor();
   assert.equal(await exposed.count(), 0);
   await page.getByRole('button', { name: 'Add connection', exact: true }).click();
   await page.getByRole('heading', { name: 'Connect an MCP server' }).waitFor();
   assert.equal(await exposed.count(), 0);
   await connectionSelect.selectOption('miro');
   assert.equal(await exposed.inputValue(), 'miro-0');
   assert.equal(await page.getByRole('heading', { name: 'Connect an MCP server' }).count(), 0);
   assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal overflow');
   await page.screenshot({ path: `/tmp/tracegrid-tool-selectors-${width}.png`, fullPage: true });
   await page.evaluate(() => window.setRegistry(current => ({ ...current, connections: [], tools: [] })));
   await page.getByText('No MCP or API connections configured.').waitFor();
   await page.getByText('Capabilities appear after an administrator adds and checks a connection.').waitFor();
   assert.equal(await alignmentTool.count(), 0);
   await page.evaluate(() => window.setCanConfigure(false));
   assert.equal(await page.getByRole('combobox').count(), 0);
   assert.deepEqual(errors, []); assert.deepEqual(writes, []);
   console.log(`PASS ${width}px: compact catalog, 180-tool selectors, alignment filtering, selection resets, exact review target, empty states and administrator boundary`);
   await context.close();
  }
 } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
