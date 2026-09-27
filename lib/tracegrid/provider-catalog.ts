import { RuntimeFailure, type ApiBinding, type JsonObject } from './runtime/contracts';
import { rivalAdsTools } from './rival-ads-contracts';
import { customJsPageTools, customJsTools } from './customjs-contracts';
import { siteBeaconTools } from './sitebeacon-contracts';
import { miromiroTools } from './miromiro-contracts';
import { viralSkyTools } from './viralsky-contracts';
import { providerAppToolBlocked } from './result-access';
export const WORKER_URL = 'https://strats-sight.netlify.app/api/tracegrid-tools';
export const WORKER_PROTOCOL = 'tracegrid-tools-v1';
export const providerIds = ['miromiro-mcp', 'miromiro-api', 'paperguide-mcp', 'paperguide-api', 'rtrvr-mcp', 'rtrvr-api', 'notte-mcp', 'narrateai-mcp', 'sitebeacon-api', 'creator-insights-mcp', 'search1api-mcp', 'rival-ads-mcp', 'rival-ads-api', 'anytospeech-mcp', 'tracetify-mcp', 'localtry-mcp', 'customjs-api', 'customjs-pages', 'customjs-mcp', 'fuse-mcp', 'pressranger-mcp', 'chooseflow-mcp', 'toughtongue-mcp', 'blitzreels-mcp', 'viralsky-mcp', 'viralsky-api', 'opsbliss-mcp', 'scrapecreators-mcp', 'pixeldrive-mcp'] as const;
export type ProviderId = typeof providerIds[number];
export type ProviderDefinition = { id: ProviderId; name: string; kind: 'mcp' | 'api'; endpoint: string; credentialKey: string | null; credentialAliases?: readonly string[]; docs: string; description: string; agentIds: string[]; setupNote?: string; checkLabel?: string; allowedRemoteNames?: readonly string[] };
export const PROVIDERS: ProviderDefinition[] = [
  { id: 'pixeldrive-mcp', name: 'PixelDrive MCP', kind: 'mcp', endpoint: 'https://pixeldrive.pro/mcp', credentialKey: 'PIXEL_DRIVE_API_KEY', docs: 'https://pixeldrive.pro/docs/mcp', description: 'Templates, image assets and rendering through the documented Streamable HTTP server. Uses the app-granted Bearer token. Rendering and template changes require authorized tasks; adding this option does not connect it.', agentIds: ['a8', 'a12'] },
  { id: 'miromiro-mcp', name: 'MiroMiro MCP', kind: 'mcp', endpoint: 'https://miromiro.app/mcp', credentialKey: 'MIRO_MIRO_API_KEY', docs: 'https://miromiro.app/api/mcp', description: 'Public-page code, design tokens, fonts and media. Extraction uses provider credits.', agentIds: ['a8', 'a10'] },
  { id: 'miromiro-api', name: 'MiroMiro API', kind: 'api', endpoint: 'https://miromiro.app', credentialKey: 'MIRO_MIRO_API_KEY', docs: 'https://miromiro.app/api/mcp', description: 'Reviewed GET extraction calls for code, brand, tokens, images, SVG, fonts, video, audio, and Lottie. Each call spends credits and needs an approved task.', agentIds: ['a8', 'a10'] },
  { id: 'paperguide-mcp', name: 'Paperguide MCP', kind: 'mcp', endpoint: 'https://mcp.paperguide.ai/mcp', credentialKey: null, docs: 'https://helpcenter.paperguide.ai/mcp/connect-and-manage', description: 'Requires a Paperguide OAuth access token. Its REST API key is a separate credential.', agentIds: ['a7', 'a6'] },
  { id: 'paperguide-api', name: 'Paperguide API', kind: 'api', endpoint: 'https://api.paperguide.ai', credentialKey: 'PAPERGUIDE_API_KEY', docs: 'https://helpcenter.paperguide.ai/api', description: 'Academic search and account usage through the documented REST API. TraceGrid connects directly using its granted PAPER_GUIDE_API_KEY as x-api-key. The Paperguide MCP connection keeps its own OAuth token.', agentIds: ['a7', 'a6'] },
  { id: 'rtrvr-mcp', name: 'rtrvr MCP', kind: 'mcp', endpoint: 'https://mcp.rtrvr.ai/', credentialKey: 'RTRVR_API_KEY', docs: 'https://rtrvr.ai/mcp', description: 'Primary web collector. MCP and HTTP share https://mcp.rtrvr.ai/. TraceGrid uses Bearer auth and JSON-RPC discovery. Account checks call get_current_credits. Signed-in Chrome tools, schedules, triggers, and enrichment stay undispatched until a task is approved.', agentIds: ['a3'] },
  { id: 'rtrvr-api', name: 'rtrvr Agent API', kind: 'api', endpoint: 'https://api.rtrvr.ai', credentialKey: 'RTRVR_API_KEY', docs: 'https://rtrvr.ai/docs/agent', description: 'Explicitly approved agent tasks. May act in browser sessions and uses provider credits. Tool mode stays off, so a task cannot call the account’s other MCP servers, custom tools, or sheets.', agentIds: ['a3'] },
  { id: 'notte-mcp', name: 'Notte MCP', kind: 'mcp', endpoint: 'https://api.notte.cc/mcp/', credentialKey: 'NOTTE_API_KEY', docs: 'https://github.com/nottelabs/notte-skills', description: 'Backup web collector after rtrvr fails, and the reader for a proxy or a page that is hard to navigate. Cloud browser sessions at the supplied MCP URL. The app sends Authorization: Bearer from its NOTTE_API_KEY grant. Tools appear after discovery. A call by an agent records the grant unless that agent’s permission was revoked.', agentIds: ['a3', 'a8'] },
  { id: 'narrateai-mcp', name: 'NarrateAI MCP', kind: 'mcp', endpoint: 'https://mcp.narrateai.app/mcp', credentialKey: 'NARRATE_AI_API_KEY', docs: 'https://api.narrateai.app/mcp', description: 'Hosted MCP for narration, transcription, translation and media jobs. Connects directly using the app-granted NARRATE_AI_API_KEY in the provider’s x-api-key header.', agentIds: ['a8', 'a12'] },
  { id: 'sitebeacon-api', name: 'SiteBeacon API', kind: 'api', endpoint: 'https://sitebeacon.ai', credentialKey: 'SITE_BEACON_API_KEY', credentialAliases: ['SITEBEACON_API_KEY'], docs: 'https://sitebeacon.ai/developers', description: 'Lead search, stored results, CRM and outreach drafts from the reviewed SiteBeacon REST API. The local npx package is not spawned. Search: 2 credits; analysis: 1; AI visibility: 3. Account checks and stored reads are free. The 3-minute website audit needs a longer-running worker and is unavailable.', agentIds: ['a5', 'a7'] },
  { id: 'creator-insights-mcp', name: 'Creator Insights MCP', kind: 'mcp', endpoint: 'https://api.creatorinsights.in/mcp', credentialKey: 'CREATOR_INSIGHTS_API_KEY', docs: 'https://creatorinsights.in/product/mcp', description: 'Hosted MCP at the canonical API endpoint. TraceGrid connects directly using its granted CREATOR_INSIGHTS_API_KEY as Authorization: Bearer. The stdio package radix-creator-insights-mcp is not published and is not spawned here. Tools appear after authenticated discovery.', agentIds: ['a4', 'a7', 'a12'] },
  { id: 'search1api-mcp', name: 'Search1API MCP', kind: 'mcp', endpoint: 'https://mcp.search1api.com/mcp', credentialKey: 'SEARCH1API_KEY', docs: 'https://mcp.search1api.com/mcp', description: 'Hosted web search, news, page reads, sitemaps, and trends. TraceGrid connects directly using its granted SEARCH_ONE_API_KEY as Authorization: Bearer. Tools appear after discovery.', agentIds: ['a7'] },
  { id: 'rival-ads-mcp', name: 'Rival Ads MCP', kind: 'mcp', endpoint: 'https://www.rivalads.io/api/mcp', credentialKey: 'RIVAL_ADS_API_KEY', docs: 'https://www.rivalads.io/api/mcp', description: 'Competitor monitors, projects, ad movement, and swipe files. The app sends Authorization: Bearer from its RIVAL_ADDS_API_KEY grant. Tools appear after discovery.', agentIds: ['a7'] },
  { id: 'rival-ads-api', name: 'Rival Ads API', kind: 'api', endpoint: 'https://www.rivalads.io', credentialKey: 'RIVAL_ADS_API_KEY', docs: 'https://www.rivalads.io/api/openapi.json', description: 'Versioned REST API for the same workspace. The workspace read is the connection check. Writes require an approved task. Sync returns a job to poll.', agentIds: ['a7'] },
  { id: 'anytospeech-mcp', name: 'AnyToSpeech MCP', kind: 'mcp', endpoint: 'https://anytospeech.com/api/mcp', credentialKey: 'ANYTOSPEECH_API_KEY', docs: 'https://anytospeech.com/mcp', description: 'Hosted speech, transcription, and translation. Connects directly using the app-granted ANY_TO_SPEECH_API_KEY as Authorization: Bearer. Tools appear after discovery. Generation uses account credits.', agentIds: ['a8', 'a12'] },
  { id: 'tracetify-mcp', name: 'Tracetify MCP', kind: 'mcp', endpoint: 'https://tracetify.com/api/mcp', credentialKey: 'TRACETIFY_API_KEY', docs: 'https://tracetify.com/mcp', description: 'Growth reports, Search Console, audits, and SEO research. The app sends Authorization: Bearer from its TRACETIFY_API_KEY grant. The npx package is not spawned. Reading reports is free. Traces, unlocks, audits, and research spend credits and need an approved task.', agentIds: ['a7'] },
  { id: 'localtry-mcp', name: 'LocalTry MCP', kind: 'mcp', endpoint: 'https://mcp.localtry.com/mcp', credentialKey: null, docs: 'https://github.com/philly88r/localtry-mcp', description: 'Public social and web research through LocalTry run_social_research. TraceGrid keeps only that tool. The workspace comes from the OAuth token. The search is saved in that workspace, so it needs an approved task. CRM, workflow, and customization tools are not registered.', agentIds: ['a4', 'a7', 'a12'], setupNote: 'Add a LocalTry OAuth access token using Configure Connection. Sign in at LocalTry and approve one workspace. There is no API key for this server.', allowedRemoteNames: ['run_social_research'] },
  { id: 'customjs-api', name: 'CustomJS API', kind: 'api', endpoint: 'https://e.customjs.io', credentialKey: 'CUSTOMJS_API_KEY', docs: 'https://www.customjs.space/integration/native-api/documentation/', description: 'HTML and Markdown to PDF, screenshots, the documented browser scraper, inline JavaScript, and saved functions. Inline code uses POST /__js1- and a saved function uses an alphanumeric script ID. The scraper takes either a goal or exact browser commands. TraceGrid connects directly using its granted CUSTOM_JS_API_KEY as x-api-key. The key is not placed in the URL. There is no free probe on this host, so Test connection does not call it. Each call needs an approved task.', agentIds: ['a3', 'a8'] },
  { id: 'customjs-pages', name: 'CustomJS HTML pages', kind: 'api', endpoint: 'https://api.app.customjs.io', credentialKey: 'CUSTOMJS_API_KEY', docs: 'https://www.customjs.space/integration/native-api/html-pages/', description: 'List, host, and replace HTML pages at api.app.customjs.io. TraceGrid connects directly using its granted CUSTOM_JS_API_KEY as x-api-key. Listing pages is the connection check. Uploads and replacements need an approved task. Publishing again lists pages, matches the name, then updates or creates. There is no upsert route.', agentIds: ['a8'] },
  { id: 'customjs-mcp', name: 'CustomJS MCP', kind: 'mcp', endpoint: 'https://mcp.customjs.space/customjs/mcp', credentialKey: 'CUSTOMJS_API_KEY', docs: 'https://mcp.customjs.space/customjs/mcp', description: 'Remote MCP for PDFs, screenshots, scraping, and JavaScript. TraceGrid connects directly using its granted CUSTOM_JS_API_KEY as x-api-key. The key is not placed in the URL. Tools appear after discovery and are not pre-registered.', agentIds: ['a3', 'a8'] },
  { id: 'fuse-mcp', name: 'Fuse MCP', kind: 'mcp', endpoint: 'https://mcp.tryfuse.ai', credentialKey: null, docs: 'https://docs.fuseai.com/mcp/connect', description: 'Fuse prospecting, lists, campaigns, inbox, signal agents, research, and read-only analytics through one natural-language request per tool. Sign in with Fuse OAuth. There is no API key. Tools appear after that sign-in. Campaigns stay drafts until a request explicitly launches them. Deep Research start and status return immediately; a run itself takes minutes.', agentIds: ['a4', 'a5', 'a7', 'a12'], setupNote: 'Add a Fuse OAuth access token using Configure Connection. Sign in at Fuse and approve mcp:tools. There is no API key for this server.', allowedRemoteNames: ['prospect_search', 'prospect_lists', 'campaigns', 'inbox', 'agents', 'smart_actions', 'analytics', 'website_intent', 'power_dialer', 'research', 'settings', 'integrations', 'deep_research_start', 'deep_research_status'] },
  { id: 'pressranger-mcp', name: 'Press Ranger MCP', kind: 'mcp', endpoint: 'https://pressranger.com/mcp', credentialKey: null, docs: 'https://pressranger.com/docs/changelog/whats-new', description: 'Journalist-database search for the authorized Press Ranger account. TraceGrid keeps only that search. Saving a shortlist, companies, drafts, publishing, and distribution reports are not registered. Email reveals use export credits, so the search needs an approved task. Generate an access token under Settings → Integrations.', agentIds: ['a5', 'a7'], setupNote: 'Add a Press Ranger access token using Configure Connection. Generate it under Settings → Integrations. Send it as Authorization: Bearer. There is no API key for this server.' },
  { id: 'chooseflow-mcp', name: 'Flow MCP', kind: 'mcp', endpoint: 'https://api.chooseflow.ai/mcp', credentialKey: 'CHOOSE_FLOW_API_KEY', docs: 'https://www.chooseflow.ai/', description: 'Connects directly with the app-granted CHOOSE_FLOW_API_KEY as Authorization: Bearer. LinkedIn operations appear through discovery. Messages and account changes need explicit task approval.', agentIds: ['a4', 'a7'] },
  { id: 'toughtongue-mcp', name: 'Tough Tongue MCP', kind: 'mcp', endpoint: 'https://api.toughtongueai.com/api/public/mcp', credentialKey: 'TOUGH_TOUNGE_API_KEY', docs: 'https://github.com/tough-tongue/toughtongue-skills', description: 'Connects directly with the app-granted TOUGH_TOUNGE_API_KEY as a Bearer PAT. Voice scenarios, sessions, evaluations and analytics appear through discovery. Calls, meetings and account changes require explicit task approval.', agentIds: ['a8', 'a12'] },
  { id: 'blitzreels-mcp', name: 'BlitzReels MCP', kind: 'mcp', endpoint: 'https://blitzreels.com/api/mcp', credentialKey: null, docs: 'https://blitzreels.com/mcp', description: 'Hosted MCP for BlitzReels video projects, media, timelines, captions, generation, and exports. Add an OAuth access token in Configure Connection. There is no API key. Tools appear after that token is saved. Writes, deletes, generation, and exports need an approved task.', agentIds: ['a8', 'a12'], setupNote: 'Add a BlitzReels OAuth access token using Configure Connection. Sign in at BlitzReels and approve the workspace. There is no API key for this server.' },
  { id: 'viralsky-mcp', name: 'ViralSky MCP', kind: 'mcp', endpoint: 'https://viralsky.ai/api/mcp', credentialKey: 'VIRALSKY_API_KEY', docs: 'https://viralsky.ai/docs/api.md', description: 'Threads, ideas, news, and images for the authorized ViralSky account. TraceGrid keeps the five documented tools. Reading credits is free. Generation spends plan credits and needs an approved task.', agentIds: ['a8', 'a12'], setupNote: 'Add a ViralSky API key using Configure Connection. TraceGrid sends it as Authorization: Bearer and does not put the key in the URL. The local npx package is not spawned.', allowedRemoteNames: ['generate_thread', 'generate_ideas', 'generate_news', 'generate_image', 'get_credits'] },
  { id: 'viralsky-api', name: 'ViralSky API', kind: 'api', endpoint: 'https://viralsky.ai', credentialKey: 'VIRALSKY_API_KEY', docs: 'https://viralsky.ai/docs/api.md', description: 'Reviewed ViralSky REST calls for credits, threads, ideas, news, and images. Credit reads are free. Generation spends plan credits and needs an approved task.', agentIds: ['a8', 'a12'] },
  { id: 'opsbliss-mcp', name: 'OpsBliss MCP', kind: 'mcp', endpoint: 'https://app.opsbliss.com/mcp', credentialKey: null, docs: 'https://opsbliss.com/mcp', description: 'Hosted OpsBliss workspace tools. TraceGrid uses an OAuth access token from Configure Connection. No API key is stored. Tools appear after an authorized connection check. Writes and unknown-effect actions need an approved task.', agentIds: ['a7', 'a12'], setupNote: 'Add an OpsBliss OAuth access token using Configure Connection. Sign in through OpsBliss and approve access. There is no API key for this server.' },
  { id: 'scrapecreators-mcp', name: 'ScrapeCreators MCP', kind: 'mcp', endpoint: 'https://api.scrapecreators.com/mcp', credentialKey: 'SCRAPE_CREATORS_API_KEY', docs: 'https://scrapecreators.com', description: 'Hosted social and creator collection. TraceGrid connects directly using its granted SCRAPE_CREATORS_API_KEY as x-api-key. The key is not placed in the URL. Tools appear after discovery and are not pre-registered.', agentIds: ['a3', 'a4'] },
];
/** Legacy envelope aliases retained for the worker snapshot; runtime uses DIRECT_PROVIDER_SECRETS. */
export const TEABLE_WORKER_SECRETS: Partial<Record<ProviderId, string>> = {
  'paperguide-api': 'PAPER_GUIDE_API_KEY',
  'creator-insights-mcp': 'CREATOR_INSIGHTS_API_KEY',
  'search1api-mcp': 'SEARCH_ONE_API_KEY',
  'customjs-api': 'CUSTOM_JS_API_KEY',
  'customjs-pages': 'CUSTOM_JS_API_KEY',
  'customjs-mcp': 'CUSTOM_JS_API_KEY',
};
/** Reviewed aliases verified against this app's grants. Revocation fails closed; it never falls back to another account on Netlify. */
export const DIRECT_PROVIDER_SECRETS: Partial<Record<ProviderId, string>> = {
  ...TEABLE_WORKER_SECRETS,
  'miromiro-mcp': 'MIRO_MIRO_API_KEY',
  'miromiro-api': 'MIRO_MIRO_API_KEY',
  'rtrvr-mcp': 'RTRVR_API_KEY',
  'rtrvr-api': 'RTRVR_API_KEY',
  'notte-mcp': 'NOTTE_API_KEY',
  'sitebeacon-api': 'SIGHT_BEACON_API_KEY',
  'rival-ads-mcp': 'RIVAL_ADDS_API_KEY',
  'rival-ads-api': 'RIVAL_ADDS_API_KEY',
  'tracetify-mcp': 'TRACETIFY_API_KEY',
  'viralsky-mcp': 'VIRALSKY_API_KEY',
  'viralsky-api': 'VIRALSKY_API_KEY',
  'pixeldrive-mcp': 'PIXEL_DRIVE_API_KEY',
  'narrateai-mcp': 'NARRATE_AI_API_KEY',
  'anytospeech-mcp': 'ANY_TO_SPEECH_API_KEY',
  'chooseflow-mcp': 'CHOOSE_FLOW_API_KEY',
  'toughtongue-mcp': 'TOUGH_TOUNGE_API_KEY',
  'scrapecreators-mcp': 'SCRAPE_CREATORS_API_KEY',
};
export function directProviderAuth(providerId:string) {
  const alias=DIRECT_PROVIDER_SECRETS[providerId as ProviderId];
  return alias?{alias,header:providerId==='paperguide-api'||providerId==='narrateai-mcp'||providerId==='scrapecreators-mcp'||providerId.startsWith('customjs-')?'x-api-key':'Authorization'}:undefined;
}
export function providerDefinition(id: string) { return PROVIDERS.find(item => item.id === id); }
function pressRangerJournalistSearch(tool: { remoteName: string; title: string; detail?: string }) {
  const text = `${tool.remoteName} ${tool.title} ${tool.detail ?? ''}`.toLowerCase();
  const journalist = /journalist/.test(text);
  const search = /search|find|database|lookup/.test(text) || /list[_ -]?journalists?/.test(text);
  const unrelated = /compan|press release|publishing|distribution|\bdraft\b/.test(text);
  const saveOnly = /contact list|shortlist/.test(text) && !/search|find|database/.test(text);
  return journalist && search && !unrelated && !saveOnly;
}
/** Keep only the tools this integration is allowed to expose. A complete check must include every allowed name. */
export function selectProviderTools<T extends { remoteName: string; effect: 'read' | 'write' | 'unknown'; approvedForHarmlessTest: boolean; title: string; available?: boolean; detail?: string }>(providerId: string | undefined, tools: T[], requireComplete = false): Omit<T, 'detail'>[] {
  if (providerId === 'pressranger-mcp') {
    const search = tools.filter(pressRangerJournalistSearch);
    if (search.length !== 1) throw new RuntimeFailure('tool_unavailable', 'Press Ranger did not return a single journalist-database search. No other Press Ranger tool was registered.', 409);
    return search.map(tool => { const { detail: _detail, ...kept } = tool; return { ...kept, title: 'Search the journalist database', effect: 'unknown' as const, approvedForHarmlessTest: false }; });
  }
  const allowed = providerDefinition(providerId ?? '')?.allowedRemoteNames;
  const kept = allowed ? tools.filter(tool => allowed.includes(tool.remoteName)) : tools;
  if (allowed && requireComplete && allowed.some(name => !kept.some(tool => tool.remoteName === name))) throw new RuntimeFailure('tool_unavailable', 'LocalTry did not return run_social_research. No other LocalTry tool was registered.', 409);
  const fuseRead = new Set(['analytics', 'website_intent', 'power_dialer']);
  return kept.map(tool => {
    const { detail: _detail, ...rest } = tool;
    const blocked = providerAppToolBlocked(providerId, rest.remoteName, rest.title);
    const base = blocked ? { ...rest, available: false } : rest;
    if (providerId === 'localtry-mcp' && rest.remoteName === 'run_social_research') return { ...base, title: 'Run social research', effect: 'write' as const, approvedForHarmlessTest: false };
    if (providerId === 'fuse-mcp' && fuseRead.has(rest.remoteName)) return { ...base, effect: 'read' as const, approvedForHarmlessTest: false };
    if (providerId === 'viralsky-mcp' && rest.remoteName === 'get_credits') return { ...base, effect: 'read' as const, approvedForHarmlessTest: true };
    if (providerId === 'viralsky-mcp') return { ...base, effect: 'write' as const, approvedForHarmlessTest: false };
    return base;
  });
}

