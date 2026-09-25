# Supplied provider integrations

These integrations encode the supplied MCP configurations, REST documentation and rtrvr attachments. Netlify metadata was verified for `strats-sight`, site `6a70b013-61ff-4308-adbf-3578bfd59041`. Creator Insights, Search1API, Paperguide REST, CustomJS, NarrateAI, AnyToSpeech, Flow, Tough Tongue, and ScrapeCreators use app-granted secrets for direct server-side requests. Other key-backed providers retain the signed Netlify worker, and OAuth providers retain their separate tokens. No credential values were read into chat. Registry installation does not imply authenticated provider connectivity.

| Connection | Endpoint | Credential | Contracts |
| --- | --- | --- | --- |
| MiroMiro MCP | https://miromiro.app/mcp | `MIRO_MIRO_API_KEY`, Bearer in Netlify | Live MCP discovery |
| Paperguide MCP | https://mcp.paperguide.ai/mcp | OAuth access token in Configure Connection | Live discovery after authorization |
| Paperguide API | https://api.paperguide.ai | `PAPER_GUIDE_API_KEY`, TraceGrid secret, x-api-key | GET /v1/usage and /v1/search |
| rtrvr MCP | https://mcp.rtrvr.ai/ | `RTRVR_API_KEY`, Bearer in Netlify | Live MCP discovery, including `list_skills` and `get_skill` |
| rtrvr Agent API | https://api.rtrvr.ai | `RTRVR_API_KEY`, Bearer in Netlify | POST /agent; check uses documented get_current_credits at rtrvr's HTTP/MCP endpoint |
| Notte MCP | https://api.notte.cc/mcp/ | `NOTTE_API_KEY`, Bearer in Netlify | Live MCP discovery |
| NarrateAI MCP | https://mcp.narrateai.app/mcp | `NARRATE_AI_API_KEY`, TraceGrid secret, x-api-key | Live MCP discovery |
| SiteBeacon API | https://sitebeacon.ai | `SITE_BEACON_API_KEY`, Bearer in Netlify | 15 reviewed REST contracts; 14 enabled, 1 awaiting longer job support |
| Creator Insights MCP | https://api.creatorinsights.in/mcp | `CREATOR_INSIGHTS_API_KEY`, TraceGrid secret, Bearer | Live MCP discovery |
| Search1API MCP | https://mcp.search1api.com/mcp | `SEARCH_ONE_API_KEY`, TraceGrid secret, Bearer | Live MCP discovery: search, news, crawl, sitemap, trending |
| Rival Ads MCP | https://www.rivalads.io/api/mcp | `RIVAL_ADS_API_KEY`, Bearer in Netlify | Live MCP discovery |
| Rival Ads API | https://www.rivalads.io/api/v1 | `RIVAL_ADS_API_KEY`, Bearer in Netlify | 24 reviewed REST operations; workspace read is the connection check |
| AnyToSpeech MCP | https://anytospeech.com/api/mcp | `ANY_TO_SPEECH_API_KEY`, TraceGrid secret, Bearer | Live MCP discovery |
| Tracetify MCP | https://tracetify.com/api/mcp | `TRACETIFY_API_KEY`, Bearer in Netlify | Live MCP discovery: 16 tools |
| LocalTry MCP | https://mcp.localtry.com/mcp | OAuth access token in Configure Connection | Only `run_social_research` |
| CustomJS API | https://e.customjs.io | `CUSTOM_JS_API_KEY`, TraceGrid secret, x-api-key | POST /html2pdf, /markdown2pdf, /screenshot, /ai-scraper, /__js1-, /{scriptId} |
| CustomJS HTML pages | https://api.app.customjs.io | `CUSTOM_JS_API_KEY`, TraceGrid secret, x-api-key | GET /pages/api/page; POST upload; PUT update |
| CustomJS MCP | https://mcp.customjs.space/customjs/mcp | `CUSTOM_JS_API_KEY`, TraceGrid secret, x-api-key | Live MCP discovery |
| Fuse MCP | https://mcp.tryfuse.ai | OAuth access token in Configure Connection | 14 documented tools after sign-in |
| Press Ranger MCP | https://pressranger.com/mcp | Access token in Configure Connection | Only the journalist-database search |
| Flow MCP | https://api.chooseflow.ai/mcp | `CHOOSE_FLOW_API_KEY`, TraceGrid secret, Bearer | Live discovery; unavailable contracts remain blocked |
| Tough Tongue MCP | https://api.toughtongueai.com/api/public/mcp | `TOUGH_TOUNGE_API_KEY`, TraceGrid secret, Bearer PAT | Live discovery; no automatic calls or account changes |
| BlitzReels MCP | https://blitzreels.com/api/mcp | OAuth access token in Configure Connection | Live discovery after authorization |
| ViralSky MCP | https://viralsky.ai/api/mcp | `VIRALSKY_API_KEY`, Bearer | Five documented tools; credits are free |
| ViralSky API | https://viralsky.ai | `VIRALSKY_API_KEY`, Bearer | Reviewed REST generation and credit read |
| OpsBliss MCP | https://app.opsbliss.com/mcp | OAuth access token in Configure Connection | Live discovery after authorization |
| ScrapeCreators MCP | https://api.scrapecreators.com/mcp | `SCRAPE_CREATORS_API_KEY`, TraceGrid secret, x-api-key | Live MCP discovery |
| MiroMiro API | https://miromiro.app | `MIRO_MIRO_API_KEY`, Bearer | Nine reviewed GET extraction calls |

