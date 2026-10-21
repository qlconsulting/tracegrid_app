import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { alternateCollectorTool, eligibleCollectors, narrowCollectionRequested, primaryWebTool, widenCollectionPlan } from '../lib/tracegrid/conductor/wide-net';

const tools = [
  { id: 'pages', agentIds: ['a3'] },
  { id: 'social', agentIds: ['a4', 'a12'] },
  { id: 'entities', agentIds: ['a5'] },
  { id: 'research', agentIds: ['a7'] },
  { id: 'extract', agentIds: ['a8'] },
  { id: 'technical', agentIds: ['a10'] },
];

test('a mission activates every in-scope collector and leaves the others out', () => {
  const web = widenCollectionPlan([], [], { mode: 'selected', sources: ['web'] }, tools);
  assert.deepEqual(web.tasks.map(task => task.agentId), ['a3', 'a5', 'a7']);
  assert.equal(web.tasks.some(task => ['a1', 'a2', 'a4', 'a6', 'a8', 'a9', 'a10', 'a11', 'a12'].includes(task.agentId)), false);
  assert.equal(web.tasks.find(task => task.agentId === 'a3')?.sources.includes('us-media'), false);
  const foreign = widenCollectionPlan([], [], { mode: 'selected', sources: ['foreign-local'] }, tools);
  assert.equal(foreign.tasks.some(task => task.agentId === 'a3'), true);
  assert.equal(foreign.tasks.some(task => task.agentId === 'a9'), false);

  const social = widenCollectionPlan([{ agentId: 'a4', toolId: 'social', task: 'Search only these mediums: x.', sources: ['x'] }], [], { mode: 'selected', sources: ['x', 'reddit'] }, tools);
  assert.deepEqual(social.tasks.map(task => task.agentId), ['a4']);
  assert.deepEqual(social.tasks[0].sources, ['x', 'reddit']);
  assert.equal(social.tasks[0].toolId, 'social');

  // Roles come from each tool's Mission Tool Map capability text, as the provider catalog writes it.
  const primary = 'Primary web collector. MCP and HTTP share one endpoint.';
  const backup = 'Backup web collector after the primary fails, and the reader for a proxy or a page that is hard to navigate. Cloud browser sessions.';
  const browsers = [
    { id: 'rtrvr-mcp', providerId: 'rtrvr-mcp', purpose: primary, category: 'OPEN_WEB_INTEL', agentIds: ['a3'] },
    { id: 'notte-mcp', providerId: 'notte-mcp', purpose: backup, category: 'OPEN_WEB_INTEL', agentIds: ['a3'] },
  ];
  const normal = widenCollectionPlan([], [], { mode: 'selected', sources: ['web'] }, browsers);
  assert.equal(normal.tasks.find(task => task.agentId === 'a3')?.toolId, 'rtrvr-mcp');
  const hard = widenCollectionPlan([{ agentId: 'a3', toolId: 'rtrvr-mcp', task: 'This sensitive site needs a proxy and is harder to navigate.', sources: ['web'] }], [], { mode: 'selected', sources: ['web'] }, browsers);
  assert.equal(hard.tasks[0].toolId, 'notte-mcp');
  const cloudFirst = [
    { id: 'agent-api', providerId: 'rtrvr-api', purpose: 'Agent API for web tasks.', agentIds: ['a3'] },
    { id: 'cloud', providerId: 'rtrvr-mcp', name: 'Cloud scrape', purpose: primary, agentIds: ['a3'] },
    { id: 'notte-mcp', providerId: 'notte-mcp', purpose: backup, agentIds: ['a3'] },
  ];
  const cloud = widenCollectionPlan([], [], { mode: 'selected', sources: ['web'] }, cloudFirst);
  assert.equal(cloud.tasks.find(task => task.agentId === 'a3')?.toolId, 'cloud');
  const sites = widenCollectionPlan([{ agentId: 'a3', toolId: 'cloud', task: 'Open these sensitive sites.', sources: ['web'] }], [], { mode: 'selected', sources: ['web'] }, cloudFirst);
  assert.equal(sites.tasks[0].toolId, 'notte-mcp');
  const failed = alternateCollectorTool([
    { id: 'rtrvr-mcp', providerId: 'rtrvr-mcp', purpose: primary, agentIds: ['a3'] },
    { id: 'notte-mcp', providerId: 'notte-mcp', purpose: backup, agentIds: ['a3'] },
    { id: 'customjs-api', providerId: 'customjs-api', purpose: 'Render pages to PDF.', agentIds: ['a3'] },
    { id: 'social', agentIds: ['a4'] },
  ], 'a3', 'rtrvr-mcp');
  assert.equal(failed?.id, 'notte-mcp');
  assert.equal(alternateCollectorTool(browsers, 'a3', 'notte-mcp')?.id, 'rtrvr-mcp', 'a failed backup falls back to the primary');
  assert.equal(alternateCollectorTool([{ id: 'only', agentIds: ['a4'] }], 'a4', 'only'), undefined);
  assert.equal(alternateCollectorTool([{ id: 'first', agentIds: ['a4'] }, { id: 'second', agentIds: ['a4'] }], 'a4', 'first')?.id, 'second');
  const open = eligibleCollectors({ mode: 'all', sources: [] });
  assert.equal(open.length, 4);
  assert.equal(open.some(agent => ['a1', 'a6', 'a11'].includes(agent.id)), false);

  const single = 'Identify the public company record for Northwind Labs. Return only that company record.';
  assert.equal(narrowCollectionRequested(single), true);
  assert.equal(narrowCollectionRequested('Assess Northwind Labs pricing across public sources.'), false);
  const narrowed = widenCollectionPlan([{ agentId: 'a5', toolId: 'entities', task: 'Search only the requested web page.', sources: ['web'] }], [], { mode: 'selected', sources: ['web'] }, tools, single);
  assert.deepEqual(narrowed.tasks.map(task => task.agentId), ['a5']);
  const broad = widenCollectionPlan([{ agentId: 'a5', toolId: 'entities', task: 'Search the public web.', sources: ['web'] }], [], { mode: 'selected', sources: ['web'] }, tools, 'Assess Northwind Labs pricing across public sources.');
  assert.deepEqual(broad.tasks.map(task => task.agentId), ['a5', 'a3', 'a7']);
});

