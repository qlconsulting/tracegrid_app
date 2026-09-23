import type { ApiBinding, JsonObject } from './runtime/contracts';
import { siteBeaconTools } from './sitebeacon-contracts';
export const WORKER_URL = 'https://strats-sight.netlify.app/api/tracegrid-tools';
export const WORKER_PROTOCOL = 'tracegrid-tools-v1';
export const providerIds = ['miromiro-mcp', 'paperguide-mcp', 'paperguide-api', 'rtrvr-mcp', 'rtrvr-api', 'notte-mcp', 'narrateai-mcp', 'sitebeacon-api', 'creator-insights-mcp'] as const;
export type ProviderId = typeof providerIds[number];
export type ProviderDefinition = { id: ProviderId; name: string; kind: 'mcp' | 'api'; endpoint: string; credentialKey: string | null; docs: string; description: string; agentIds: string[] };
export const PROVIDERS: ProviderDefinition[] = [
  { id: 'miromiro-mcp', name: 'MiroMiro MCP', kind: 'mcp', endpoint: 'https://miromiro.app/mcp', credentialKey: 'MIRO_MIRO_API_KEY', docs: 'https://miromiro.app/api/mcp', description: 'Public-page code, design tokens, fonts and media. Extraction uses provider credits.', agentIds: ['a8', 'a10'] },
  { id: 'paperguide-mcp', name: 'Paperguide MCP', kind: 'mcp', endpoint: 'https://mcp.paperguide.ai/mcp', credentialKey: null, docs: 'https://helpcenter.paperguide.ai/mcp/connect-and-manage', description: 'Requires a Paperguide OAuth access token. Its REST API key is a separate credential.', agentIds: ['a7', 'a6'] },
  { id: 'paperguide-api', name: 'Paperguide API', kind: 'api', endpoint: 'https://api.paperguide.ai', credentialKey: 'PAPERGUIDE_API_KEY', docs: 'https://helpcenter.paperguide.ai/api', description: 'Academic search and account usage through the documented REST API.', agentIds: ['a7', 'a6'] },
  { id: 'rtrvr-mcp', name: 'rtrvr MCP', kind: 'mcp', endpoint: 'https://mcp.rtrvr.ai/', credentialKey: 'RTRVR_API_KEY', docs: 'https://rtrvr.ai/mcp', description: 'Browser, cloud, device and skill tools. Browser control requires a subscription; task calls may use credits.', agentIds: ['a3'] },
  { id: 'rtrvr-api', name: 'rtrvr Agent API', kind: 'api', endpoint: 'https://api.rtrvr.ai', credentialKey: 'RTRVR_API_KEY', docs: 'https://rtrvr.ai/docs/agent', description: 'Explicitly approved agent tasks. May act in browser sessions and uses provider credits.', agentIds: ['a3'] },
  { id: 'notte-mcp', name: 'Notte MCP', kind: 'mcp', endpoint: 'https://api.notte.cc/mcp/', credentialKey: 'NOTTE_API_KEY', docs: 'https://github.com/nottelabs/notte-skills', description: 'Cloud browser sessions and automation. Notte skills are installed for the coding assistant; agent tool access requires explicit permissions.', agentIds: ['a3', 'a8'] },
  { id: 'narrateai-mcp', name: 'NarrateAI MCP', kind: 'mcp', endpoint: 'https://mcp.narrateai.app/mcp', credentialKey: 'NARRATE_AI_API_KEY', docs: 'https://api.narrateai.app/mcp', description: 'Hosted MCP for narration, transcription, translation and media jobs. Uses the Netlify key through the provider’s x-api-key header.', agentIds: ['a8', 'a12'] },
  { id: 'sitebeacon-api', name: 'SiteBeacon API', kind: 'api', endpoint: 'https://sitebeacon.ai', credentialKey: 'SITE_BEACON_API_KEY', docs: 'https://sitebeacon.ai/developers', description: 'Lead search, stored results, CRM and outreach drafts. Search: 2 credits; analysis: 1; AI visibility: 3. Account checks and stored reads are free. The 3-minute website audit needs a longer-running worker and is unavailable.', agentIds: ['a5', 'a7'] },
  { id: 'creator-insights-mcp', name: 'Creator Insights MCP', kind: 'mcp', endpoint: 'https://api.creatorinsights.in/mcp', credentialKey: 'CREATOR_INSIGHTS_API_KEY', docs: 'https://creatorinsights.in/product/mcp', description: 'Creator and social intelligence through the supplied MCP API endpoint. Tools and schemas appear after authenticated discovery.', agentIds: ['a4', 'a7', 'a12'] },
];
export function providerDefinition(id: string) { return PROVIDERS.find(item => item.id === id); }
export type ApiTool = { remoteName: string; title: string; inputSchema: JsonObject; effect: 'read' | 'write' | 'unknown'; approvedForHarmlessTest: boolean; available?: boolean; api: ApiBinding };
export function providerApiTools(id: string): ApiTool[] {
  if (id === 'sitebeacon-api') return siteBeaconTools();
  if (id === 'paperguide-api') return [
    { remoteName: 'usage', title: 'Paperguide account usage', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, effect: 'read', approvedForHarmlessTest: true, api: { method: 'GET', path: '/v1/usage', queryKeys: [], sendJsonBody: false } },
    { remoteName: 'search', title: 'Search academic publications', inputSchema: { type: 'object', properties: { query: { type: 'string', minLength: 1, maxLength: 4000 }, source: { type: 'string', enum: ['arxiv', 'pubmed', 'semantic_scholar'] }, field_of_study: { type: 'string', enum: ['computer_science', 'medicine', 'biology', 'physics', 'chemistry', 'mathematics', 'engineering', 'economics', 'psychology', 'environmental_science'] }, year: { type: 'integer' }, limit: { type: 'integer', minimum: 1, maximum: 50 } }, required: ['query'], additionalProperties: false }, effect: 'read', approvedForHarmlessTest: false, api: { method: 'GET', path: '/v1/search', queryKeys: ['query', 'source', 'field_of_study', 'year', 'limit'], sendJsonBody: false } },
  ];
  if (id === 'rtrvr-api') return [{ remoteName: 'agent', title: 'Run an approved rtrvr agent task', inputSchema: { type: 'object', properties: { input: { type: 'string', minLength: 1, maxLength: 8000 }, urls: { type: 'array', maxItems: 10, items: { type: 'string', format: 'uri', maxLength: 2000 } } }, required: ['input'], additionalProperties: false }, effect: 'unknown', approvedForHarmlessTest: false, api: { method: 'POST', path: '/agent', queryKeys: [], sendJsonBody: true } }];
  return [];
}
