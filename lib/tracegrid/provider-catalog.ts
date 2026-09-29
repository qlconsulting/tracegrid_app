import { braveApiTools } from './brave-contracts';
import { researchApiTools } from './research-provider-contracts';
import { RuntimeFailure, type ApiBinding, type JsonObject } from './runtime/contracts';
import { rivalAdsTools } from './rival-ads-contracts';
import { customJsPageTools, customJsTools } from './customjs-contracts';
import { siteBeaconTools } from './sitebeacon-contracts';
import { miromiroTools } from './miromiro-contracts';
import { viralSkyTools } from './viralsky-contracts';
import { NATIVE_FACT_CHECK, nativeFactCheckTools } from './native-fact-check';
import { providerAppToolBlocked } from './result-access';
/** rtrvr's free account check runs on its MCP host. The Agent API has no call that spends nothing. */
export const RTRVR_CREDIT_CHECK_ENDPOINT = 'https://mcp.rtrvr.ai/';
export const providerIds = ['miromiro-mcp', 'miromiro-api', 'paperguide-mcp', 'paperguide-api', 'rtrvr-mcp', 'rtrvr-api', 'notte-mcp', 'narrateai-mcp', 'sitebeacon-api', 'creator-insights-mcp', 'search1api-mcp', 'rival-ads-mcp', 'rival-ads-api', 'anytospeech-mcp', 'tracetify-mcp', 'localtry-mcp', 'customjs-api', 'customjs-pages', 'customjs-mcp', 'fuse-mcp', 'pressranger-mcp', 'chooseflow-mcp', 'toughtongue-mcp', 'blitzreels-mcp', 'viralsky-mcp', 'viralsky-api', 'opsbliss-mcp', 'scrapecreators-mcp', 'pixeldrive-mcp', 'govinfo-mcp', 'legismcp', 'perplexity-mcp', 'exa-mcp', 'parallel-search-mcp', 'newsmcp', 'worldmonitor', 'worldbank-data360-mcp', 'newzai', 'crawlbase-mcp', 'apify-business-mcp', 'pearch-mcp', 'apollo-mcp', 'pubmed-mcp', 'openlibrary-metadata-mcp', 'equibles-mcp', 'fbi-crime-mcp', 'keenable-mcp', 'keenable-api', 'off-nadir-delta-mcp', 'arxiv-api', 'springer-meta-api', 'springer-openaccess-api', 'brave-search-api', 'fbi-cde-mcp', 'google-fact-check-api'] as const;
export type ProviderId = typeof providerIds[number];
/** blockedRemoteNames never register; a tools/call carrying a blockedArguments key is refused before dispatch. */
export type ProviderDefinition = { id: ProviderId; name: string; kind: 'mcp' | 'api'; endpoint: string; credentialKey: string | null; credentialAliases?: readonly string[]; docs: string; description: string; agentIds: string[]; setupNote?: string; checkLabel?: string; allowedRemoteNames?: readonly string[]; blockedRemoteNames?: readonly string[]; blockedArguments?: readonly string[] };
export const PROVIDERS: ProviderDefinition[] = [
  { id: 'fbi-cde-mcp', name: 'FBI Crime Data Explorer MCP', kind: 'mcp', endpoint: 'https://gateway.pipeworx.io/fbi-crime/mcp', credentialKey: null, docs: 'https://github.com/pipeworx-io/mcp-fbi-crime', description: 'Additional FBI Crime Data Explorer access through the Pipeworx gateway: agency records, national estimates and state or agency offense summaries. Public and keyless. Only the six reviewed crime-data tools are registered. This is separate from the existing OlyPort FBI Crime Data connection.', agentIds: ['a7', 'a9', 'a6'], allowedRemoteNames: ['list_agencies', 'get_agency', 'national_estimate', 'state_summary', 'agency_summary', 'list_offense_slugs'] },
  { id: 'google-fact-check-api', name: NATIVE_FACT_CHECK.title, kind: 'api', endpoint: 'https://factchecktools.googleapis.com', credentialKey: 'GOOGLE_FACT_CHECK_TOOLS_KEY', credentialAliases: ['GOOGLE_FACT_CHECK_API_KEY'], docs: 'https://developers.google.com/fact-check/tools/api/reference/rest/v1alpha1/claims/search', description: 'Search published fact-checks with claim text, claimant, publisher, source URL and rating. These are publisher assessments requiring mission validation. Uses the app-granted GOOGLE_FACT_CHECK_TOOLS_KEY or GOOGLE_FACT_CHECK_API_KEY solely in the server-side X-Goog-Api-Key header. Each explicit connection check makes one claim search. Adding this option does not connect it.', agentIds: ['a3', 'a8'], checkLabel: 'Check claim search (1 request)' },
  {id:'brave-search-api',name:'Brave Search API',kind:'api',endpoint:'https://api.search.brave.com',credentialKey:'BRAVE_SEARCH_API_KEY',docs:'https://api-dashboard.search.brave.com/documentation/services/web-search/index.html.md',description:'Web, news, video, image and place search using the app-granted Search key in X-Subscription-Token. Results are snippets and metadata, not full-page retrieval or verified claims. Each call uses API quota. Connection checks run one web search with count=1; no automatic pagination or retries. The separate Answers key is not used.',agentIds:['a3','a7','a8','a9'],checkLabel:'Check search access (1 request)'},
  { id:'keenable-mcp',name:'Keenable MCP',kind:'mcp',endpoint:'https://api.keenable.ai/mcp',credentialKey:'KEENABLE_API_KEY',docs:'https://docs.keenable.ai/mcp-server',description:'Web search and indexed or live page reads with the app-granted X-API-Key. Searches and fetches consume provider credits; discovery does not run them. Optional extraction prompts return derived output rather than full source text.',agentIds:['a3','a7'],allowedRemoteNames:['search_web_pages','fetch_page_content'] },
  { id:'keenable-api',name:'Keenable API',kind:'api',endpoint:'https://api.keenable.ai',credentialKey:'KEENABLE_API_KEY',docs:'https://docs.keenable.ai/api-reference',description:'Reviewed search and exact-URL fetch operations. live=true reads the source instead of the index; max_chars bounds returned content. Uses provider credits. Its connection check reads the MCP catalog without running search or fetch. No intake fallback is enabled.',agentIds:['a3','a7'] },
  { id:'off-nadir-delta-mcp',name:'Off-Nadir Delta MCP',kind:'mcp',endpoint:'https://offnadir-delta.com/api/v1/mcp',credentialKey:'OFF_NADIR_DELTA_API_KEY',docs:'https://offnadir-delta.com/docs/mcp',description:'Event signals, briefs, satellite catalogs, imagery planning and analyst results. Usage and world briefs are free; signal queries currently cost 3 tokens. Plan limits and provider uncertainty remain attached to results. Watch creation, updates, deletion and notes are excluded. All metered tools need an approved mission task.',agentIds:['a7','a8','a9'],allowedRemoteNames:['query_signals','get_world_brief','get_usage','search_imagery','plan_event_imagery','rank_imaging_priority','predict_satellite_passes','assess_signal','ask_analyst','get_analyst_job','query_developments','get_event_thread','list_watches','list_notifications','get_watch','search_entities','get_entity'] },
  { id:'arxiv-api',name:'arXiv API',kind:'api',endpoint:'https://export.arxiv.org',credentialKey:null,docs:'https://info.arxiv.org/help/api/user-manual.html',description:'Official preprint metadata and abstracts as Atom, normalized into readable records with source links. Public access; no key. Up to 50 records per request. Requests are serialized with a three-second gap within each running server. Metadata access does not grant redistribution rights to paper full text.',agentIds:['a7','a8'],checkLabel:'Check public API (1 record)' },
  { id:'springer-meta-api',name:'Springer Nature Metadata',kind:'api',endpoint:'https://api.springernature.com',credentialKey:'SPRING_NATURE_META_API_KEY',docs:'https://dev.springernature.com/docs/api-endpoints/meta-api/',description:'Current /meta/v2/json scholarly metadata, abstracts and publication links. Uses the separately granted metadata key. Credentials are attached only on the server to the fixed Springer endpoint. Each explicit connection check reads one known publication and uses one API request.',agentIds:['a7'],checkLabel:'Check metadata access (1 request)' },
  { id:'springer-openaccess-api',name:'Springer Nature Open Access',kind:'api',endpoint:'https://api.springernature.com',credentialKey:'SPRING_NATURE_OPEN_ACCESS_API_KEY',docs:'https://dev.springernature.com/docs/api-endpoints/open-access/',description:'Open-access metadata and available JATS full text using the separate open-access key. Full-text reads are limited to one record. Subscription /xmldata access requires its own agreement and API metric and is not enabled. Connection checks read one metadata record.',agentIds:['a7','a8'],checkLabel:'Check open-access access (1 request)' },
  { id: 'pixeldrive-mcp', name: 'PixelDrive MCP', kind: 'mcp', endpoint: 'https://pixeldrive.pro/mcp', credentialKey: 'PIXEL_DRIVE_API_KEY', docs: 'https://pixeldrive.pro/docs/mcp', description: 'Templates, image assets and rendering through the documented Streamable HTTP server. Uses the app-granted Bearer token. Rendering and template changes require authorized tasks; adding this option does not connect it.', agentIds: ['a8', 'a12'] },
  { id: 'miromiro-mcp', name: 'MiroMiro MCP', kind: 'mcp', endpoint: 'https://miromiro.app/mcp', credentialKey: 'MIRO_MIRO_API_KEY', docs: 'https://miromiro.app/api/mcp', description: 'Public-page code, design tokens, fonts and media. Extraction uses provider credits.', agentIds: ['a8', 'a10'] },
  { id: 'miromiro-api', name: 'MiroMiro API', kind: 'api', endpoint: 'https://miromiro.app', credentialKey: 'MIRO_MIRO_API_KEY', docs: 'https://miromiro.app/api/mcp', description: 'Reviewed GET extraction calls for code, brand, tokens, images, SVG, fonts, video, audio, and Lottie. Each call spends credits and needs an approved task.', agentIds: ['a8', 'a10'] },
  { id: 'paperguide-mcp', name: 'Paperguide MCP', kind: 'mcp', endpoint: 'https://mcp.paperguide.ai/mcp', credentialKey: null, docs: 'https://helpcenter.paperguide.ai/mcp/connect-and-manage', description: 'Requires a Paperguide OAuth access token. Its REST API key is a separate credential.', agentIds: ['a7', 'a6'] },
  { id: 'paperguide-api', name: 'Paperguide API', kind: 'api', endpoint: 'https://api.paperguide.ai', credentialKey: 'PAPERGUIDE_API_KEY', docs: 'https://helpcenter.paperguide.ai/api', description: 'Academic search and account usage through the documented REST API. TraceGrid connects directly using its granted PAPER_GUIDE_API_KEY as x-api-key. The Paperguide MCP connection keeps its own OAuth token.', agentIds: ['a7', 'a6'] },
  { id: 'rtrvr-mcp', name: 'rtrvr MCP', kind: 'mcp', endpoint: 'https://mcp.rtrvr.ai/', credentialKey: 'RTRVR_API_KEY', docs: 'https://rtrvr.ai/mcp', description: 'Primary web collector. MCP and HTTP share https://mcp.rtrvr.ai/. TraceGrid uses Bearer auth and JSON-RPC discovery. Account checks call get_current_credits. Signed-in Chrome tools, schedules, triggers, and enrichment stay undispatched until a task is approved.', agentIds: ['a3'] },
  { id: 'rtrvr-api', name: 'rtrvr Agent API', kind: 'api', endpoint: 'https://api.rtrvr.ai', credentialKey: 'RTRVR_API_KEY', docs: 'https://rtrvr.ai/docs/agent', description: 'Explicitly approved agent tasks. May act in browser sessions and uses provider credits. Tool mode stays off, so a task cannot call the account’s other MCP servers, custom tools, or sheets.', agentIds: ['a3'] },
  { id: 'notte-mcp', name: 'Notte MCP', kind: 'mcp', endpoint: 'https://api.notte.cc/mcp/', credentialKey: 'NOTTE_API_KEY', docs: 'https://github.com/nottelabs/notte-skills', description: 'Backup web collector after rtrvr fails, and the reader for a proxy or a page that is hard to navigate. Cloud browser sessions at the supplied MCP URL. The app sends Authorization: Bearer from its NOTTE_API_KEY grant. Tools appear after discovery. A call by an agent records the grant unless that agent’s permission was revoked.', agentIds: ['a3', 'a8'] },
  { id: 'narrateai-mcp', name: 'NarrateAI MCP', kind: 'mcp', endpoint: 'https://mcp.narrateai.app/mcp', credentialKey: 'NARRATE_AI_API_KEY', docs: 'https://api.narrateai.app/mcp', description: 'Hosted MCP for narration, transcription, translation and media jobs. Connects directly using the app-granted NARRATE_AI_API_KEY in the provider’s x-api-key header.', agentIds: ['a8', 'a12'] },
  { id: 'sitebeacon-api', name: 'SiteBeacon API', kind: 'api', endpoint: 'https://sitebeacon.ai', credentialKey: 'SITE_BEACON_API_KEY', credentialAliases: ['SITEBEACON_API_KEY'], docs: 'https://sitebeacon.ai/developers', description: 'Lead search, stored results, CRM and outreach drafts from the reviewed SiteBeacon REST API. The local npx package is not spawned. Search: 2 credits; analysis: 1; AI visibility: 3. Account checks and stored reads are free. The 3-minute website audit runs longer than a TraceGrid request allows and is unavailable.', agentIds: ['a5', 'a7'] },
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
  { id: 'govinfo-mcp', name: 'GovInfo MCP', kind: 'mcp', endpoint: 'https://api.govinfo.gov/mcp', credentialKey: 'DATA_GOV_API_KEY', docs: 'https://github.com/usgpo/api/blob/main/docs/mcp.md', description: 'Government Publishing Office search across the Federal Register, bills, public laws, the CFR and congressional documents. Connects directly with an app-granted DATA_GOV_API_KEY or GOV_INFO_API_KEY, sent as x-api-key. A free api.data.gov key can serve GovInfo and LegisMCP; existing DATA_GOV_API_KEY bindings take precedence.', agentIds: ['a7', 'a6'] },
  { id: 'legismcp', name: 'LegisMCP', kind: 'mcp', endpoint: 'https://mcp.legismcp.com/mcp', credentialKey: 'DATA_GOV_API_KEY', docs: 'https://legismcp.com/docs', description: 'Congress.gov bills, votes, members and committees. Connects directly with an app-granted DATA_GOV_API_KEY or LEGIS_API_KEY, sent as X-Congress-API-Key. Existing DATA_GOV_API_KEY bindings take precedence.', agentIds: ['a7'] },
  { id: 'perplexity-mcp', name: 'Perplexity MCP', kind: 'mcp', endpoint: 'https://api.perplexity.ai/mcp', credentialKey: 'PERPLEXITY_API_KEY', docs: 'https://docs.perplexity.ai/guides/mcp-server', description: 'Perplexity search, answers, reasoning and deep research with citations. Connects directly with the Teable secret PERPLEXITY_API_KEY granted to this app, sent as Authorization: Bearer. Calls spend Perplexity API credits.', agentIds: ['a3', 'a7'] },
  { id: 'exa-mcp', name: 'Exa MCP', kind: 'mcp', endpoint: 'https://mcp.exa.ai/mcp', credentialKey: 'EXA_API_KEY', docs: 'https://docs.exa.ai/docs/reference/exa-mcp', description: 'Semantic web search and page reads. Without a key it runs on Exa’s rate-limited free tier with web search and fetch. Granting the Teable secret EXA_API_KEY to this app sends it as x-api-key, raises the limits and adds Exa’s advanced, company, people and deep-research tools.', agentIds: ['a3', 'a5', 'a7'] },
  { id: 'parallel-search-mcp', name: 'Parallel Search MCP', kind: 'mcp', endpoint: 'https://search.parallel.ai/mcp', credentialKey: 'PARALLEL_API_KEY', docs: 'https://docs.parallel.ai/integrations/mcp/search-mcp', description: 'Web search and page fetch built for agents. Without a key it runs on the free tier. Granting the Teable secret PARALLEL_API_KEY to this app sends it as Authorization: Bearer for higher limits.', agentIds: ['a3', 'a7'] },
  { id: 'newsmcp', name: 'NewsMCP', kind: 'mcp', endpoint: 'https://mcp.newsmcp.com/mcp', credentialKey: 'NEWSMCP_API_KEY', docs: 'https://newsmcp.com/docs', description: 'Clustered news events, stories and coverage checks. Without a key it allows 20 calls an hour with a 7-day lookback. Granting the Teable secret NEWSMCP_API_KEY to this app sends it as x-api-key for the free key’s higher limits.', agentIds: ['a3', 'a7'] },
  { id: 'worldmonitor', name: 'World Monitor MCP', kind: 'mcp', endpoint: 'https://worldmonitor.app/mcp', credentialKey: 'WORLDMONITOR_API_KEY', docs: 'https://www.worldmonitor.app/docs/mcp-tools-reference', description: 'Conflict, aviation, market, cyber and incident feeds. Connects directly with the Teable secret WORLDMONITOR_API_KEY granted to this app, sent as X-WorldMonitor-Key. World Monitor API keys require an API-tier plan; Pro uses OAuth, which this supplied connection does not implement.', agentIds: ['a7', 'a9'] },
  { id: 'worldbank-data360-mcp', name: 'World Bank Data360 MCP', kind: 'mcp', endpoint: 'https://maimcpext.worldbank.org/ext/data360/mcp', credentialKey: null, docs: 'https://worldbank.github.io/data360-mcp/', description: 'World Bank development indicators, datasets, metadata and country comparisons from the public Data360 server. No credential is needed.', agentIds: ['a7', 'a9', 'a6'] },
  { id: 'newzai', name: 'NewzAI MCP', kind: 'mcp', endpoint: 'https://api.newzai.ai/mcp/', credentialKey: 'NEWZAI_API_KEY', docs: 'https://newzai.ai/for-ai', description: 'Regional and local headlines, categories and full articles. Connects directly with the Teable secret NEWZAI_API_KEY granted to this app, sent as Authorization: Bearer. NewzAI issues agent keys by email to admin@newzai.ai. Preference and settings writes are not registered.', agentIds: ['a3', 'a9'], blockedRemoteNames: ['set_user_preferences', 'set_user_settings', 'update_user_preferences'] },
  { id: 'crawlbase-mcp', name: 'Crawlbase MCP', kind: 'mcp', endpoint: 'https://mcp.crawlbase.com/mcp', credentialKey: 'CRAWLBASE_TOKEN', docs: 'https://crawlbase.com/docs/ai-mcp', description: 'Crawls pages behind bot protection as HTML, Markdown or screenshots and reads Crawlbase storage. Connects directly with an app-granted CRAWLBASE_TOKEN or CRAWL_BASE_API_KEY containing the normal Crawling API token, sent as Authorization: Bearer. Each crawl spends Crawling API credits. Storage deletes are not registered.', agentIds: ['a3', 'a8'], blockedRemoteNames: ['storage_delete', 'storage_bulk_delete'] },
  { id: 'apify-business-mcp', name: 'Apify MCP', kind: 'mcp', endpoint: 'https://mcp.apify.com/', credentialKey: 'APIFY_TOKEN', docs: 'https://docs.apify.com/integrations/mcp', description: 'Apify Actors for business-entity and web data: find an Actor, run it, and read its runs and datasets. Connects directly with the Teable secret APIFY_TOKEN granted to this app, sent as Authorization: Bearer. Runs spend Apify credits and need an approved task. Saved-task changes, publishing and problem reports are not registered.', agentIds: ['a5', 'a7'], blockedRemoteNames: ['create-actor-task', 'update-actor-task', 'publish-actor-task', 'unpublish-actor-task', 'report-problem'] },
  { id: 'pearch-mcp', name: 'Pearch MCP', kind: 'mcp', endpoint: 'https://mcp.pearch.ai/mcp', credentialKey: 'PEARCH_API_KEY', docs: 'https://github.com/Pearch-ai/mcp_pearch#readme', description: 'People and company-lead search with profiles. Connects directly with the Teable secret PEARCH_API_KEY granted to this app, sent as Authorization: Bearer. Searches spend Pearch credits. The tools’ base_url and api_key arguments are refused so the key cannot be sent to another host.', agentIds: ['a5', 'a7'], blockedArguments: ['base_url', 'api_key'] },
  { id: 'apollo-mcp', name: 'Apollo MCP', kind: 'mcp', endpoint: 'https://mcp.apollo.io/mcp', credentialKey: 'APOLLO_API_KEY', docs: 'https://docs.apollo.io/docs/apollo-mcp', description: 'Apollo people and company search, matching and enrichment. Connects directly with the Teable secret APOLLO_API_KEY granted to this app, sent as X-Api-Key. Apollo accepts only a master API key; scoped keys are refused. Enrichment spends workspace credits. Contact creation and sequence changes are not registered.', agentIds: ['a5', 'a7'], blockedRemoteNames: ['apollo_contacts_create', 'apollo_emailer_campaigns_add_contact_ids', 'apollo_emailer_campaigns_remove_or_stop_contact_ids'] },
  { id: 'pubmed-mcp', name: 'PubMed MCP', kind: 'mcp', endpoint: 'https://pubmed.caseyjhand.com/mcp', credentialKey: null, docs: 'https://pubmed.caseyjhand.com/', description: 'PubMed and Europe PMC search, abstracts, full text, MeSH lookups and citations from a public server. No credential is needed.', agentIds: ['a7', 'a8'] },
  { id: 'openlibrary-metadata-mcp', name: 'Open Library MCP', kind: 'mcp', endpoint: 'https://openlibrary.caseyjhand.com/mcp', credentialKey: null, docs: 'https://openlibrary.caseyjhand.com/', description: 'Open Library books, editions, authors, subjects and search inside books from a public server. No credential is needed.', agentIds: ['a7'] },
  { id: 'fbi-crime-mcp', name: 'FBI Crime Data', kind: 'mcp', endpoint: 'https://mcp.olyport.com/fbi-crime/mcp', credentialKey: null, docs: 'https://olyport.com', description: 'FBI UCR crime estimates and arrest statistics served by OlyPort: state and national trends, state arrests, and comparisons across states. Public MCP connection; no API secret or OAuth token is required. Tools appear after discovery.', agentIds: ['a7', 'a9'] },
  { id: 'equibles-mcp', name: 'Equibles MCP', kind: 'mcp', endpoint: 'https://mcp.equibles.com/mcp', credentialKey: 'EQUIBLES_API_KEY', docs: 'https://equibles.com/docs/mcp', description: 'Economic indicators, market data, filings, fund holdings and congressional trades. Connects directly with the Teable secret EQUIBLES_API_KEY granted to this app, sent as Authorization: Bearer. Data calls count against the account’s daily limit. Portfolio edits and feedback submissions are not registered.', agentIds: ['a7', 'a10'], blockedRemoteNames: ['AddPortfolioLot', 'UpdatePortfolioLot', 'ClosePortfolioLot', 'RemovePortfolioLot', 'CreateMyPortfolio', 'DeleteMyPortfolio', 'ReportProblem', 'SuggestToolImprovement'] },
];
/** TraceGrid secret aliases, verified against this app's Teable grants before each use. Revocation fails closed. */
export const DIRECT_PROVIDER_SECRETS: Partial<Record<ProviderId, string>> = {
  'google-fact-check-api': 'GOOGLE_FACT_CHECK_TOOLS_KEY',
  'brave-search-api':'BRAVE_SEARCH_API_KEY',
  'keenable-mcp':'KEENABLE_API_KEY',
  'keenable-api':'KEENABLE_API_KEY',
  'off-nadir-delta-mcp':'OFF_NADIR_DELTA_API_KEY',
  'springer-meta-api':'SPRING_NATURE_META_API_KEY',
  'springer-openaccess-api':'SPRING_NATURE_OPEN_ACCESS_API_KEY',
  'miromiro-mcp': 'MIRO_MIRO_API_KEY',
  'miromiro-api': 'MIRO_MIRO_API_KEY',
  'paperguide-api': 'PAPER_GUIDE_API_KEY',
  'rtrvr-mcp': 'RTRVR_API_KEY',
  'rtrvr-api': 'RTRVR_API_KEY',
  'notte-mcp': 'NOTTE_API_KEY',
  'narrateai-mcp': 'NARRATE_AI_API_KEY',
  'sitebeacon-api': 'SIGHT_BEACON_API_KEY',
  'creator-insights-mcp': 'CREATOR_INSIGHTS_API_KEY',
  'search1api-mcp': 'SEARCH_ONE_API_KEY',
  // The granted Rival Ads secret is named RIVAL_ADDS_API_KEY, misspelled; the alias must match the grant exactly.
  'rival-ads-mcp': 'RIVAL_ADDS_API_KEY',
  'rival-ads-api': 'RIVAL_ADDS_API_KEY',
  'anytospeech-mcp': 'ANY_TO_SPEECH_API_KEY',
  'tracetify-mcp': 'TRACETIFY_API_KEY',
  'customjs-api': 'CUSTOM_JS_API_KEY',
  'customjs-pages': 'CUSTOM_JS_API_KEY',
  'customjs-mcp': 'CUSTOM_JS_API_KEY',
  'chooseflow-mcp': 'CHOOSE_FLOW_API_KEY',
  'toughtongue-mcp': 'TOUGH_TOUNGE_API_KEY',
  'viralsky-mcp': 'VIRALSKY_API_KEY',
  'viralsky-api': 'VIRALSKY_API_KEY',
  'pixeldrive-mcp': 'PIXEL_DRIVE_API_KEY',
  'scrapecreators-mcp': 'SCRAPE_CREATORS_API_KEY',
  'govinfo-mcp': 'DATA_GOV_API_KEY',
  'legismcp': 'DATA_GOV_API_KEY',
  'perplexity-mcp': 'PERPLEXITY_API_KEY',
  'exa-mcp': 'EXA_API_KEY',
  'parallel-search-mcp': 'PARALLEL_API_KEY',
  'newsmcp': 'NEWSMCP_API_KEY',
  'worldmonitor': 'WORLDMONITOR_API_KEY',
  'newzai': 'NEWZAI_API_KEY',
  'crawlbase-mcp': 'CRAWLBASE_TOKEN',
  'apify-business-mcp': 'APIFY_TOKEN',
  'pearch-mcp': 'PEARCH_API_KEY',
  'apollo-mcp': 'APOLLO_API_KEY',
  'equibles-mcp': 'EQUIBLES_API_KEY',
};
/** Explicit provider-scoped aliases already granted by the administrator. No fuzzy name matching. */
const ADDITIONAL_PROVIDER_SECRETS: Partial<Record<ProviderId, readonly string[]>> = {
  'google-fact-check-api': ['GOOGLE_FACT_CHECK_API_KEY'],
  'govinfo-mcp': ['GOV_INFO_API_KEY'],
  'legismcp': ['LEGIS_API_KEY'],
  'crawlbase-mcp': ['CRAWL_BASE_API_KEY'],
};
export function providerSecretAliases(providerId: string): readonly string[] {
  const primary = DIRECT_PROVIDER_SECRETS[providerId as ProviderId];
  return primary ? [primary, ...(ADDITIONAL_PROVIDER_SECRETS[providerId as ProviderId] ?? [])] : [];
}
/** Prefer the canonical binding when present; runtime availability never changes which account is selected. */
export function providerSecretAlias(providerId: string, granted: readonly string[]): string | undefined {
  return providerSecretAliases(providerId).find(alias => granted.includes(alias));
}
/** Providers that read the secret from a header other than Authorization: Bearer. */
const DIRECT_PROVIDER_HEADERS: Partial<Record<ProviderId, string>> = {
  'google-fact-check-api': 'X-Goog-Api-Key',
  'brave-search-api':'X-Subscription-Token',
  'keenable-mcp':'X-API-Key', 'keenable-api':'X-API-Key', 'springer-meta-api':'X-API-Key', 'springer-openaccess-api':'X-API-Key',
  'paperguide-api': 'x-api-key', 'narrateai-mcp': 'x-api-key', 'scrapecreators-mcp': 'x-api-key', 'customjs-api': 'x-api-key', 'customjs-pages': 'x-api-key', 'customjs-mcp': 'x-api-key',
  'govinfo-mcp': 'x-api-key', 'exa-mcp': 'x-api-key', 'newsmcp': 'x-api-key', 'legismcp': 'X-Congress-API-Key', 'apollo-mcp': 'X-Api-Key', 'worldmonitor': 'X-WorldMonitor-Key',
};
/** These servers have a public free tier: without the grant they connect with no credential, with it they send the key. */
const OPTIONAL_PROVIDER_SECRETS = new Set<string>(['exa-mcp', 'parallel-search-mcp', 'newsmcp']);
const KEYLESS_PROVIDERS = new Set<string>(['arxiv-api', 'worldbank-data360-mcp', 'pubmed-mcp', 'openlibrary-metadata-mcp', 'fbi-crime-mcp', 'fbi-cde-mcp']);
export function directProviderAuth(providerId: string): { alias: string; header: string; optional?: true } | undefined {
  const alias = DIRECT_PROVIDER_SECRETS[providerId as ProviderId];
  if (!alias) return undefined;
  const header = DIRECT_PROVIDER_HEADERS[providerId as ProviderId] ?? 'Authorization';
  return OPTIONAL_PROVIDER_SECRETS.has(providerId) ? { alias, header, optional: true } : { alias, header };
}
/** A public server TraceGrid calls with no credential. */
export function keylessProvider(providerId: string) { return KEYLESS_PROVIDERS.has(providerId) && Boolean(providerDefinition(providerId)); }
/** TraceGrid dispatches to these itself, with a granted Teable secret or, for a public server, none. */
export function directProvider(providerId: string) { return Boolean(directProviderAuth(providerId)) || keylessProvider(providerId); }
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
  const definition = providerDefinition(providerId ?? '');
  const allowed = definition?.allowedRemoteNames, blocked = definition?.blockedRemoteNames;
  const kept = (allowed ? tools.filter(tool => allowed.includes(tool.remoteName)) : tools).filter(tool => !blocked?.includes(tool.remoteName));
  if (allowed && requireComplete && allowed.some(name => !kept.some(tool => tool.remoteName === name))) throw new RuntimeFailure('tool_unavailable', `${definition?.name ?? 'The provider'} did not return ${allowed.filter(name => !kept.some(tool => tool.remoteName === name)).join(', ')}. Check the current catalog before using it.`, 409);
  const fuseRead = new Set(['analytics', 'website_intent', 'power_dialer']);
  return kept.map(tool => {
    const { detail: _detail, ...rest } = tool;
    const blocked = providerAppToolBlocked(providerId, rest.remoteName, rest.title);
    const base = blocked ? { ...rest, available: false } : rest;
    if (providerId === 'off-nadir-delta-mcp' && rest.remoteName === 'get_usage') return { ...base, effect: 'read' as const, approvedForHarmlessTest: true };
    if (providerId === 'localtry-mcp' && rest.remoteName === 'run_social_research') return { ...base, title: 'Run social research', effect: 'write' as const, approvedForHarmlessTest: false };
    if (providerId === 'fuse-mcp' && fuseRead.has(rest.remoteName)) return { ...base, effect: 'read' as const, approvedForHarmlessTest: false };
    if (providerId === 'viralsky-mcp' && rest.remoteName === 'get_credits') return { ...base, effect: 'read' as const, approvedForHarmlessTest: true };
    if (providerId === 'viralsky-mcp') return { ...base, effect: 'write' as const, approvedForHarmlessTest: false };
    return base;
  });
}