test('the web reader and its fallback come from the Mission Tool Map, not from server names in code', () => {
  const primary = 'Primary web collector.';
  const backup = 'Backup web collector, and the reader for a proxy or a page that is hard to navigate.';
  // Tool names and order as the live Mission Tool Map lists them for the two web servers.
  const reader = (server: string, purpose: string) => (name: string) => ({ id: `${server}:${name}`, providerId: server, name, purpose, category: 'OPEN_WEB_INTEL', agentIds: ['a3'] });
  const first = ['get_current_credits', 'list_devices', 'list_executions', 'cancel_execution', 'list', 'cloud_scrape', 'cloud_agent', 'agent', 'scrape', 'get_page_data', 'extract_from_tab'].map(reader('web-one', primary));
  const second = ['manage_browsers', 'browser_action', 'browser_observe', 'browser_scrape', 'browser_screenshot'].map(reader('web-two', backup));
  const catalog = [...first, ...second, { id: 'brand', providerId: 'media', name: 'extract_brand', purpose: 'Extract brand assets.', category: 'MEDIA_EXTRACTION', agentIds: ['a3'] }];
  assert.equal(primaryWebTool(catalog)?.id, 'web-one:cloud_scrape', 'the primary server\'s hosted page reader, not its credit check');
  assert.equal(primaryWebTool(catalog, 'The page sits behind a proxy.')?.id, 'web-two:browser_scrape');
  assert.equal(alternateCollectorTool(catalog, 'a3', 'web-one:cloud_scrape')?.id, 'web-two:browser_scrape', 'same category, another server, the backup role');
  assert.equal(alternateCollectorTool(catalog, 'a3', 'web-two:browser_scrape')?.id, 'web-one:cloud_scrape');
  // Editing a capability in the table moves the role without a code change.
  const swapped = catalog.map(tool => tool.providerId === 'web-one' ? { ...tool, purpose: backup } : tool.providerId === 'web-two' ? { ...tool, purpose: primary } : tool);
  assert.equal(primaryWebTool(swapped)?.id, 'web-two:browser_scrape');
  const source = readFileSync('lib/tracegrid/conductor/wide-net.ts', 'utf8');
  for (const name of ['rtrvr', 'notte', 'cloud_scrape']) assert.equal(source.toLowerCase().includes(name), false, `wide-net.ts names ${name}`);
});
