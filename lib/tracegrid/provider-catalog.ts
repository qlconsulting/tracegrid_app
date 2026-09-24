import { RuntimeFailure, type ApiBinding, type JsonObject } from './runtime/contracts';
import { rivalAdsTools } from './rival-ads-contracts';
import { customJsPageTools, customJsTools } from './customjs-contracts';
import { siteBeaconTools } from './sitebeacon-contracts';
import { ANYTHING_ENDPOINT, YORBY_PROVIDER_ID, YORBY_SETUP_NOTE, YORBY_TEAM_NAME } from './yorby-contract';
export const WORKER_URL = 'https://strats-sight.netlify.app/api/tracegrid-tools';
export const WORKER_PROTOCOL = 'tracegrid-tools-v1';
export const providerIds = ['miromiro-mcp', 'paperguide-mcp', 'paperguide-api', 'rtrvr-mcp', 'rtrvr-api', 'notte-mcp', 'narrateai-mcp', 'sitebeacon-api', 'creator-insights-mcp', 'anything-yorby-mcp', 'search1api-mcp', 'rival-ads-mcp', 'rival-ads-api', 'anytospeech-mcp', 'tracetify-mcp', 'localtry-mcp', 'customjs-api', 'customjs-pages'] as const;
export type ProviderId = typeof providerIds[number];
export type ProviderDefinition = { id: ProviderId; name: string; kind: 'mcp' | 'api'; endpoint: string; credentialKey: string | null; docs: string; description: string; agentIds: string[]; setupNote?: string; checkLabel?: string; allowedRemoteNames?: readonly string[] };
export const PROVIDERS: ProviderDefinition[] = [
  { id: YORBY_PROVIDER_ID, name: 'Anything API · Yorby Account Spy', kind: 'mcp', endpoint: ANYTHING_ENDPOINT, credentialKey: 'NOTTE_API_KEY', docs: 'https://anything.notte.cc/docs/mcp-server', description: `Mission-specific TikTok or Instagram creator tracking for the ${YORBY_TEAM_NAME} team. Username, platform, video count, refresh interval and verified team slug are required. Scheduling requires explicit task approval.`, agentIds: ['a4', 'a7'], setupNote: YORBY_SETUP_NOTE, checkLabel: 'Inspect function' },
  { id: 'miromiro-mcp', name: 'MiroMiro MCP', kind: 'mcp', endpoint: 'https://miromiro.app/mcp', credentialKey: 'MIRO_MIRO_API_KEY', docs: 'https://miromiro.app/api/mcp', description: 'Public-page code, design tokens, fonts and media. Extraction uses provider credits.', agentIds: ['a8', 'a10'] },
  { id: 'paperguide-mcp', name: 'Paperguide MCP', kind: 'mcp', endpoint: 'https://mcp.paperguide.ai/mcp', credentialKey: null, docs: 'https://helpcenter.paperguide.ai/mcp/connect-and-manage', description: 'Requires a Paperguide OAuth access token. Its REST API key is a separate credential.', agentIds: ['a7', 'a6'] },
  { id: 'paperguide-api', name: 'Paperguide API', kind: 'api', endpoint: 'https://api.paperguide.ai', credentialKey: 'PAPERGUIDE_API_KEY', docs: 'https://helpcenter.paperguide.ai/api', description: 'Academic search and account usage through the documented REST API.', agentIds: ['a7', 'a6'] },
  { id: 'rtrvr-mcp', name: 'rtrvr MCP', kind: 'mcp', endpoint: 'https://mcp.rtrvr.ai/', credentialKey: 'RTRVR_API_KEY', docs: 'https://rtrvr.ai/mcp', description: 'MCP and HTTP share https://mcp.rtrvr.ai/. TraceGrid uses Bearer auth and JSON-RPC discovery. Account checks call get_current_credits. Signed-in Chrome tools, schedules, triggers, and enrichment stay undispatched until a task is approved.', agentIds: ['a3'] },
  { id: 'rtrvr-api', name: 'rtrvr Agent API', kind: 'api', endpoint: 'https://api.rtrvr.ai', credentialKey: 'RTRVR_API_KEY', docs: 'https://rtrvr.ai/docs/agent', description: 'Explicitly approved agent tasks. May act in browser sessions and uses provider credits. Tool mode stays off, so a task cannot call the account’s other MCP servers, custom tools, or sheets.', agentIds: ['a3'] },
  { id: 'notte-mcp', name: 'Notte MCP', kind: 'mcp', endpoint: 'https://api.notte.cc/mcp/', credentialKey: 'NOTTE_API_KEY', docs: 'https://github.com/nottelabs/notte-skills', description: 'Cloud browser sessions at the supplied MCP URL. The worker sends Authorization: Bearer from NOTTE_API_KEY. Tools appear after discovery. A call by an agent records the grant unless that agent’s permission was revoked.', agentIds: ['a3', 'a8'] },
  { id: 'narrateai-mcp', name: 'NarrateAI MCP', kind: 'mcp', endpoint: 'https://mcp.narrateai.app/mcp', credentialKey: 'NARRATE_AI_API_KEY', docs: 'https://api.narrateai.app/mcp', description: 'Hosted MCP for narration, transcription, translation and media jobs. Uses the Netlify key through the provider’s x-api-key header.', agentIds: ['a8', 'a12'] },
  { id: 'sitebeacon-api', name: 'SiteBeacon API', kind: 'api', endpoint: 'https://sitebeacon.ai', credentialKey: 'SITE_BEACON_API_KEY', docs: 'https://sitebeacon.ai/developers', description: 'Lead search, stored results, CRM and outreach drafts. Search: 2 credits; analysis: 1; AI visibility: 3. Account checks and stored reads are free. The 3-minute website audit needs a longer-running worker and is unavailable.', agentIds: ['a5', 'a7'] },
  { id: 'creator-insights-mcp', name: 'Creator Insights MCP', kind: 'mcp', endpoint: 'https://api.creatorinsights.in/mcp', credentialKey: 'CREATOR_INSIGHTS_API_KEY', docs: 'https://creatorinsights.in/product/mcp', description: 'Hosted MCP at the canonical API endpoint. The stdio package radix-creator-insights-mcp is not published and is not spawned here. Tools appear after authenticated discovery.', agentIds: ['a4', 'a7', 'a12'] },
  { id: 'search1api-mcp', name: 'Search1API MCP', kind: 'mcp', endpoint: 'https://mcp.search1api.com/mcp', credentialKey: 'SEARCH1API_KEY', docs: 'https://mcp.search1api.com/mcp', description: 'Hosted web search, news, page reads, sitemaps, and trends. The worker sends Authorization: Bearer from SEARCH1API_KEY. Tools appear after discovery.', agentIds: ['a7'] },
  { id: 'rival-ads-mcp', name: 'Rival Ads MCP', kind: 'mcp', endpoint: 'https://www.rivalads.io/api/mcp', credentialKey: 'RIVAL_ADS_API_KEY', docs: 'https://www.rivalads.io/api/mcp', description: 'Competitor monitors, projects, ad movement, and swipe files. The worker sends Authorization: Bearer from RIVAL_ADS_API_KEY. Tools appear after discovery.', agentIds: ['a7'] },
  { id: 'rival-ads-api', name: 'Rival Ads API', kind: 'api', endpoint: 'https://www.rivalads.io', credentialKey: 'RIVAL_ADS_API_KEY', docs: 'https://www.rivalads.io/api/openapi.json', description: 'Versioned REST API for the same workspace. The workspace read is the connection check. Writes require an approved task. Sync returns a job to poll.', agentIds: ['a7'] },
  { id: 'anytospeech-mcp', name: 'AnyToSpeech MCP', kind: 'mcp', endpoint: 'https://anytospeech.com/api/mcp', credentialKey: 'ANYTOSPEECH_API_KEY', docs: 'https://anytospeech.com/mcp', description: 'Hosted speech, transcription, and translation. The worker sends Authorization: Bearer from ANYTOSPEECH_API_KEY. Tools appear after discovery. Generation uses account credits.', agentIds: ['a8', 'a12'] },
  { id: 'tracetify-mcp', name: 'Tracetify MCP', kind: 'mcp', endpoint: 'https://tracetify.com/api/mcp', credentialKey: 'TRACETIFY_API_KEY', docs: 'https://tracetify.com/mcp', description: 'Growth reports, Search Console, audits, and SEO research. The worker sends Authorization: Bearer from TRACETIFY_API_KEY. The npx package is not spawned. Reading reports is free. Traces, unlocks, audits, and research spend credits and need an approved task.', agentIds: ['a7'] },
  { id: 'localtry-mcp', name: 'LocalTry MCP', kind: 'mcp', endpoint: 'https://mcp.localtry.com/mcp', credentialKey: null, docs: 'https://github.com/philly88r/localtry-mcp', description: 'Public social and web research through LocalTry run_social_research. TraceGrid keeps only that tool. The workspace comes from the OAuth token. The search is saved in that workspace, so it needs an approved task. CRM, workflow, and customization tools are not registered.', agentIds: ['a4', 'a7', 'a12'], setupNote: 'Add a LocalTry OAuth access token using Configure Connection. Sign in at LocalTry and approve one workspace. There is no API key for this server.', allowedRemoteNames: ['run_social_research'] },
  { id: 'customjs-api', name: 'CustomJS API', kind: 'api', endpoint: 'https://e.customjs.io', credentialKey: 'CUSTOMJS_API_KEY', docs: 'https://www.customjs.space/integration/native-api/documentation/', description: 'HTML and Markdown to PDF, screenshots, the documented browser scraper, inline JavaScript, and saved functions. Inline code uses POST /__js1- and a saved function uses an alphanumeric script ID. The scraper takes either a goal or exact browser commands. The worker sends x-api-key from CUSTOMJS_API_KEY. The key is not placed in the URL. There is no free probe on this host, so Test connection does not call it. Each call needs an approved task.', agentIds: ['a3', 'a8'] },
  { id: 'customjs-pages', name: 'CustomJS HTML pages', kind: 'api', endpoint: 'https://api.app.customjs.io', credentialKey: 'CUSTOMJS_API_KEY', docs: 'https://www.customjs.space/integration/native-api/html-pages/', description: 'List, host, and replace HTML pages at api.app.customjs.io. The worker sends x-api-key from CUSTOMJS_API_KEY. Listing pages is the connection check. Uploads and replacements need an approved task. Publishing again lists pages, matches the name, then updates or creates. There is no upsert route.', agentIds: ['a8'] },
];
export function providerDefinition(id: string) { return PROVIDERS.find(item => item.id === id); }
/** Keep only the tools this integration is allowed to expose. A complete check must include every allowed name. */
export function selectProviderTools<T extends { remoteName: string; effect: 'read' | 'write' | 'unknown'; approvedForHarmlessTest: boolean; title: string }>(providerId: string | undefined, tools: T[], requireComplete = false): T[] {
  const allowed = providerDefinition(providerId ?? '')?.allowedRemoteNames;
  if (!allowed) return tools;
  const kept = tools.filter(tool => allowed.includes(tool.remoteName));
  if (requireComplete && allowed.some(name => !kept.some(tool => tool.remoteName === name))) throw new RuntimeFailure('tool_unavailable', 'LocalTry did not return run_social_research. No other LocalTry tool was registered.', 409);
  return kept.map(tool => providerId === 'localtry-mcp' && tool.remoteName === 'run_social_research' ? { ...tool, title: 'Run social research', effect: 'write' as const, approvedForHarmlessTest: false } : tool);
}

