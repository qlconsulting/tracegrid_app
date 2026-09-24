import type { ApiTool } from './provider-catalog';
import type { JsonObject } from './runtime/contracts';

const text = (maxLength: number): JsonObject => ({ type: 'string', minLength: 1, maxLength });
const input = (properties: JsonObject, required: string[]): JsonObject => ({ type: 'object', properties: { input: { type: 'object', properties, required, additionalProperties: false } }, required: ['input'], additionalProperties: false });

function call(remoteName: string, title: string, path: string, schema: JsonObject, effect: ApiTool['effect']): ApiTool {
  return { remoteName, title, inputSchema: schema, effect, approvedForHarmlessTest: false, api: { method: 'POST', path, queryKeys: [], sendJsonBody: true } };
}

/** Reviewed POST and GET contracts from the CustomJS API index and the linked reference pages. */
export function customJsTools(): ApiTool[] {
  return [
    call('html-to-pdf', 'Convert HTML to PDF', '/html2pdf', input({
      html: text(12000),
      data: { type: 'object', additionalProperties: true },
      config: { type: 'object', properties: { pdfWidthMm: { type: 'number', minimum: 1, maximum: 1000 }, pdfHeightMm: { type: 'number', minimum: 1, maximum: 1000 } }, additionalProperties: false },
    }, ['html']), 'unknown'),
    call('markdown-to-pdf', 'Convert Markdown to PDF', '/markdown2pdf', input({ markdown: text(12000) }, ['markdown']), 'unknown'),
    call('screenshot', 'Capture a page as PNG', '/screenshot', input({
      url: { type: 'string', format: 'uri', maxLength: 2000 },
      commands: { type: 'array', maxItems: 10, items: { oneOf: [
        { type: 'object', properties: { action: { const: 'click' }, selector: text(300) }, required: ['action', 'selector'], additionalProperties: false },
        { type: 'object', properties: { action: { const: 'type' }, selector: text(300), value: text(500) }, required: ['action', 'selector', 'value'], additionalProperties: false },
        { type: 'object', properties: { action: { const: 'wait' }, value: { type: 'number', minimum: 0, maximum: 60000 } }, required: ['action', 'value'], additionalProperties: false },
        { type: 'object', properties: { action: { const: 'scroll' }, value: { type: 'number', minimum: 0, maximum: 100000 } }, required: ['action', 'value'], additionalProperties: false },
      ] } },
      box: { type: 'object', properties: { x: { type: 'number', minimum: 0, maximum: 20000 }, y: { type: 'number', minimum: 0, maximum: 20000 }, width: { type: 'number', exclusiveMinimum: 0, maximum: 20000 }, height: { type: 'number', exclusiveMinimum: 0, maximum: 20000 } }, required: ['x', 'y', 'width', 'height'], additionalProperties: false },
    }, ['url']), 'unknown'),
    call('scrape', 'Scrape a page with the documented browser agent', '/ai-scraper', input({
      goal: text(2000),
      maxSteps: { type: 'number', minimum: 1, maximum: 30 },
      output: { type: 'string', enum: ['ai_extract', 'text', 'html', 'markdown', 'screenshot'] },
      url: { type: 'string', format: 'uri', maxLength: 2000 },
    }, ['goal']), 'unknown'),
    call('run-javascript', 'Run reviewed JavaScript on CustomJS', '/__js1-', {
      type: 'object', properties: { code: text(8000), input: text(8000), returnBinary: { type: 'boolean' } }, required: ['code'], additionalProperties: false,
    }, 'unknown'),
  ];
}

export function customJsPageTools(): ApiTool[] {
  return [
    { remoteName: 'list-pages', title: 'List hosted HTML pages', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, effect: 'read', approvedForHarmlessTest: true, api: { method: 'GET', path: '/pages/api/page', queryKeys: [], sendJsonBody: false } },
    { remoteName: 'upload-page', title: 'Host an HTML page', inputSchema: { type: 'object', properties: { name: text(120), htmlContent: text(12000), slug: text(80) }, required: ['name', 'htmlContent'], additionalProperties: false }, effect: 'write', approvedForHarmlessTest: false, api: { method: 'POST', path: '/pages/page/upload-html', queryKeys: [], sendJsonBody: true } },
    { remoteName: 'update-page', title: 'Replace a hosted HTML page', inputSchema: { type: 'object', properties: { pageId: text(80), htmlContent: text(12000), name: text(120) }, required: ['pageId', 'htmlContent'], additionalProperties: false }, effect: 'write', approvedForHarmlessTest: false, api: { method: 'PUT', path: '/pages/api/page/id/{pageId}/update-html', queryKeys: [], sendJsonBody: true, pathKeys: ['pageId'] } },
  ];
}