The direct mapping matches the app grants reviewed on 2026-09-24. Missing or revoked direct credentials fail closed; they never silently fall back to Netlify. Providers without a mapped app secret keep their worker route. Paperguide, LocalTry, Fuse, Press Ranger, and the saved ViralSky MCP keep their separate OAuth configuration. A Flow connection previously saved with an OAuth placeholder resolves its explicit app grant at dispatch without rewriting the saved identity, revision, or grants.

Paperguide documents browser sign-in for MCP separately from its REST key. The API key is never substituted for its OAuth token, and neither connection silently falls back to the other. REST calls send the TraceGrid secret `PAPER_GUIDE_API_KEY` directly to the registered provider as `x-api-key`, without a Netlify request.

**CustomJS:** The API index uses `https://e.customjs.io` and the `x-api-key` header. TraceGrid sends the granted secret `CUSTOM_JS_API_KEY` directly to the registered API, HTML pages, and MCP origins. It does not place the key in the URL. The registered calls are `POST /html2pdf`, `POST /markdown2pdf`, `POST /screenshot`, `POST /ai-scraper`, and `POST /__js1-`. Screenshot accepts `click`, `type`, `wait`, and `scroll` commands, and a crop box whose width and height are greater than 0. A successful screenshot is `image/png` and is returned as bytes. Rate-limit headers are forwarded. The scraper reference path is `/ai-scraper`; `/scraper` is rejected. Agentic mode requires `input.goal` and may set `maxSteps` (1–30; the service default is 10), `output` (`ai_extract`, `text`, `html`, `markdown`, or `screenshot`), and an optional starting `url`. Command mode requires `input.commands` and may set `url` and `returnType` (`json`, `text`, `html`, `markdown`, or `screenshot`). Commands are `navigate`, `click`, `type`, `wait` (`ms`), `extract`, `screenshot`, `scroll` (`up` or `down`), and `evaluate`. The two modes are not combined. A successful scraper response is JSON, and rate-limit headers are forwarded. The `credentials` object is not a tool argument. Inline JavaScript is `POST /__js1-` with `code`, optional `input` as either a JSON string or a string-valued object, and optional `returnBinary` (`true`, `false`, or a boolean). The API index names the scraper `POST /scraper`; the scraper reference uses `POST /ai-scraper`, which is the registered path. The documented path appends the API key; TraceGrid does not, and keeps the key in `x-api-key`. A binary result such as a PDF is returned as bytes. A saved function is `POST /{scriptId}` with the script ID in the path and string input fields in the body. The ID is alphanumeric, as in `5CbuoC`. The key, a hyphenated ID, and a `code` field are rejected on that path. Both calls need an approved task. HTML hosting is a second connection at `https://api.app.customjs.io`. `GET /pages/api/page` lists `{ pageId, name, htmlFileUrl }` and is the connection check. `POST /pages/page/upload-html` requires `name` and `htmlContent`, and may set `slug`. `PUT /pages/api/page/id/{pageId}/update-html` requires `htmlContent` and may set `name`. Create and update return `pageId`, `htmlFileUrl`, `name`, and `message`; create also returns `created: true`. There is no upsert route: list, match `name`, then update or create. Upload and update need an approved task. The remote MCP server is `https://mcp.customjs.space/customjs/mcp` and uses the same `x-api-key`. PDF, screenshot, scraping, and JavaScript tools appear after discovery and are not pre-registered. The placeholder `YOUR_API_KEY` was not stored. The browser collector and artifact extraction can use the API. Artifact extraction can use the page host. The direct CustomJS path uses the same reviewed request validator as the retained worker snapshot and needs no worker deployment.