/** App and worker infrastructure. These names are not MCP or REST provider credentials. */
const PLATFORM_ENVIRONMENT_KEY = /^(TEABLE_|NEXT_|NODE_|VERCEL_|AWS_|NETLIFY_|TRACEGRID_|STRATSIGHT_|AXIOMFORGE_|AXIOM_FORGE_|MCP_TOKEN_VAULT_KEY$)/;

export function classifyNetlifyEnvironmentKeys(keys: readonly string[]) {
  const present = [...new Set(keys.filter(key => /^[A-Za-z_][A-Za-z0-9_]*$/.test(key)))].sort();
  const providerIds = PROVIDERS.filter(provider => provider.credentialKey && present.includes(provider.credentialKey)).map(provider => provider.id);
  const catalogKeys = new Set(PROVIDERS.flatMap(provider => provider.credentialKey ? [provider.credentialKey] : []));
  return {
    providerIds,
    unmapped: present.filter(key => !catalogKeys.has(key) && !PLATFORM_ENVIRONMENT_KEY.test(key)),
  };
}
export type ApiTool = { remoteName: string; title: string; inputSchema: JsonObject; effect: 'read' | 'write' | 'unknown'; approvedForHarmlessTest: boolean; available?: boolean; api: ApiBinding };
export function providerApiTools(id: string): ApiTool[] {
  if (id === 'customjs-api') return customJsTools();
  if (id === 'customjs-pages') return customJsPageTools();
  if (id === 'sitebeacon-api') return siteBeaconTools();
  if (id === 'rival-ads-api') return rivalAdsTools();
  if (id === 'paperguide-api') return [
    { remoteName: 'usage', title: 'Paperguide account usage', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, effect: 'read', approvedForHarmlessTest: true, api: { method: 'GET', path: '/v1/usage', queryKeys: [], sendJsonBody: false } },
    { remoteName: 'search', title: 'Search academic publications', inputSchema: { type: 'object', properties: { query: { type: 'string', minLength: 1, maxLength: 4000 }, source: { type: 'string', enum: ['arxiv', 'pubmed', 'semantic_scholar'] }, field_of_study: { type: 'string', enum: ['computer_science', 'medicine', 'biology', 'physics', 'chemistry', 'mathematics', 'engineering', 'economics', 'psychology', 'environmental_science'] }, year: { type: 'integer' }, limit: { type: 'integer', minimum: 1, maximum: 50 } }, required: ['query'], additionalProperties: false }, effect: 'read', approvedForHarmlessTest: false, api: { method: 'GET', path: '/v1/search', queryKeys: ['query', 'source', 'field_of_study', 'year', 'limit'], sendJsonBody: false } },
  ];
  if (id === 'rtrvr-api') return [{ remoteName: 'agent', title: 'Run an approved rtrvr agent task', inputSchema: { type: 'object', properties: { input: { type: 'string', minLength: 1, maxLength: 8000 }, urls: { type: 'array', maxItems: 10, items: { type: 'string', format: 'uri', maxLength: 2000 } } }, required: ['input'], additionalProperties: false }, effect: 'unknown', approvedForHarmlessTest: false, api: { method: 'POST', path: '/agent', queryKeys: [], sendJsonBody: true } }];
  return [];
}
