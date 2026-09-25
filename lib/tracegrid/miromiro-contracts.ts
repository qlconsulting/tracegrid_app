import type { ApiTool } from './provider-catalog';
import type { JsonObject } from './runtime/contracts';

const url: JsonObject = { type: 'string', minLength: 1, maxLength: 2000 };
const fields: JsonObject = { type: 'string', minLength: 1, maxLength: 200 };
const flag = { type: 'boolean' };
const screenshot = { type: 'string', enum: ['true', 'full', 'false'] };
const shared = { fields, render: flag, fresh: flag, screenshot };

function tool(remoteName: string, title: string, properties: JsonObject): ApiTool {
  return {
    remoteName, title, effect: 'unknown', approvedForHarmlessTest: false,
    inputSchema: { type: 'object', properties: { url, ...properties }, required: ['url'], additionalProperties: false },
    api: { method: 'GET', path: `/api/v1/${remoteName}`, queryKeys: ['url', ...Object.keys(properties)], sendJsonBody: false },
  };
}

/** Reviewed GET contracts from the supplied MiroMiro API pages. Each spends credits, so none is a connection probe. */
export function miromiroTools(): ApiTool[] {
  return [
    tool('code', 'Rebuild one page section as code · 25 credits', {
      framework: { type: 'string', enum: ['tailwind', 'html', 'jsx', 'vue'] },
      section: { type: 'string', enum: ['hero', 'header', 'footer', 'pricing', 'features', 'testimonials', 'faq', 'cta'] },
      selector: { type: 'string', minLength: 1, maxLength: 500 },
      name: { type: 'string', minLength: 1, maxLength: 80 },
      theme: { type: 'string', enum: ['light', 'dark'] },
      ...shared,
    }),
    tool('brand', 'Read brand colors, logo, and social profiles · 15 credits', shared),
    tool('extract', 'Extract the design-token system · 10 credits', { format: { type: 'string', enum: ['json', 'css', 'tailwind', 'dtcg'] }, ...shared }),
    tool('images', 'List images declared on a page · 1 credit', shared),
    tool('svg', 'Extract inline and external SVGs · 1 credit', shared),
    tool('fonts', 'List font files a page loads · 5 credits', shared),
    tool('videos', 'List videos declared on a page · 1 credit', shared),
    tool('audio', 'List audio files declared on a page · 1 credit', shared),
    tool('lottie', 'List Lottie animations declared on a page · 3 credits', shared),
  ];
}
