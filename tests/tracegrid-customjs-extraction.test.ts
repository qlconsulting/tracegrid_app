import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import { providerDefinition } from '../lib/tracegrid/provider-catalog';
import { CUSTOMJS_EXTRACTION_BASE, CUSTOMJS_NOT_EXTRACTION, CUSTOMJS_PLAN, callCustomJsExtraction, customJsBudget, customJsFollowsMiroMiro, noteCustomJsResponse, prepareCustomJsExtraction, resetCustomJsBudget } from '../lib/tracegrid/agents/customjs-extraction';

const page = { url: 'https://example.com/page' };

test('CustomJS extraction is six pre-registered MCP tools and stays off REST', () => {
  const source = readFileSync(new URL('../lib/tracegrid/agents/customjs-extraction.ts', import.meta.url), 'utf8');
  assert.equal(source.includes('fetch('), false);
  assert.equal(source.includes('tools/list'), false);
  assert.equal(source.includes('MIROMIRO_API_KEY') || source.includes('CUSTOMJS_NEW'), false);
  assert.equal(providerDefinition('customjs-mcp')?.allowedRemoteNames, undefined);
  assert.equal(providerDefinition('customjs-mcp')?.endpoint, 'https://mcp.customjs.space/customjs/mcp');
  assert.equal(CUSTOMJS_PLAN.requestsPerDay, 500);
  assert.equal(CUSTOMJS_PLAN.hostedPages, 40);
  assert.deepEqual(customJsFollowsMiroMiro(), []);
  for (const name of ['customjs_delete_html_page', 'customjs_run_code', 'customjs_help', ...CUSTOMJS_NOT_EXTRACTION]) {
    assert.equal(CUSTOMJS_EXTRACTION_BASE.includes(name as typeof CUSTOMJS_EXTRACTION_BASE[number]), false);
  }
});

test('one asked shape is one MCP call, and the key is not in it', async () => {
  resetCustomJsBudget();
  let listed = false;
  const client = { async callTool(call: { name: string; arguments: Record<string, unknown> }) { assert.equal(JSON.stringify(call).includes('secret-customjs'), false); return { name: call.name, arguments: call.arguments }; }, listTools() { listed = true; return []; } };
  const result = await callCustomJsExtraction({ agentId: 'a8', name: 'customjs_screenshot', args: page }, client);
  assert.equal(result.call.method, 'tools/call');
  assert.equal(result.call.params.name, 'customjs_screenshot');
  assert.equal(listed, false);
  assert.equal(customJsBudget().used, 1);
  await assert.rejects(callCustomJsExtraction({ agentId: 'a7', name: 'customjs_screenshot', args: page }, client), { status: 403 });
  assert.throws(() => prepareCustomJsExtraction({ name: 'forms' }), (error: unknown) => error instanceof RuntimeFailure && error.status === 409);
  assert.equal(customJsBudget().used, 1);
});

test('extraction stays under the daily limit, and a live limit wins', () => {
  resetCustomJsBudget();
  noteCustomJsResponse({ body: { limit: 3 } });
  prepareCustomJsExtraction({ name: 'customjs_html_to_pdf', args: { html: '<p>One</p>' } });
  prepareCustomJsExtraction({ name: 'customjs_markdown_to_pdf', args: { markdown: 'Two' } });
  assert.throws(() => prepareCustomJsExtraction({ name: 'customjs_scrape_html', args: page }), { status: 429 });
  assert.equal(customJsBudget().used, 2);
  resetCustomJsBudget();
  for (let index = 0; index < 499; index += 1) prepareCustomJsExtraction({ name: 'customjs_screenshot', args: page });
  assert.throws(() => prepareCustomJsExtraction({ name: 'customjs_screenshot', args: page }), { status: 429 });
});

test('hosting stops at 40 pages and an update does not add one', () => {
  resetCustomJsBudget();
  const pages = Array.from({ length: 40 }, (_, index) => ({ name: `page-${index}` }));
  noteCustomJsResponse({ body: { pages } });
  assert.throws(() => prepareCustomJsExtraction({ name: 'customjs_host_html_page', args: { name: 'page-40', htmlContent: '<p>New</p>' }, approved: true }), { status: 402 });
  const updated = prepareCustomJsExtraction({ name: 'customjs_host_html_page', args: { name: 'page-0', htmlContent: '<p>Same</p>' }, approved: true });
  assert.equal(updated.params.arguments.name, 'page-0');
  assert.equal(customJsBudget().hostedPages, 40);
  assert.equal(customJsBudget().used, 0);
  assert.throws(() => prepareCustomJsExtraction({ name: 'customjs_host_html_page', args: { name: 'page-0', htmlContent: '<p>Same</p>' } }), { status: 403 });
  assert.throws(() => prepareCustomJsExtraction({ name: 'customjs_run_code', args: { code: 'return 1' } }), { status: 409 });
  const code = prepareCustomJsExtraction({ name: 'customjs_run_code', args: { code: 'return 1' }, asked: true, approved: true });
  assert.equal(code.params.name, 'customjs_run_code');
  assert.equal(customJsBudget().used, 0);
});