/** App infrastructure. These names are not MCP or REST provider credentials. */
const PLATFORM_ENVIRONMENT_KEY = /^(TEABLE_|NEXT_|NODE_|VERCEL_|AWS_|NETLIFY_|TRACEGRID_|AXIOMFORGE_|AXIOM_FORGE_|MCP_TOKEN_VAULT_KEY$)/;

/** Secrets granted to TraceGrid enable exactly the providers that use those aliases. */
export function classifyGrantedSecrets(aliases: readonly string[]) {
  const present = [...new Set(aliases.filter(alias => /^[A-Za-z_][A-Za-z0-9_]*$/.test(alias)))].sort();
  const providerIds = PROVIDERS.filter(provider => providerSecretAlias(provider.id, present)).map(provider => provider.id);
  const catalogAliases = new Set(PROVIDERS.flatMap(provider => [...providerSecretAliases(provider.id)]));
  return {
    providerIds,
    unmapped: present.filter(alias => !catalogAliases.has(alias) && !PLATFORM_ENVIRONMENT_KEY.test(alias)),
  };
}
export type ApiTool = { id?: string; remoteName: string; title: string; inputSchema: JsonObject; effect: 'read' | 'write' | 'unknown'; approvedForHarmlessTest: boolean; available?: boolean; api: ApiBinding };
export function providerApiTools(id: string): ApiTool[] {
  if (id === NATIVE_FACT_CHECK.providerId) return nativeFactCheckTools();
  if(id==='brave-search-api')return braveApiTools();
  const research=researchApiTools(id);if(research.length)return research;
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