**Press Ranger:** The hosted server is `https://pressranger.com/mcp`. An unauthenticated `initialize` returned HTTP 401 with `WWW-Authenticate: Bearer realm="mcp"` and `{"message":"Unauthenticated."}`. Press Ranger documents OAuth authorization or an access token from Settings → Integrations, sent as `Authorization: Bearer`. There is no API key and no stdio package. TraceGrid stores the token through Configure Connection and does not run an interactive OAuth redirect. The July 31, 2026 changelog says the connected assistant can search the journalist database and can save a shortlist to a contact list. TraceGrid registers only the journalist-database search. Companies, drafts, publishing, distribution reports, and a separate save-to-list tool are dropped. The server does not publish the search tool's name, so discovery keeps the one tool whose name, title, or description is a journalist search and rejects the connection when that tool is missing or ambiguous. Email reveals use export credits, so the search is not a harmless test. Entity discovery and entity research can use it. This server is not on the worker.

**Fuse:** The hosted server is `https://mcp.tryfuse.ai`. It is OAuth, not an API key. An unauthenticated `initialize` returned HTTP 401 `MISSING_TOKEN` with `WWW-Authenticate` pointing at `https://mcp.tryfuse.ai/.well-known/oauth-protected-resource`. The authorization server is `https://core.backend.tryfuse.ai` with PKCE (`S256`), dynamic client registration, and the scope `mcp:tools`. No token was stored. After sign-in, discovery keeps `prospect_search`, `prospect_lists`, `campaigns`, `inbox`, `agents`, `smart_actions`, `analytics`, `website_intent`, `power_dialer`, `research`, `settings`, `integrations`, `deep_research_start`, and `deep_research_status`. Each tool takes a self-contained natural-language request. `analytics`, `website_intent`, and `power_dialer` are read-only and cannot place calls. The others can change the account, so they need an approved task. Campaigns stay drafts until the request explicitly launches them. `deep_research_start` returns a `runId` immediately and `deep_research_status` reports that run; a finished report takes 5–20 minutes and is not waited on inside one call. MCP limits are 60 requests per minute and 5,000 per day. HTTP 429 uses `RATE_LIMIT_EXCEEDED`. Signal monitoring, identity resolution, entity research, and narrative agents can use it. This server is not on the worker.

**BlitzReels:** The hosted server is `https://blitzreels.com/api/mcp`. An unauthenticated `initialize` returned the server `blitzreels` 1.0.0 and said authenticated operations require OAuth. `tools/list` returned 75 tool definitions for projects, media, timelines, captions, generation, and exports. Those tools are not registered until a BlitzReels OAuth token is saved in Configure Connection. The protected-resource metadata names `https://blitzreels.com/api/mcp`, bearer headers, and scopes `openid`, `email`, `profile`, and `phone`. The authorization server is `https://hrkmsptefdhrnzzsphip.supabase.co/auth/v1` with PKCE (`S256`). No API key is stored, and the worker route is unchanged. Writes, deletes, generation, and exports need an approved task. Artifact extraction and narrative agents can use it.

**LocalTry:** The hosted server is `https://mcp.localtry.com/mcp`. TraceGrid uses it only for public social and web research. Discovery may return the rest of the CRM catalog, and those tools are dropped. The only registered tool is `run_social_research`. Its published inputs are `query` (2–500 characters) and `platform` (`web`, `instagram`, `facebook`, `tiktok`, `youtube`, `reddit`, `linkedin`, `pinterest`, `bluesky`, or `x`, default `web`). The workspace comes from the OAuth token. The server saves the search, so the tool is a write and needs an approved task. Signal monitoring, entity research, and narrative agents can use it. Health at `https://mcp.localtry.com/health` returned `{"ok":true,"crm":true}`. An unauthenticated `initialize` returned HTTP 401. The authorization server is `https://mcp.localtry.com` with PKCE (`S256`). No API key is stored.

## Worker update