/** App and worker infrastructure. These names are not MCP or REST provider credentials. */
const PLATFORM_ENVIRONMENT_KEY = /^(TEABLE_|NEXT_|NODE_|VERCEL_|AWS_|NETLIFY_|TRACEGRID_|STRATSIGHT_|AXIOMFORGE_|AXIOM_FORGE_|MCP_TOKEN_VAULT_KEY$)/;

export function classifyNetlifyEnvironmentKeys(keys: readonly string[]) {
  const present = [...new Set(keys.filter(key => /^[A-Za-z_][A-Za-z0-9_]*$/.test(key)))].sort();
  const names = (provider: ProviderDefinition) => [provider.credentialKey, ...(provider.credentialAliases ?? [])].filter((name): name is string => Boolean(name));
  const providerIds = PROVIDERS.filter(provider => names(provider).some(name => present.includes(name))).map(provider => provider.id);
  const catalogKeys = new Set(PROVIDERS.flatMap(names));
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
  if (id === 'miromiro-api') return miromiroTools();
  if (id === 'viralsky-api') return viralSkyTools();
  if (id === 'rival-ads-api') return rivalAdsTools();
  if (id === 'paperguide-api') return [
    { remoteName: 'usage', title: 'Paperguide account usage', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, effect: 'read', approvedForHarmlessTest: true, api: { method: 'GET', path: '/v1/usage', queryKeys: [], sendJsonBody: false } },
    { remoteName: 'search', title: 'Search academic publications', inputSchema: { type: 'object', properties: { query: { type: 'string', minLength: 1, maxLength: 4000 }, source: { type: 'string', enum: ['arxiv', 'pubmed', 'semantic_scholar'] }, field_of_study: { type: 'string', enum: ['computer_science', 'medicine', 'biology', 'physics', 'chemistry', 'mathematics', 'engineering', 'economics', 'psychology', 'environmental_science'] }, year: { type: 'integer' }, limit: { type: 'integer', minimum: 1, maximum: 50 } }, required: ['query'], additionalProperties: false }, effect: 'read', approvedForHarmlessTest: false, api: { method: 'GET', path: '/v1/search', queryKeys: ['query', 'source', 'field_of_study', 'year', 'limit'], sendJsonBody: false } },
  ];
  if (id === 'rtrvr-api') return [{ remoteName: 'agent', title: 'Run an approved rtrvr agent task', inputSchema: { type: 'object', properties: { input: { type: 'string', minLength: 1, maxLength: 8000 }, urls: { type: 'array', maxItems: 10, items: { type: 'string', format: 'uri', maxLength: 2000 } } }, required: ['input'], additionalProperties: false }, effect: 'unknown', approvedForHarmlessTest: false, api: { method: 'POST', path: '/agent', queryKeys: [], sendJsonBody: true } }];
  return [];
}