The original worker version was deployed with the user's explicit approval to matching paths in `qlconsulting/stratsight` on 2026-09-23. The current files under `worker/stratsight/` also contain the later Search1API, Rival Ads, AnyToSpeech, and Tracetify changes; those additions require a separate deployment:


- `app/api/tracegrid-tools/route.ts`
- `lib/tracegrid-tools.ts`

The approved commit is [`70f54a01370a132ee0d417c3b023e5d243be1c67`](https://github.com/qlconsulting/stratsight/commit/70f54a01370a132ee0d417c3b023e5d243be1c67), based on inspected main `461a4b17f8a600113d638a5588835fd1cf738a22`. It adds exactly these two files; dependencies and other worker files did not change. Netlify production deploy `6ab3f1e6762bda00084bc5a6` reached ready/published at `2026-09-23T15:36:56.795Z` on `https://strats-sight.netlify.app`. The user also authorized supporting files needed to enable TraceGrid.

TraceGrid signs exact method/path/body envelopes with its app-granted `TRACEGRID_WORKER_SIGNING_KEY`. Only the public Ed25519 verification key ships in worker source. The provider keys remain in Netlify and must be available in Production / Functions. Metadata reports all three applicable scopes.

The worker verifies signatures with a 60-second timestamp window, a pinned protocol and route. It accepts only fixed provider IDs, routes, methods and permitted MCP headers. It rejects browser requests, arbitrary environment names, redirects and caller credentials. JSON/SSE responses preserve protocol headers, are bounded to 2 MiB, and redact key echoes across chunk boundaries. Cookies and provider error bodies are excluded. Timestamp verification authenticates requests; it is not a distributed idempotency mechanism. TraceGrid's durable task reservation prevents automatic re-execution, and the transport never retries.

## Sync Netlify connections

Admin → Integrations → **Sync Netlify connections** reads environment-variable names for the saved strats-sight site across builds, functions, and runtime. Only names mapped to the supplied provider catalog can add connections. Platform variables and unknown names do not become arbitrary endpoints, and credential values remain in Netlify. Existing connections remain in place; missing declared contracts can be repaired without creating grants. The status message reports when shared variable names were unavailable.

The sync is an explicit administrator action. It does not test connectivity, deploy the worker, start collection, or grant tools. Worker-backed providers still need credentials available in Production / Functions and a deployed worker route. Direct providers can be added individually and require their app credential grants instead.

## Agent permissions and execution

Provider installation is explicit, durable and idempotent. Installation does not report Connected, invent tools or grant them to agents. Discovered MCP contracts appear only after an actual handshake and tools/list. API contracts are fixed and checked again at dispatch. A tool can run only when its result is something TraceGrid can show: JSON, text, a PNG, or a PDF returned by the call. A tool that only points at the provider's own application stays unavailable. CustomJS and Rival Ads MCP tools stay callable because their registered APIs return those artifacts. rtrvr tools that act in the signed-in Chrome session (`act_on_tab`, `take_page_action`, `schedule`, `trigger`, `user_function`, `upload_file`, and `planner`) stay unavailable. Evidence, execution records, and report citations render the stored payload. Suggested agents are MiroMiro → Artifact Extraction / Technical Analysis, Paperguide → Entity Research / Validation, rtrvr → Browser Collector. Actual agent permissions remain operator-controlled.

rtrvr /agent is an unknown-effect operation requiring exact-task approval. It is never a harmless connectivity test. Its wrapper accepts only input and optional URLs; forces final response verbosity; disables continuation, saved custom tools, artifact reuse, cookie sync and event/VNC output; caps inline output at 200 KB; and sets a five-credit stop ceiling. This provider ceiling is not a promise that calls are free. Account usage checks can also be subject to provider limits/billing.

rtrvr documents one public entrypoint, `POST https://mcp.rtrvr.ai/`, for both MCP and a JSON body `{ tool, params }`. TraceGrid authenticates with `Authorization: Bearer` and the Netlify `RTRVR_API_KEY`. It does not put the key or a `deviceId` in the URL. The worker accepts JSON-RPC on that exact URL. The only direct HTTP tool body it sends is the account check `{ tool: "get_current_credits", params: {} }`. `agent`, `scrape`, `planner`, `act_on_tab`, page actions, schedules, triggers, `user_function`, and `upload_file` are not given fixed TraceGrid routes. Device-backed tools control the signed-in Chrome session and require an rtrvr subscription. Cloud skill reads remain `list_skills` and `get_skill` after MCP discovery. Enrichment (`rtrvr.enrich`, Bright Data datasets, and `rtrvr.webSearch`) runs inside an rtrvr plan and is not a separate TraceGrid connection or credential.

rtrvr's reserved `general` skill is injected into every rtrvr task. The tool-calling and skills documents confirm there is no per-request switch to turn it off. Named skills are read on demand through the MCP tools `list_skills` and `get_skill`. The same memory is also published as MCP resources at `rtrvr-skill://{id}`; TraceGrid does not open arbitrary `resources/read` calls. Skill writes, custom JavaScript tools, recordings, and Sheets workflows stay in the rtrvr account. The Agent API wrapper keeps tool mode off so a TraceGrid task cannot call the account's other MCP servers, custom tools, or sheets. TraceGrid does not copy rtrvr skills into its specialists or replace their mandatory Success and Failure tables. If `general` contains cross-agent history, use a dedicated provider account before giving a siloed specialist access to rtrvr's planner. TraceGrid sends only explicit task arguments, not other agents' configurations or learning records.

## Additional provider details

**Notte:** The supplied MCP client config is `https://api.notte.cc/mcp/` with `Authorization: Bearer ${NOTTE_API_KEY}`. That is the existing worker route: the Netlify key is sent as a Bearer token, and tools appear through live discovery. The supplied `npx skills add nottelabs/notte-skills -y -g` command was installed using its pnpm equivalent; the reviewed source commit was `839fd26e3954f34b3af60eb08e1e918e62e287bb`. The skills `notte-browser`, `notte-functions-build`, `notte-functions-doctor`, and `migrate-to-notte` are installed under `~/.agents/skills/`. PromptScript does not support global installation, so those four copies were skipped. The skills are coding-assistant guidance, not TraceGrid tool grants. No Notte CLI login, browser session, Function build/run, or paid call was performed. Anything API was not configured by this client snippet.

**NarrateAI:** The supplied command is a local Python stdio server, which cannot be spawned as a persistent service inside TraceGrid's managed Next.js app. The official MCP setup page's source documents `https://mcp.narrateai.app/mcp`. Its hosted mode uses `x-api-key`; `narrateai-mcp` 0.7.3 source confirms this. The app alias is `NARRATE_AI_API_KEY` (different from the local package's `NARRATEAI_API_KEY`). Direct requests send the app-granted key in the documented header. No shell execution or Python dependency was added to the app. An unauthenticated initialize request returned HTTP 401. After deployment, authenticated discovery succeeded and registered 18 usable tool contracts.

**Creator Insights:** The key is the TraceGrid app secret `CREATOR_INSIGHTS_API_KEY`. TraceGrid confirms that grant, then sends the value directly as `Authorization: Bearer` to the registered origin. Use `https://api.creatorinsights.in/mcp`; neither `https://backend.proshare.in/mcp` nor the separately advertised OAuth/SSE service is an automatic fallback. A later client snippet configures a local stdio server with `npx -y radix-creator-insights-mcp` and `CREATOR_INSIGHTS_TOKEN`. That package name is not in the public npm registry, so TraceGrid does not spawn it and does not substitute `CREATOR_INSIGHTS_TOKEN` for the granted key. The token value from that snippet was not stored. The direct connection needs no worker deployment.

**Search1API:** The hosted server is `https://mcp.search1api.com/mcp`. OAuth 2.1 is the preferred client flow. TraceGrid uses the documented API-key fallback directly: `Authorization: Bearer` from the app-granted secret `SEARCH_ONE_API_KEY`. No Netlify credential or signing key is needed. The key is not placed in `?apiKey=`. The local `npx search1api-mcp` package is not spawned. Documented tools are `search` and `news` (`query`), `crawl` and `sitemap` (`url`), and `trending` (`search_service`). They appear through live discovery, including the existing `initialize` handshake, and are not granted automatically. The direct connection needs no worker deployment.

**Rival Ads:** REST is `https://www.rivalads.io/api/v1` and MCP is `https://www.rivalads.io/api/mcp`. Both use `Authorization: Bearer` from `RIVAL_ADS_API_KEY`. The key is not placed in a URL. OAuth remains available for interactive clients; the worker uses the API-key path. `GET /api/v1/workspace` is the only harmless connection check. The other 23 operations cover the supplied OpenAPI routes, including cursor pagination with `limit` from 1 to 100. Saved ads use `PUT /api/v1/library/ads/{adId}`. Input schemas use bounded lengths supported by TraceGrid; the adapter independently checks path IDs and the worker checks IDs and region letters. Setting report-link passwords is not exposed because credentials cannot be passed as tool arguments. Monitor sync is enqueued and then polled. Writes, deletions, and public report-link changes require an approved task. The production worker does not include Rival Ads until that route is deployed.

**Tracetify:** The hosted server is `https://tracetify.com/api/mcp`. The supplied `npx -y tracetify-mcp` client is not spawned. The worker sends `Authorization: Bearer` from Netlify `TRACETIFY_API_KEY`. The key is not placed in a URL. An unauthenticated `initialize` and `tools/list` returned the server `tracetify` 0.5.1 and these 16 tools: `search_reports`, `read_report`, `start_trace`, `get_trace`, `unlock_report`, `gsc_overview`, `gsc_queries`, `gsc_pages`, `site_audit_start`, `site_audit_get`, `research_competitors`, `research_domain_overview`, `research_backlinks`, `research_keyword_volume`, `research_brand_lookup`, and `backlink_directories`. `search_reports` for photoai.com requires a key and returned unauthenticated. Free reads are `search_reports`, `read_report`, `get_trace`, `gsc_overview`, `gsc_queries`, `gsc_pages`, and `site_audit_get`. `start_trace` and `unlock_report` cost 10 credits; audits cost 3; competitor and keyword research cost 2; domain overview and backlinks cost 3; brand lookup costs 12; directory lists cost 8. Credit-spending calls need an approved task. The production worker does not include Tracetify until that route is deployed. Create the key at https://tracetify.com/dashboard/ai and store it as `TRACETIFY_API_KEY`.

**AnyToSpeech:** The supplied server is `https://anytospeech.com/api/mcp`. An unauthenticated call returns HTTP 401 with a Bearer challenge. Direct requests send `Authorization: Bearer` from the app-granted `ANY_TO_SPEECH_API_KEY`. OAuth scopes remain available for interactive clients. The separate upload route `/api/mcp/uploads` is not enabled. Tools appear through live discovery and are not granted automatically. Speech generation uses account credits. This direct connection needs no worker deployment.

**Flow:** The saved canonical endpoint is `https://api.chooseflow.ai/mcp`. Its unauthenticated JSON-RPC initialize response documents `Authorization: Bearer <token>` for a Flow API key. TraceGrid uses the app-granted `CHOOSE_FLOW_API_KEY` in that header and never uses the query-token alternative. Discovery does not authorize LinkedIn messages or account mutations.

**Tough Tongue:** The official [MCP documentation](https://github.com/tough-tongue/toughtongue-skills) specifies Streamable HTTP at `https://api.toughtongueai.com/api/public/mcp` and Bearer PATs for unattended access. TraceGrid uses the existing app alias `TOUGH_TOUNGE_API_KEY` exactly as bound. Voice scenarios, sessions, evaluations, analytics, calls, and meetings may appear in discovery; none are executed by a connection check. Registry installation creates no agent grants.

**SiteBeacon:** Contracts were reviewed against the official developer page and `@kumokodo/sitebeacon-mcp` 0.3.3 (package shasum `5e2ddb6376692d44acbaf2b45dfdb0198522384f`). The prepared worker calls the REST API directly; no stdio package runs in production.

| Operation | Method and path | Credits / behavior |
| --- | --- | --- |
| Account check | GET /api/agent/me | Free; sole connection probe |
| Search | POST /api/agent/search | 2; refunded on failure; explicit task approval |
| Stored search list / result | GET /api/agent/searches and /:searchId | Free; reuse before another paid search |
| Lead read | GET /api/agent/lead | Free tool requires findEmail=false |
| Email enrichment | GET /api/agent/lead | Separate approved operation requiring findEmail=true; 1 only if found |
| Analysis / outreach draft | POST /api/agent/analyze | 1; explicit task approval |
| CRM list / read | GET /api/agent/leads and /:leadId | Free; retain suppressed and outreachStatus fields |
| CRM save / update | POST /api/agent/leads; PATCH /api/agent/leads/:leadId | Free writes still require approval |
| Find contact | POST /api/outreach/find-contact | 1 for found email or 2 for social hunt; no automatic sending |
| Outreach status | POST /api/outreach/status | Free write; no-thanks is permanent suppression; clear does not unsuppress |
| AI visibility | POST /api/outreach/aivis | 3 per category/city/language; provider caches 30 days |
| Website audit | POST /api/ai/website-audit | 2; unavailable because it may require 3 minutes |

Website audit is recorded with `available=false`; grants, adapter dispatch and the worker route all block it. It requires a durable background job path before enabling it, since the current runtime has a 30-second task deadline and the prepared route a 60-second maximum. No paid audit is started and then retried after timing out.

SiteBeacon record IDs are single bounded path segments. Unknown arguments, duplicate query keys, credential arguments and suppression overrides are rejected. The adapter verifies the reviewed schema, binding, availability, effect and harmless-test classification at dispatch. Searches are limited by the provider to 20/minute, analysis to 30/minute, others to 100/minute. The worker preserves numeric Retry-After for HTTP 429 and performs no automatic retries. Provider credit balances and membership enforce account/team billing.

## Verification and installation

Recovery verification on 2026-09-23: 92 automated tests passed; lint had zero errors and one existing generated warning; production build succeeded. TypeScript checking reported only the four pre-existing generated authentication/credential errors. The worker verification key matches the app's granted signing key.

Expansion verification on 2026-09-23: 98 automated tests passed; lint has zero errors and one existing generated warning; production build succeeded. TypeScript checking still reports only the four existing platform errors. Nine provider entries are durably installed, with 18 reviewed REST contracts (17 enabled; the website audit unavailable). Authenticated Preview checks confirm the four additions, unchanged grants and invocation counts, and persistence after reload. Desktop and 390px mobile checks found no browser runtime errors or horizontal overflow.

After the approved deployment, authenticated checks were run through the real worker. Seven connections are Connected with 75 usable contracts. Creator Insights rejected its credential, and Paperguide MCP still lacks its separate OAuth token. No paid collection task, browser session, narration job, lead search, CRM mutation or outreach send was performed. Account/usage probes and MCP handshakes/discovery were the only provider operations.

| Connection | Verified result | Usable tools |
| --- | --- | --- |
| MiroMiro MCP | Authenticated initialize and tools/list | 9 |
| Paperguide API | Authenticated account usage check | 2 |
| rtrvr MCP | Authenticated initialize and tools/list | 23 |
| rtrvr Agent API | Authenticated current-credit check | 1 |
| Notte MCP | Authenticated initialize and tools/list | 8 |
| NarrateAI MCP | Authenticated initialize and tools/list | 18 |
| SiteBeacon API | Authenticated free account check | 14; website audit remains disabled |
| Creator Insights MCP | HTTP 401 with the configured provider credential | 0 |
| Paperguide MCP | Separate OAuth token not configured | 0 |

Live discovery exposed two TraceGrid compatibility issues that were corrected: schema redaction now preserves credential *field definitions* while continuing to redact literal defaults/examples and reject credential arguments; discovery pages now have a bounded 25-second timeout because rtrvr exceeded the previous 10-second window. Generic provider-output redaction remains unchanged. The runtime response serializer preserves the vetted tool schemas, and credential errors for worker-backed MCP connections correctly point to Netlify.

Deployment verification: 100 automated tests passed; production build succeeded; lint has no errors; TypeScript still reports only the four existing platform errors. Production request controls rejected unsigned, expired-signature, browser and disallowed-destination requests. Authenticated registry reloads confirmed successful tool persistence, unchanged agent grants and no new execution records.

## References

- https://miromiro.app/api/mcp
- https://helpcenter.paperguide.ai/mcp/connect-and-manage
- https://helpcenter.paperguide.ai/api
- https://helpcenter.paperguide.ai/api-search
- https://helpcenter.paperguide.ai/api-usage
- https://rtrvr.ai/docs/agent
- User-supplied rtrvr attachments
- https://github.com/nottelabs/notte-skills
- https://api.narrateai.app/mcp (hosted URL appears in the raw page source)
- https://pypi.org/project/narrateai-mcp/0.7.3/
- https://sitebeacon.ai/developers
- https://www.npmjs.com/package/@kumokodo/sitebeacon-mcp/v/0.3.3
- https://creatorinsights.in/product/mcp (OAuth/SSE documentation; supplied Bearer API is configured separately)
