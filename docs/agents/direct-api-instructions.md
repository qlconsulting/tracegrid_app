# Direct API instructions

Call rules for the collector bases and for artifact extraction. Secret values are not in this file. Do not invent endpoints, hosts, or argument names. Do not vendor provider samples or OpenAPI examples.

Each sub-agent makes one call. A successful base result does not stop the run: the mission commander’s assigned tools still run. Commander-selectable SocialCrawl and Scrape Creators catalogs are not these base calls.

## Public page collection (`a3`)

Collector. Source modules: `lib/tracegrid/agents/public-page-initial.ts` and `lib/tracegrid/agents/base-tool-registry.ts`. One rtrvr call comes first. It is not all three providers on every run.

### rtrvr

Auth is the existing server-side `RTRVR_API_KEY` bearer.

- Public page text: `POST https://api.rtrvr.ai/scrape`. Cancel is `POST /scrape/cancel`. A repeated trajectory is read with `GET /executions/{trajectoryId}` and is not posted again.
- Signed-in browser only: `POST https://mcp.rtrvr.ai` with `scrape` (extension when a device is required, otherwise cloud or `cloud_scrape`), `get_page_data`, or `get_browser_tabs`.
- Planned multi-step run only: `POST https://api.rtrvr.ai/agent` with `response.verbosity` `final`. Cancel is `POST /agent/cancel`.

Registered names: `rtrvr-scrape`, `rtrvr-signed-in`, `rtrvr-agent`. One surface.

### Notte

Next, only when rtrvr did not return the page, or when the run has a query and no URL. Auth is the existing server-side `NOTTE_API_KEY` bearer. Base `https://api.notte.cc`.

- `POST /scrape` for a URL rtrvr did not collect. The body sends `url`, `only_main_content` false, `scrape_links` true, and `scrape_images` false, plus `instructions` when the mission asks for a specific extract.
- `POST /search` when the run has a query and no URL.
- `GET /audit-events` only when the run asks for the Notte account trail. It is not called while collecting a page.

Registered names: `notte-scrape`, `notte-search`, `notte-audit`. Only the shape asked.

### Search1API

Next, and only for the call the run needs. Auth is the existing server-side `SEARCH_ONE_API_KEY` or `SEARCH1API_KEY` bearer. No token is stored in the catalog.

- `POST https://api.search1api.com/crawl` after rtrvr and Notte scrape have not returned that URL.
- `POST https://api.search1api.com/screenshot` only when the run needs a visual. The png is kept with the page evidence.
- `POST https://api.search1api.com/trending` only when the run asks for trending topics. `search_service` is `github`.
- `POST https://api.search1api.com/sitemap` only when the run needs the link set for a URL.
- `POST https://api.search1api.com/ask` when the run has a question and no URL. A completed request is not retried.
- `POST https://api.search1api.com/search` when the run has a search query. `search_service` is `google`.
- `POST https://api.search1api.com/news` only when the run asks for news. The body matches search, with `search_service` `google`. There is no `news_service` field.

Registered names: `search1-crawl`, `search1-screenshot`, `search1-trending`, `search1-sitemap`, `search1-ask`, `search1-search`, `search1-news`. One shape.

TraceGrid’s existing MCP assignment follows these calls. A successful base result does not remove it.

## Public social monitoring (`a4`)

Collector. Conductor label: Signal Monitor. Source modules: `lib/tracegrid/agents/signal-monitor-base.ts` and `lib/tracegrid/agents/base-tool-registry.ts`.

### Creator Insights

Direct registration is unset. No tool name or request schema is in the repo. `creator-insights-mcp` at `https://api.creatorinsights.in/mcp` stays a supplemental MCP connection. It is not a base call.

### SocialCrawl

Base `https://www.socialcrawl.dev/v1`. Header `x-api-key` from `SOCIALCRAWL_API_KEY`. A mission names one platform and only that feed is called. Pages send `pagination.next_cursor` back as `cursor` and stop when `has_more` is false.

| Platform | Path |
| --- | --- |
| TikTok | `GET /v1/tiktok/profile/videos` |
| Instagram | `GET /v1/instagram/profile/posts` |
| YouTube | `GET /v1/youtube/channel/videos` |
| X / Twitter | `GET /v1/twitter/user/tweets` |
| Facebook | `GET /v1/facebook/profile/posts` |
| LinkedIn | `GET /v1/linkedin/profile/posts` |
| Reddit | `GET /v1/reddit/profile/posts` |
| Threads | `GET /v1/threads/user/posts` |
| Bluesky | `GET /v1/bluesky/user/posts` |
| Truth Social | `GET /v1/truthsocial/user/posts` |
| Kwai | `GET /v1/kwai/user/posts` |
| Twitch | `GET /v1/twitch/user/videos` |
| Rumble | `GET /v1/rumble/channel/videos` |
| Pinterest | `GET /v1/pinterest/board` only when the mission passes a board URL |

Snapchat, Kick, Spotify, and Apple Music have no creator post feed and stay off this switch. Apple Music is catalog-only, not this switch: `GET /v1/apple_music/search` (query and type song, album, or artist; one page, no cursor or offset), `GET /v1/apple_music/artist`, `GET /v1/apple_music/album`, and `GET /v1/apple_music/track`. A record sends id or url, exactly one. The id is the numeric segment at the end of a music.apple.com link.

Registered feed names: `socialcrawl-tiktok` through `socialcrawl-pinterest`. Pinterest only with a board URL.

### Scrape Creators searches

The five base searches are at `https://api.scrapecreators.com`. Header `x-api-key` from `SCRAPE_CREATORS_API_KEY`. The key is not placed in the URL. `scrapecreators-mcp` stays supplemental. The commander REST catalog is not on the base run.

- `GET /v1/reddit/search`
- `GET /v1/youtube/search`
- `GET /v1/tiktok/search/keyword`
- `GET /v2/instagram/reels/search`
- `GET /v1/linkedin/search/posts`

Registered names: `scrapecreators-reddit-search`, `scrapecreators-youtube-search`, `scrapecreators-tiktok-search`, `scrapecreators-instagram-search`, `scrapecreators-linkedin-search`.

Account routes are not mission collection. They run only when the run asks for the Scrape Creators account trail: `GET /v1/account/credit-balance`, `GET /v1/account/get-api-usage`, `GET /v1/account/get-daily-usage-count`, `GET /v1/account/get-most-used-routes`. `GET /v1/tiktok/user/audience` is not a base call.

The mission commander’s relevant tools are still attempted after these base tools. That follow-on is not the whole SocialCrawl catalog.

## Entity Discovery (`a5`) and Entity Research (`a7`)

Both are collectors. Conductor labels: Entity Discovery Agent (`a5`) and Entity Research Agent (`a7`, contract name Entity and record research). There is no roster agent named Entity Search.

Entity Discovery calls LeadOcean over REST. Entity Research does not. Both call Tracetify and LocalTry. CreatorLookup is Entity Discovery only.

## LeadOcean (`a5` only)

REST base `https://api.leadocean.io`. Header `x-api-key` from `LEADOCEAN_API_KEY`. Never put the key in the URL. A 403 is a missing scope (`search` or `enrich`), not an empty result. Do not invent paths. Entity Research does not use this client.

Register one operation per shape. Prefer the canonical path over the flat alias, and GET over POST unless the filter set will not fit a query string. POST is the same operation.

- People search: `GET /v1/people/search`. Alias `GET /v1/search` is not a second call.
- Company search: `GET /v1/companies/search`. Alias `GET /v1/search/companies` is not a second call.
- Free company count with breakdowns: `GET /v1/companies/count`. No rows.
- People at one company: `GET /v1/companies/{domain}/people`. Thin records. No contact points. Same depth cap and signed cursors as search.
- Enrich one person: `GET /v1/people/enrich`. Exactly one of `linkedin_url`, `email`, `phone`, `person_id`.
- Phones only: `GET /v1/people/phone`. Exactly one identifier. Same one-record lookup.
- Enrich one company: `GET /v1/companies/enrich`. Exactly one of `domain` or `linkedin_url`.

`/v1/enrich` and `/v1/company` are aliases. Do not call both.

Records, not requests. A page of 25 people costs 25. An enrichment costs 1 even when nothing is found. `reveal_email` adds every email and phone at no extra record. `count=true` with `limit=1` is free: empty `data`, `meta.countOnly` true, `credits` 0. An empty array there is not “no matches.” Company search already carries `meta.total` from the first page. Rejected requests are not counted.

`person_id` is on each search row at `meta.source_ids.person_id`. Digits only. Send it back to enrich that record. `person_group_id` is compared, never looked up. About a fifth of people have no LinkedIn URL. Two different 404s: unknown id, or the person exists but has no enrichable identifier. Do not retry the second. `503` `no_source` is not a 404.

Pass `meta.nextCursor` back unchanged. Do not store or edit a cursor. Depth cap is 10,000 rows; then `meta.depthCapped` is true and no further cursor is issued. Narrow the filters. Do not page harder.

Employer-side filters that match more than 50,000 companies are named in `unsupportedFilters` and the total is `null` with `totalWithheld`. That is not zero. People-search `keywords` is the person’s own text and is never dropped.

Search `verified` is an upper bound. Enrichment is the per-address verdict. Personal addresses are not self-verified. `has_phone` false means none are held, not that the lookup failed. `dnc` null means unknown, never safe to call.

Four contact doors, one shape each. GET only. POST is the same call. Each costs one record, including a negative answer, because it is the same lookup as enrich. Do not call all four, or enrich plus a door, unless the mission asks for that shape. Search flags `has_email`, `email_status`, `email_type`, and `hasPhone` answer “is there one” without spending a record.

Send exactly one identifier. `contact_id` and `person_id` are the same field. Never send both. The other three doors return `success` and `data` only. No `meta`. Throttle state is in `X-Quota-*` and `X-RateLimit-*`.

- `GET /v2/people/email/work`: one current-employer address whose status is `verified`, `catch_all_valid`, or `catch_all`. `work_other` and untested addresses are never returned. `data` null means none qualify. It does not mean there is no work email. A 404 means no person record.
- `GET /v2/people/email/personal`: a list, no status field. Invalid, spam-trap, abuse, disposable, risky, and role addresses are withheld. An empty list means none held. A 404 means no person record. Personal addresses are not self-verified.
- `GET /v2/people/phone`: numbers best-first. `found` false means none held. `dnc` is not published. Its absence is not clearance to call. `type` is not a closed enum. `person_id` in the body is the id you sent, echoed back.
- `GET /v2/people/reverse`: `email` or `phone`, never both. Returns identity, not the full profile. This door does return `meta`. `matched_in_record` false means the person was matched but the record does not list that point. It does not mean nobody was found. A 404 means no person holds that point. `person_group_id` is compared, never sent back as a key.

Reference reads are free, unauthenticated, and not called on every entity search.

- `GET /v1/filters`, `GET /v1/filters/people`, `GET /v1/filters/companies`
- `GET /v1/enums`, then `GET /v1/enums/{name}?q=` to find an exact filter string. `limit` default 200, max 500. Names: `industry`, `company_type`, `employee_range`, `funding_type`, `job_function`, `job_level`, `continent`, `sales_region`, `country`, `seniority`, `email_type`, `reachable`, `email_status`, `tech_category`, `naics_sector`. Do not invent a label.
- `GET /coverage`: dataset fill by sales region and country. Read `computedAt`. A 202 with `data` null means not computed yet. Retry once after a minute. It is not an empty dataset.

Exports are not a base call. Rows bill like search and are reserved up front. Call them only when the mission asks.

- `GET /v1/exports/columns` is free and needs no key. Read it before choosing columns.
- `POST /v1/exports` starts one async people CSV. `filters` is a people-search set without `cursor`, `limit`, `count`, or `facets`. `limit` is 1–50,000. Preset `search` is the thin row. Preset `full` needs the enrich scope. One export runs per account. Others queue.
- Poll `GET /v1/exports/{id}` using `pollAfter`. A 404 means that export is not this account’s.
- Download `GET /v1/exports/{id}/download` only when `status` is `done`. The signed `t` on `downloadUrl` needs no key. Do not put the API key in that URL. A 409 means it is still running. A 410 means the file expired. The file lasts 7 days. A fresh link lasts 24 hours and is free.
- `DELETE /v1/exports/{id}` cancels a queued or running export. A queued one never runs and releases its reservation. A running one stops at the next checkpoint. Rows already written stay billed and downloadable.
- `GET /v1/exports` lists newest first.
- Honor 400, 402, 403, and 429. Do not retry a ceiling or an unsupported filter.

AppSumo License Tier 5. When a response header or a 402 or 429 disagrees, the live response wins.

- Search records: 25,000,000 per month. Lower tiers use a 5-hour window. This plan does not.
- Enrichments: 1,000,000 per day. A contact door counts as an enrichment.
- CSV export: 150,000 rows per day, and still only when the mission asks. The API also caps one export at 50,000 rows.
- Rate: 200 requests per second. Thirty-two in flight can exceed that if calls return quickly, so pace LeadOcean under 200 per second.

Do not call `/v1/account`, `/v1/usage`, or the export routes unless the mission asks for that account or export. Hosted MCP `https://api.leadocean.io/mcp` is supplemental, not the base list.

Honor `Retry-After` on 429. A 402 on a free account is spent. A paid account past its records is paced, not cut off, until reset (`meta.notice`, `X-Quota-State`).

## Tracetify (`a5` and `a7`)

No REST API. The only connection is the hosted MCP server already registered as `tracetify-mcp`. Do not invent REST paths, a base URL, or an HTTP client.

Both agents share one 500-credit pool. One tool call per sub-agent. Free reads go first. A credit tool runs only when the mission needs that answer and the free path is empty or stale. Cached results are free. Do not fan paid tools across 32 sub-agents. LeadOcean remains the REST base for Entity Discovery only.

Free:

- `search_reports` — first call for how a product, competitor, or domain grew. Returns slugs.
- `read_report` — read one slug. Cite it. If timeline fields are locked, do not guess them.
- `get_trace` — poll a `start_trace` every 10–15 seconds. When status is `done`, call `read_report`.
- `gsc_overview` — own site only, before any SEO change. Requires Search Console connected at tracetify.com/dashboard/gsc. The tool reports when it is not.
- `gsc_queries` — own ranking keywords, position, clicks, CTR. Use for queries at position 5–20.
- `gsc_pages` — own pages by search performance, including high-impression low-CTR pages.
- `site_audit_get` — poll `site_audit_start`. Work findings by severity.

For the user’s own site, prefer `gsc_*` over `research_domain_overview`.

Quote the price before a credit call when the tool returns a confirmation or cost field. `unlock_report` is stricter: read `timelineLocked.cost` from `read_report`, quote that exact price, and call it only after Quintin explicitly agrees. Unlocking an already-unlocked report does not charge again.

- `start_trace` — 10. Only when `search_reports` finds nothing, or the mission asks for fresh data. Returns a fresh cached report free. Then poll `get_trace`.
- `unlock_report` — 10, only after explicit agreement.
- `site_audit_start` — 3. After a deploy. Price is on the confirmation field before any charge. Then poll `site_audit_get`.
- `research_competitors` — 2. If a result already has a growth report, `read_report` instead of tracing. Free when that domain was already read with `research_domain_overview`.
- `research_domain_overview` — 3. Any domain’s estimated traffic and keywords. Cache lasts a week. Not for the user’s own site.
- `research_backlinks` — 3. Cache lasts a week. Pair with `backlink_directories` when the mission wants places to get listed.
- `research_keyword_volume` — 2. Up to 10 keywords. Omit `location_code` for worldwide volume. Cache lasts a week for the same set.
- `research_serp_breakdown` — 3. One keyword, one market, top 10. Cache lasts a week for the same keyword and market.
- `research_competitor_ads` — 3. Meta and Google separately. `null` means that source was not checked. An empty list means it was checked and found nothing. Cache lasts a week.
- `research_brand_lookup` — 12. AI citation visibility. Cache is free.
- `backlink_directories` — 8 once per day per account. Repeat calls the same day are free.

AppSumo 5-code plan. The balance is a one-time pool. It does not refill.

- 500 credits, never expire.
- About 50 fresh competitor traces if the pool is spent only on `start_trace` at 10 credits each. Other credit tools draw from the same 500.
- Lifetime Library Pass: the 350+ library reports are already unlocked. Read those with `read_report`. Do not call `unlock_report` on a library report.
- SEO agent and research tools are included. Access is not the same thing as free calls. Research tools still spend credits unless the result is cached.
- A live balance from the tool wins over this static 500.

`competitor-research` and `gsc-seo-optimizer` call these tools. They do not add another API.

## LocalTry (`a5` and `a7`)

No REST API. The connection is the existing MCP server `localtry-mcp` at `https://mcp.localtry.com/mcp`. Auth is the saved OAuth token. Do not invent a base URL, an API key, or a REST client. The workspace comes from the token and is not a caller argument.

Pre-register one tool: `run_social_research`.

- `query` is required, 2–500 characters.
- `platform` is `web`, `instagram`, `facebook`, `tiktok`, `youtube`, `reddit`, `linkedin`, `pinterest`, `bluesky`, or `x`. Default `web`. One platform per call.
- The server saves the search in the workspace, so the call is a write and needs an approved task.
- One call per sub-agent.

Do not register the rest of the CRM catalog. That includes `create_or_update_crm_record`, `create_workflow_agent`, `request_workspace_customization`, `restore_workspace_version`, `run_workflow`, `run_localtry_command`, and the workspace read tools.

## CreatorLookup (`a5` only)

There is no roster agent named Entity Search. `search_creators` is the only base call. One call per sub-agent. Filters match the web app: platforms, follower ranges, locations, languages, audience demographics, hashtags, topics, bio keywords, and performance metrics. Argument names were not published with the package. Do not invent them.

Do not register `run_export`, `list_search_history`, `get_history_data`, or `get_credit_balance` as base calls. `run_export` charges credits. Those four stay off a normal discovery run.

The documented local client is `npx -y @creatorlookup/mcp`. That package is not in the public npm registry and is not spawned. The hosted server the app registers is `https://creatorlookup.com/mcp`. The credential name is `CREATORLOOKUP_API_KEY`. Auth is a Bearer token or the `X-CreatorLookup-API-Key` header. The value still comes only from `CREATORLOOKUP_API_KEY`. Do not write a key value into the repo.

## Artifact extraction (`a8`)

This agent is extraction, not a collector. MiroMiro REST is the primary base. CustomJS MCP is the second base.

### MiroMiro

Direct GET calls. `miromiro-mcp` stays supplemental. Base `https://miromiro.app/api/v1`. Every call is `GET` with `url`. Auth is `Authorization: Bearer` from the existing granted secret `MIRO_MIRO_API_KEY`. Do not add a second env name, and do not put the key in the URL or the source. Do not vendor sample clients or example responses.

One shape per sub-agent. Call the shape the mission asks for. Do not call all nine on every page. `fields` trims the body and does not change the price.

- `GET /brand` — 15 credits. Start here for identity. Gate automatic use on `confidence`: at or above 0.8 the site declared it; at or below 0.4 it is mostly inferred. Show `signals.explanation` to a person.
- `GET /extract` — 10 credits. `format` is `json` (default), `css`, `tailwind`, or `dtcg`. The three artifact formats ignore `fields` and omit `usage`; read `X-Quota-*`. When `colorSchemes` is both light and dark, do not treat the most-used color as the background.
- `GET /code` — 25 credits. `framework` is `tailwind` (default), `html`, `jsx`, or `vue`. `section` is `hero`, `header`, `footer`, `pricing`, `features`, `testimonials`, `faq`, or `cta`. `selector` wins over `section`. Omit both and the hero is chosen; pass that returned selector back. A 404 lists the sections that exist. `name` only renames a JSX component and costs 0 on a cached section. `theme=dark` costs nothing extra. `summary.truncated` means the section passed 400 elements: call again with a narrower selector. `summary.styledCoverage` well below 50 means retry once with `render=true`.
- `GET /images` — 1 credit. `source` `file` means the URL was itself an image.
- `GET /svg` — 1 credit. `inline` carries paste-ready code. `file` carries a URL.
- `GET /fonts` — 5 credits. `demo` true is a foundry trial cut, not the usable face. `note` is returned even when `fields` omits it.
- `GET /videos` — 1 credit. `embed` and `platform` are players, not files. A platform URL is answered from the URL alone, and `render=true` is ignored. JavaScript players need `render=true`.
- `GET /audio` — 1 credit. JavaScript players need `render=true`.
- `GET /lottie` — 3 credits. Most animations are injected at runtime, so use `render=true` when the static result is empty. `source` is `lottie-player`, `dotlottie-player`, `data-attr`, or `json-ref`.

`render=true` adds 5 credits and runs the page in a browser. Cache hits stay free. A thin static result includes `hint`: retry that URL once with `render=true`. If the rendered call still has `hint`, do not retry. A free key has 5 renders a month; after that `render=true` runs static and `usage.renderSkipped` says so. It is not a 402. `render_requires_plan` is not returned.

A target 401, 403, or 406 on a plain call can be rescued once in the browser at no charge (`usage.renderRescue`). If the message says the browser was refused too, do not retry.

`fresh=true` skips the 24-hour cache, is charged, and replaces the cached copy. Default repeats of the same endpoint, URL, `render`, `framework`, and `selector` are free. `usage.cached` true, or `X-Cache: HIT`, costs 0 extraction credits and still counts toward the per-minute rate.

`screenshot` requires `render=true`. `true` is 1440x900. `full` is the page. No extra credits. The image URL lasts 7 days.

Branch on `data.code`, not the English message. Keep `X-Request-Id`. Failed calls are never billed.

- 400 `invalid_request`: do not retry the same arguments.
- 401 `invalid_api_key`: do not retry.
- 402 `billing_issue`: do not retry. Do not open `topUpUrl`. Relay it to Quintin.
- 403 `target_blocked`: one `render=true` retry, unless the browser was also refused.
- 404 `not_found`: on `/code`, pick a selector from the listed sections. Otherwise the page is missing.
- 406 `target_error`: the page is not missing. One `render=true` retry.
- 408 `target_timeout`: the target exceeded 15 seconds. One retry.
- 422 `unprocessable_content`: the URL is a file or data, not a page. Use the matching asset endpoint, or another `/code` selector.
- 429 `rate_limited`: wait the seconds in `statusMessage`. There is no `Retry-After`. The window is 60 seconds per endpoint.
- 429 `quota_exceeded`: do not retry. A call that costs more than the remaining credits is refused before it runs. A cache hit still returns.
- 500 `internal_error`: one retry.
- 502 `target_error`: one retry.
- 503 `target_unreachable`: do not keep retrying. `render_unavailable`: retry once without `render`.

AppSumo License Tier 4. Live `X-Quota-*`, `usage.remaining`, and `usage.packCredits` win over these numbers.

- 3,000 one-time API credits.
- 2,000 API credits per month.
- The unlimited rows on the deal (Lottie, SVG, design tokens, design system, site text, code export, Elementor) are product exports. They do not make the nine API calls free. Each call still costs its listed credits.
- Do not assume the free 300-credit developer allowance.

### CustomJS

Second base, after MiroMiro. The connection is the existing MCP server `customjs-mcp` at `https://mcp.customjs.space/customjs/mcp`. Auth is the granted secret `CUSTOM_JS_API_KEY` as `x-api-key`. Do not add another env name, and do not put the key in the URL. Do not build a second REST client for this base. The REST API and the HTML page host stay available. They are not this base.

One tool call per sub-agent. Call one only when the mission asks for that shape. Do not run the list after every MiroMiro call.

- `customjs_scrape_html` — JavaScript-rendered HTML.
- `customjs_screenshot` — full-page screenshot.
- `customjs_html_to_pdf` — HTML to PDF.
- `customjs_markdown_to_pdf` — Markdown to PDF.
- `customjs_list_html_pages` — list hosted pages.
- `customjs_host_html_page` — publish or update one hosted page by name. Needs an approved task.

Leave `customjs_delete_html_page` and `customjs_run_code` off this base. Delete only when the mission asks to delete a page. `customjs_run_code` only when the mission asks to run sandboxed JavaScript, and only with an approved task. `customjs_help` is not a collection call.

AppSumo License Tier 3. A live limit wins over these numbers.

- 500 requests per day. Pace the extraction calls under that.
- 40 hosted pages. Do not publish a 41st.
- 1 custom domain.
- JavaScript execution, PDF generation, and unlimited bandwidth are included.
- Forms: 59. Form responses: 15,000 per month. Mail hooks: 40. Incoming email: 500 per day. Those are not extraction calls.

## World Monitor (`a7` and `a9`)

The repo assigns World Monitor to Entity and record research (`a7`) and Local context (`a9`). It is not a public-page, social, or entity-discovery base. The registered connection is MCP at `https://worldmonitor.app/mcp`. The direct REST host is `https://api.worldmonitor.app`. Auth on the domain services is `X-WorldMonitor-Key` from `WORLDMONITOR_API_KEY` (alias `WORLD_MONITOR_API_KEY`). `X-Api-Key` is an accepted alias. Do not send the user key as a bearer token or in the query string. Do not put a key value in the repo. A browser `wm-session` cookie is not a TraceGrid server credential. OAuth bearer is for MCP (`/api/mcp`), not these REST routes. A valid key is not proof of PRO. PRO-gated routes still need an entitled key or a Pro Clerk bearer. Anonymous reads cover public data only.

Paths are versioned as `/api/<domain>/v<major>/<operation>`, except shipping, which is `/api/v2/shipping/...`. Pin the path. Ignore response fields you do not recognize. A `Link` with `rel="deprecation"` on a current response points at the versioning policy. It is not a retirement notice. A deprecated operation also sends `Deprecation` and `Sunset`. Stop calling it after `Sunset`. A `v1` in the path does not mean the operation is deprecated.

`POST /api/batch/v1/execute` runs up to 20 documented GET operations in one request. Each operation uses the batch credentials and counts against rate limits on its own. Query strings pass through, including `jmespath`. A response over 1 MB for one operation is `response_too_large`. Nested batches are refused.

`CompanyMonitoringService` is published as a contract and is not routed. Those paths do not return a service response. Do not call them.

MCP and REST are different catalogs. A REST route is MCP-exposed only when a tool registry names that exact method and path. These REST routes are not the MCP tool of the same subject: `GET /api/conflict/v1/list-acled-events` (not `get_conflict_events`), `GET /api/cyber/v1/list-cyber-threats`, `GET /api/infrastructure/v1/list-service-statuses`, `GET /api/supply-chain/v1/get-critical-minerals`, `GET /api/research/v1/list-arxiv-papers`, `GET /api/research/v1/list-trending-repos`, `GET /api/research/v1/list-hackernews-items`, `GET /api/aviation/v1/list-airport-delays`, and `GET /api/aviation/v1/get-flight-status`.

`GET /api/displacement/v1/get-displacement-summary` reads the current snapshot only. Omit `year` or use `0` for the latest data. `summary.year` is the data year and can precede the calendar year. An explicit year must be an integer from 1951 through the current year. An invalid year is `400` before a cache read. A year is available only when it matches the seed's data year. This is not a historical archive. A missing, unreadable, or nonmatching snapshot returns `dataAvailable` false, `fetchedAt` 0, and an empty summary, with caching disabled. The call does not fetch UNHCR.

`GET /api/conflict/v1/list-acled-events` reads the snapshot only and does not fetch ACLED on demand. The producer targets the latest 30 days. Country and date filters cannot retrieve history outside that snapshot. Omit `country`, `start`, and `end` for the full geographic snapshot. Filter by ISO alpha-2 or country name. Non-default queries use inclusive Unix-millisecond bounds. An unset start defaults to midnight UTC 30 days ago. An unset end defaults to now. `page_size` and `cursor` are accepted no-ops. Rows without valid coordinates are omitted. A missing or unreadable seed returns `events` empty with caching disabled. An empty result does not mean no conflict occurred. A credentialless direct call is rejected.

### aviation

- `GET /api/aviation/v1/list-airport-delays`. ListAirportDelays retrieves current airport delay alerts.
- `GET /api/aviation/v1/get-airport-ops-summary`. GetAirportOpsSummary returns watched-airport operational health, including delay percentages, average delay minutes, cancellation rates and closure status.
- `GET /api/aviation/v1/list-airport-flights`. ListAirportFlights returns recent arrivals and departures with direction and limit filters, status and carrier. PRO-gated. Requires an active Pro subscription.
- `GET /api/aviation/v1/get-carrier-ops`. GetCarrierOps returns delay and cancellation metrics grouped by carrier. PRO-gated. Requires an active Pro subscription.
- `GET /api/aviation/v1/get-flight-status`. GetFlightStatus looks up the current status of a specific flight. PRO-gated. Requires an active Pro subscription.
- `GET /api/aviation/v1/track-aircraft`. Track an aircraft by ICAO24 hex or callsign within map bounds, returning position observations, altitude, speed, source and update time for flight monitoring.
- `GET /api/aviation/v1/get-youtube-live-stream-info` (deprecated). GetYoutubeLiveStreamInfo names a YouTube video (title and channel name) through YouTube oEmbed. Channel live detection is retired: a channel-only query returns error "channel_live_detection_retired", and the channel, is_live and hls_url fields are deprecated.
- `GET /api/aviation/v1/search-flight-prices`. Search per-person flight price offers by route, dates and cabin, with indicative-price and provider status. PRO-gated. Requires an active Pro subscription.
- `GET /api/aviation/v1/list-aviation-news`. ListAviationNews retrieves filtered aviation news articles.
- `GET /api/aviation/v1/search-google-flights`. Search Google Flights itineraries by route and dates, with cabin, stops, airline and passenger filters, returning flight legs, duration and availability status.
- `GET /api/aviation/v1/search-google-dates`. SearchGoogleDates finds the cheapest travel dates across a flexible date range via Google Flights.

### batch

- `POST /api/batch/v1/execute`. ExecuteBatch runs a bulk batch of up to 20 read (GET) operations concurrently in one round trip and returns per-operation statuses and bodies. Use it instead of looping single calls when acting on many items; add a per-operation ?jmespath= projection to keep each body small.

### climate

- `GET /api/climate/v1/list-climate-anomalies`. ListClimateAnomalies retrieves temperature and precipitation anomalies from ERA5 data.
- `GET /api/climate/v1/list-climate-disasters`. ListClimateDisasters retrieves climate-relevant disaster events from seeded data.
- `GET /api/climate/v1/get-co2-monitoring`. GetCo2Monitoring retrieves seeded NOAA greenhouse gas monitoring data.
- `GET /api/climate/v1/get-ocean-ice-data`. GetOceanIceData retrieves seeded Arctic sea ice, sea level, and ocean heat indicators.
- `GET /api/climate/v1/list-air-quality-data`. ListAirQualityData retrieves recent PM2.5 station data from the shared air-quality seed.
- `GET /api/climate/v1/list-climate-news`. ListClimateNews retrieves latest climate/environment intelligence headlines from seeded RSS feeds. Empty items with fetched_at=0 or data_available=false means the seed snapshot is unavailable/degraded, not that there are confirmed zero headlines.

### company-monitoring

Not routed. Listed so the paths are not guessed into a live call.

- `POST /api/company-monitoring/v1/create-monitored-company`. Creates an account-scoped monitored-company record. Requires company_monitoring:write; runtime remains disabled until dependency #6003 passes.
- `POST /api/company-monitoring/v1/update-monitored-company`. Applies a bounded patch to an account-scoped monitored-company record. Requires company_monitoring:write; runtime remains disabled until dependency #6003 passes.
- `POST /api/company-monitoring/v1/set-monitored-company-state`. Transitions an account-scoped monitored company between active, paused, and removed states. Requires company_monitoring:write; runtime remains disabled until dependency #6003 passes.
- `POST /api/company-monitoring/v1/import-monitored-company-batch`. Imports up to 100 normalized account-scoped company rows with deterministic per-row outcomes. Requires company_monitoring:write; runtime remains disabled until dependency #6003 passes.
- `GET /api/company-monitoring/v1/list-monitored-companies`. Lists account-scoped monitored companies at a signed snapshot boundary. Requires company_monitoring:read; runtime remains disabled until dependency #6003 passes.
- `GET /api/company-monitoring/v1/list-company-event-impacts`. Lists account-scoped material impacts with independent direction, confidence, and lifecycle fields. Requires company_monitoring:read; runtime remains disabled until dependency #6003 passes.
- `GET /api/company-monitoring/v1/list-company-event-changes`. Polls account-scoped material-impact changes from a signed opaque cursor. Requires company_monitoring:read; runtime remains disabled until dependency #6003 passes.
- `GET /api/company-monitoring/v1/get-company-material-event`. Returns one account-scoped material event, its impact, and bounded evidence references. Requires company_monitoring:read; runtime remains disabled until dependency #6003 passes.
- `GET /api/company-monitoring/v1/get-company-coverage`. Returns the current coverage state for one account-scoped monitored company. Requires company_monitoring:read; runtime remains disabled until dependency #6003 passes.
- `GET /api/company-monitoring/v1/get-company-monitoring-status`. Returns account-scoped limits, snapshot generation, access state, and independent feature flags. Requires company_monitoring:read; runtime remains disabled until dependency #6003 passes.

### conflict

- `GET /api/conflict/v1/list-acled-events`. ListAcledEvents retrieves ACLED armed-conflict events with country, location, actors, event type and fatalities, filterable by country and inclusive time range.
- `GET /api/conflict/v1/list-ucdp-events`. Browse cached, georeferenced UCDP violence events with optional country filtering, event dates and fatality estimates for country-level conflict data analysis.
- `GET /api/conflict/v1/get-humanitarian-summary`. Retrieve a cached HAPI conflict summary for a country, with event counts, fatalities, demonstrations, reference period and update time for humanitarian context.
- `GET /api/conflict/v1/list-iran-events`. ListIranEvents is disabled by default; enable IRAN_EVENTS_ENABLED to return cached LiveUAMap Iran conflict records, otherwise an empty list with scrapedAt zero.
- `POST /api/conflict/v1/get-humanitarian-summary-batch`. Retrieve humanitarian summaries for multiple countries in one request, with country indicators and requested versus fetched counts for coverage comparison.

### consumer-prices

- `GET /api/consumer-prices/v1/get-consumer-price-overview`. GetConsumerPriceOverview retrieves headline basket indices and coverage metrics.
- `GET /api/consumer-prices/v1/get-consumer-price-basket-series`. Retrieve consumer price basket index history by market, basket and date range, with dated observations, currency and snapshot time for price trend analysis.
- `GET /api/consumer-prices/v1/list-consumer-price-categories`. ListConsumerPriceCategories retrieves category summaries with sparklines.
- `GET /api/consumer-prices/v1/list-consumer-price-movers`. ListConsumerPriceMovers retrieves the largest upward and downward item price moves.
- `GET /api/consumer-prices/v1/list-retailer-price-spreads`. ListRetailerPriceSpreads retrieves cheapest-basket comparisons across retailers.
- `GET /api/consumer-prices/v1/get-consumer-price-freshness`. GetConsumerPriceFreshness retrieves feed freshness and coverage health per retailer.

### cyber

- `GET /api/cyber/v1/list-cyber-threats`. Browse cached cyber threat indicators by type, source and minimum severity, with cursor pagination and indicator details for threat intelligence investigation.

### displacement

- `GET /api/displacement/v1/get-displacement-summary`. GetDisplacementSummary retrieves global refugee and IDP statistics from UNHCR. Empty/absent summary with fetched_at=0 or data_available=false means the snapshot is unavailable/degraded, not that global displacement is zero.
- `GET /api/displacement/v1/get-internal-displacement`. IDPs by region from IOM DTM, latest survey round per operation.
- `GET /api/displacement/v1/get-population-exposure`. GetPopulationExposure returns country population data or estimates population within a radius.

### economic

- `GET /api/economic/v1/get-fred-series`. Retrieve a Federal Reserve Economic Data series by ID, with an observation limit, dated values, title, units and frequency for economic time-series analysis.
- `GET /api/economic/v1/list-world-bank-indicators`. Retrieve World Bank development indicators with country filters, country names, indicator codes and annual values for economic and development data analysis.
- `GET /api/economic/v1/get-energy-prices`. Retrieve current EIA energy commodity prices for selected commodities, with names, units, price changes and observation times for energy market monitoring.
- `GET /api/economic/v1/get-macro-signals`. Review seven macro signals with bullish counts and BUY, CASH or UNKNOWN verdicts; unavailable cached data returns UNKNOWN to keep missing evidence explicit.
- `GET /api/economic/v1/get-china-macro-snapshot`. GetChinaMacroSnapshot reads the normalized China macro and official release calendar seeds. It never fans out to upstream providers on a cache miss.
- `GET /api/economic/v1/get-china-activity-nowcast`. GetChinaActivityNowcast compares the revision-aware official macro pulse with reviewed proxy families using a deterministic, no-lookahead method.
- `GET /api/economic/v1/get-energy-capacity`. Retrieve cached EIA installed capacity series by energy source, with annual megawatt values for comparing available solar, wind and coal generation capacity.
- `GET /api/economic/v1/get-bis-policy-rates`. Retrieve BIS central bank policy rates with country, central bank, observation date and previous rate for comparing monetary policy across available countries.
- `GET /api/economic/v1/get-bis-exchange-rates`. GetBisExchangeRates retrieves effective exchange rates from BIS.
- `GET /api/economic/v1/get-bis-credit`. GetBisCredit retrieves credit-to-GDP ratio data from BIS.
- `POST /api/economic/v1/get-fred-series-batch`. Retrieve multiple Federal Reserve Economic Data series in one request, with dated observations and series metadata, plus requested and fetched result counts.
- `GET /api/economic/v1/list-grocery-basket-prices`. ListGroceryBasketPrices retrieves grocery basket price comparison across 24 countries worldwide.
- `GET /api/economic/v1/list-bigmac-prices`. ListBigMacPrices retrieves Big Mac Index prices across Middle East countries.
- `GET /api/economic/v1/get-national-debt`. GetNationalDebt retrieves national debt clock data for all countries. PRO-gated. Requires an active Pro subscription.
- `GET /api/economic/v1/list-fuel-prices`. ListFuelPrices retrieves retail gasoline and diesel prices across 30+ countries.
- `GET /api/economic/v1/get-bls-series`. GetBlsSeries retrieves BLS-only series not available on FRED (CES, LAUMT, CIU).
- `GET /api/economic/v1/get-economic-calendar`. GetEconomicCalendar retrieves upcoming major economic events (FOMC, CPI, NFP, etc).
- `GET /api/economic/v1/get-crude-inventories`. GetCrudeInventories retrieves the 8 most recent weeks of US crude oil stockpile data from EIA (WCRSTUS1).
- `GET /api/economic/v1/get-nat-gas-storage`. GetNatGasStorage retrieves the 8 most recent weeks of US natural gas working gas storage from EIA (NW2_EPG0_SWO_R48_BCF).
- `GET /api/economic/v1/get-ecb-fx-rates`. Retrieve daily ECB reference exchange rates for the euro against major currencies, with one-day changes, dates and availability status for currency analysis.
- `GET /api/economic/v1/get-eurostat-country-data`. GetEurostatCountryData retrieves per-country CPI, unemployment, and GDP growth for 10 EU member states.
- `GET /api/economic/v1/get-eu-gas-storage`. GetEuGasStorage retrieves EU aggregate natural gas storage fill % from GIE AGSI+.
- `GET /api/economic/v1/get-eu-yield-curve`. GetEuYieldCurve retrieves the ECB Euro Area AAA sovereign yield curve (Svensson model spot rates).
- `GET /api/economic/v1/get-eu-fsi`. GetEuFsi retrieves the ECB CISS (Composite Indicator of Systemic Stress) for the Euro area.
- `GET /api/economic/v1/get-economic-stress`. Review the Economic Stress Index from six FRED series, with its 0-100 composite score, component readings, missing-data flags and snapshot time for context.
- `GET /api/economic/v1/get-fao-food-price-index`. GetFaoFoodPriceIndex retrieves the FAO Food Price Index for the past 12 months.
- `GET /api/economic/v1/get-oil-stocks-analysis`. GetOilStocksAnalysis retrieves the IEA oil stocks days-of-cover ranking and regional summary.
- `GET /api/economic/v1/get-oil-inventories`. GetOilInventories returns recent oil-inventory series: US crude weeks, the SPR snapshot, natural-gas weeks, EU gas storage, and IEA stocks.
- `GET /api/economic/v1/get-energy-crisis-policies`. GetEnergyCrisisPolicies retrieves government policy responses to the 2026 energy crisis from the IEA tracker.
- `GET /api/economic/v1/list-global-tenders`. ListGlobalTenders returns the Pro-gated, paginated, seed-backed canonical procurement feed. Requires entitlement tier >= 1.
- `GET /api/economic/v1/get-us-cpi-monthly`. GetUsCpiMonthly returns seasonally adjusted US CPI-U for headline, core, food, energy, shelter, and services. Month-over-month and year-over-year changes are computed from that index. history=false is the latest month. history=true is every month from 1947.
- `GET /api/economic/v1/get-us-treasury-par-yield-curve`. GetUsTreasuryParYieldCurve returns the daily Treasury par yield curve, 1-month through 30-year. A missing tenor was not published that day. history=false is the latest business day. history=true is every business day since 1990.
- `GET /api/economic/v1/get-us-interest-rates`. GetUsInterestRates returns the effective federal funds rate, target range, H.15 Treasury yields, and SOFR. history=false is the latest point of each series. history=true is the full history. This is not the Treasury par curve.
- `GET /api/economic/v1/get-world-cpi-monthly`. GetWorldCpiMonthly returns one national CPI series per country, worldwide. The per-country source is chosen by precedence (national overlay, then HICP for Europe, then IMF, then OECD) with a staleness fall-through, so each row carries its source, frequency and index base. Month-over-month and year-o…
- `GET /api/economic/v1/get-government-yield-curve`. GetGovernmentYieldCurve returns one sovereign market's daily yield curve from its official national publisher, or the OECD monthly 10Y benchmark when no daily curve is covered. Yields keep their publisher's measure and are never converted.

### forecast

- `GET /api/forecast/v1/get-forecasts`. GetForecasts returns the latest generated probabilistic forecasts; the degraded flag distinguishes a backend outage from a healthy empty set.
- `GET /api/forecast/v1/get-forecast-scorecard`. GetForecastScorecard returns the latest forecast resolution scorecard; degraded distinguishes a backend outage from a healthy empty scorecard.
- `GET /api/forecast/v1/get-simulation-package`. GetSimulationPackage returns the latest forecast simulation package; the response note is populated when a supplied runId does not match the returned package.
- `GET /api/forecast/v1/get-simulation-outcome`. GetSimulationOutcome returns the latest forecast simulation outcome, refreshed about hourly. The response note is set when a supplied runId does not match.
- `POST /api/forecast/v1/trigger-simulation`. TriggerSimulation enqueues a simulation run for the current package outside the hourly cycle. PRO-gated. Poll GetSimulationOutcome with the returned runId. Requires entitlement tier >= 1.

### giving

- `GET /api/giving/v1/get-giving-summary`. GetGivingSummary retrieves published-claim platform projections, a verified tracked-platform annualized flow estimate, and claim-level provenance. Compatibility index/trend fields are explicitly marked unavailable. Empty/absent summary with fetched_at=0 or data_available=false means the snapshot…

### health

- `GET /api/health/v1/list-disease-outbreaks`. ListDiseaseOutbreaks returns recent WHO/ProMED disease outbreak alerts.
- `GET /api/health/v1/list-air-quality-alerts`. ListAirQualityAlerts returns recent PM2.5 stations with AQI-derived health risk.

### imagery

- `GET /api/imagery/v1/search-imagery`. SearchImagery searches satellite imagery scenes by bounding box, datetime range, and source, returning matching scenes and a total-results count.

### infrastructure

- `GET /api/infrastructure/v1/list-internet-outages`. ListInternetOutages retrieves detected internet outages from Cloudflare Radar.
- `GET /api/infrastructure/v1/list-service-statuses`. ListServiceStatuses retrieves operational status of monitored external services.
- `GET /api/infrastructure/v1/get-temporal-baseline`. GetTemporalBaseline retrieves historical baseline data for a specific signal.
- `GET /api/infrastructure/v1/get-ip-geo`. GetIpGeo retrieves geographic information based on the caller's IP address.
- `GET /api/infrastructure/v1/reverse-geocode`. ReverseGeocode resolves geographic coordinates to a postal address/country.
- `GET /api/infrastructure/v1/get-bootstrap-data`. GetBootstrapData fetches multiple data points from the system cache in a single call.
- `POST /api/infrastructure/v1/record-baseline-snapshot` (deprecated). RecordBaselineSnapshot is deprecated and DISABLED. Client-supplied shared baseline writes are rejected.
- `GET /api/infrastructure/v1/get-cable-health`. GetCableHealth computes health status for submarine cables from NGA maritime warning signals.
- `GET /api/infrastructure/v1/list-temporal-anomalies`. ListTemporalAnomalies returns computed news and satellite-fire anomalies with scores, observed values, baselines, tracked signal types, and computation time.
- `GET /api/infrastructure/v1/list-internet-ddos-attacks`. ListInternetDdosAttacks retrieves L3/L4 DDoS attack summaries from Cloudflare Radar.
- `GET /api/infrastructure/v1/list-internet-traffic-anomalies`. ListInternetTrafficAnomalies retrieves traffic anomaly events from Cloudflare Radar.

### intelligence

- `GET /api/intelligence/v1/get-risk-scores`. Retrieve composite country risk scores and strategic assessments by region, with component contributions and advisory context for geopolitical risk monitoring.
- `GET /api/intelligence/v1/get-pizzint-status`. GetPizzintStatus retrieves Pentagon Pizza Index and GDELT tension data.
- `GET /api/intelligence/v1/classify-event`. ClassifyEvent analyzes a news event using AI models. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/intelligence/v1/get-country-risk`. GetCountryRisk retrieves composite risk intelligence for a specific country.
- `GET /api/intelligence/v1/get-country-intel-brief`. GetCountryIntelBrief generates a strategic brief for a specific country. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/intelligence/v1/get-country-coverage`. GetCountryCoverage returns the country panel's visible coverage timeline: clustered news incidents reconciled against first-party structured records, with per-producer freshness so an empty list is never silent. PRO-gated. Requires an active Pro subscription.
- `GET /api/intelligence/v1/search-gdelt-documents`. SearchGdeltDocuments searches the GDELT GKG API for relevant documentation.
- `POST /api/intelligence/v1/deduct-situation`. DeductSituation performs broad situational analysis using LLMs. PRO-gated. Requires an active Pro subscription.
- `GET /api/intelligence/v1/list-satellites`. ListSatellites retrieves current orbital positions and metadata.
- `GET /api/intelligence/v1/list-gps-interference`. ListGpsInterference retrieves detected GPS/GNSS interference data (jamming).
- `GET /api/intelligence/v1/list-oref-alerts`. ListOrefAlerts retrieves Israeli Home Front Command alerts (Red Alerts).
- `GET /api/intelligence/v1/list-telegram-feed`. ListTelegramFeed retrieves real-time OSINT messages from monitored Telegram channels.
- `GET /api/intelligence/v1/list-x-feed`. ListXFeed retrieves curated public news-account posts from monitored X accounts. Returns permalink plus derived facts only — post text is R4.
- `GET /api/intelligence/v1/get-company-enrichment` (deprecated). GetCompanyEnrichment aggregates a per-company intelligence composite: SEC EDGAR identity and recent filings (via authoritative ticker-to-CIK resolution), market profile and earnings surprises from Finnhub, and recent news mentions.
- `GET /api/intelligence/v1/list-company-signals` (deprecated). ListCompanySignals discovers classified intelligence signals for a company from authoritative sources: SEC 8-K material events and recent news mentions, with per-type summary rollups. Fiscal period ends are not used as event timestamps.
- `GET /api/intelligence/v1/search-sec-filings`. SearchSecFilings runs a full-text search over SEC EDGAR filings with optional form-type and date-range filters.
- `GET /api/intelligence/v1/list-material-events`. ListMaterialEvents returns the pre-seeded stream of recent SEC 8-K material-event filings (M&A, executive changes, restatements, bankruptcies) across all filers.
- `GET /api/intelligence/v1/get-country-facts`. GetCountryFacts retrieves factual country data from Wikidata and Wikipedia.
- `GET /api/intelligence/v1/list-security-advisories`. ListSecurityAdvisories retrieves pre-seeded travel and health advisories.
- `GET /api/intelligence/v1/get-gdelt-topic-timeline`. GetGdeltTopicTimeline retrieves tone and volume timelines for a GDELT intel topic.
- `GET /api/intelligence/v1/list-cross-source-signals`. ListCrossSourceSignals returns cross-domain signals ranked by severity with composite escalation detection.
- `GET /api/intelligence/v1/list-market-implications`. ListMarketImplications returns AI-generated trade-implication cards from live world state. PRO-gated. Requires an active Pro subscription.
- `GET /api/intelligence/v1/list-wsb-tickers`. Premium Reddit ticker feed. PRO-gated. Requires an active Pro subscription.
- `GET /api/intelligence/v1/get-social-velocity`. GetSocialVelocity returns trending Reddit posts from r/worldnews and r/geopolitics ranked by velocity.
- `GET /api/intelligence/v1/get-country-energy-profile`. GetCountryEnergyProfile aggregates Phase 1/2/2.5 energy data per country.
- `GET /api/intelligence/v1/compute-energy-shock`. ComputeEnergyShockScenario computes on-demand product supply shock for a given country + chokepoint.
- `GET /api/intelligence/v1/get-country-port-activity`. GetCountryPortActivity returns port-level tanker traffic and trade volumes for a country.
- `GET /api/intelligence/v1/get-china-decision-signals`. GetChinaDecisionSignals composes the six launched China decision-parity domains into one bounded provenance-preserving public snapshot.
- `GET /api/intelligence/v1/get-regional-snapshot`. GetRegionalSnapshot returns the latest RegionalSnapshot for a region, refreshed every 6h. Premium-gated. PRO-gated. Requires an active Pro subscription.
- `GET /api/intelligence/v1/get-regime-history`. GetRegimeHistory returns the region's regime transition log newest-first. Entries are append-only from the seed writer, recorded only when diffRegionalSnapshot reports regime_changed. Premium-gated. PRO-gated. Requires an active Pro subscription.
- `GET /api/intelligence/v1/get-regional-brief`. GetRegionalBrief returns the latest weekly intelligence brief for a region. Written by scripts/seed-regional-briefs.mjs on a weekly cron. Premium-gated. PRO-gated. Requires an active Pro subscription.
- `POST /api/intelligence/v1/search-intel-history`. SearchIntelHistory searches stored historical intelligence events by semantic similarity to a free-text query. Each cache miss costs one embeddings call, so the route has its own fail-closed rate policy. Premium-gated. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/intelligence/v1/get-intel-timeline`. GetIntelTimeline returns the durable historical intelligence store newest-first for one domain and/or country. Pure index read — no embedding, no ranking. Premium-gated. PRO-gated. Requires entitlement tier >= 1.
- `POST /api/intelligence/v1/get-similar-events`. GetSimilarEvents returns historical precedents for a described situation. Same vector search as SearchIntelHistory over a longer free-text input, so it is likewise embeddings-backed and rate-policied. Premium-gated. PRO-gated. Requires entitlement tier >= 1.

### leads

- `POST /api/leads/v1/submit-contact`. SubmitContact stores an enterprise contact submission in Convex and emails ops. Turnstile-gated. Missing or invalid Cloudflare Turnstile token returns 403 Bot verification failed.
- `POST /api/leads/v1/register-interest`. RegisterInterest adds an email to the Pro waitlist and sends a confirmation email. Turnstile-gated (desktop sources authenticate a bypass with a shared-secret HMAC instead). A failed Cloudflare Turnstile check returns 403 Bot verification failed; a desktop-source request with a missing or invalid HM…

### maritime

- `GET /api/maritime/v1/get-vessel-snapshot`. GetVesselSnapshot retrieves a point-in-time view of AIS vessel traffic and disruptions. Empty/absent snapshot with fetched_at=0 or data_available=false means the relay snapshot is unavailable/degraded, not that traffic is confirmed absent.
- `GET /api/maritime/v1/list-navigational-warnings`. ListNavigationalWarnings retrieves active NGA maritime safety warnings with issue times, affected areas, source authority, area filtering and full warning text.

### market

- `GET /api/market/v1/list-market-quotes`. Retrieve stock and index quotes for requested symbols, with prices, price changes, display names, sparklines and snapshot metadata for market monitoring.
- `GET /api/market/v1/list-crypto-quotes`. ListCryptoQuotes retrieves cryptocurrency quotes from CoinGecko.
- `GET /api/market/v1/list-commodity-quotes`. ListCommodityQuotes retrieves commodity price quotes. Reads the seeded commodity snapshot; only symbols in the configured commodity set (shared/commodities.json) are supported.
- `GET /api/market/v1/get-physical-premiums`. GetPhysicalPremiums compares SGE gold/silver benchmark prints with the existing COMEX futures snapshot and returns every conversion input. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/market/v1/get-physical-divergence-index`. GetPhysicalDivergenceIndex classifies current physical premiums against their bounded trailing histories and returns an all-metal stress composite. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/market/v1/get-sector-summary`. GetSectorSummary retrieves market sector performance data from Finnhub.
- `GET /api/market/v1/list-stablecoin-markets`. ListStablecoinMarkets retrieves stablecoin peg health and market data from CoinGecko.
- `GET /api/market/v1/list-etf-flows`. ListEtfFlows retrieves BTC spot ETF flow estimates from Yahoo Finance.
- `GET /api/market/v1/get-country-stock-index`. GetCountryStockIndex retrieves the primary stock index for a country from Yahoo Finance.
- `GET /api/market/v1/get-price-history`. GetPriceHistory retrieves dated daily closes for up to four tracked symbols from Yahoo Finance.
- `GET /api/market/v1/list-gulf-quotes`. ListGulfQuotes retrieves Gulf region market quotes (indices, currencies, oil).
- `GET /api/market/v1/analyze-stock`. AnalyzeStock retrieves a premium stock analysis report with technicals, news, and AI synthesis. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/market/v1/get-stock-analysis-history`. GetStockAnalysisHistory retrieves shared premium stock analysis history from the backend store. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/market/v1/backtest-stock`. BacktestStock replays the technical-only stock signal over recent price history. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/market/v1/list-stored-stock-backtests`. ListStoredStockBacktests retrieves stored premium backtest snapshots from the backend store. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/market/v1/list-crypto-sectors`. ListCryptoSectors retrieves crypto sector performance averages.
- `GET /api/market/v1/list-defi-tokens`. ListDefiTokens retrieves DeFi token prices and changes.
- `GET /api/market/v1/list-ai-tokens`. ListAiTokens retrieves AI-focused crypto token prices and changes.
- `GET /api/market/v1/list-other-tokens`. ListOtherTokens retrieves other/trending crypto token prices and changes.
- `GET /api/market/v1/get-fear-greed-index`. Review the composite Fear & Greed sentiment index with available survey, market breadth and component inputs, including degraded-data flags for market context.
- `GET /api/market/v1/list-earnings-calendar`. ListEarningsCalendar retrieves upcoming and recent earnings releases.
- `GET /api/market/v1/get-cot-positioning`. GetCotPositioning retrieves CFTC COT institutional positioning data.
- `GET /api/market/v1/get-insider-transactions`. GetInsiderTransactions retrieves SEC insider buy/sell activity from Finnhub. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/market/v1/get-market-breadth-history`. Review historical S&P 500 market breadth, including the percentage of stocks above 20, 50 and 200-day moving averages, with current readings and dated history.
- `GET /api/market/v1/get-gold-intelligence`. GetGoldIntelligence retrieves gold pricing, cross-currency XAU, ratios, and CFTC positioning.
- `GET /api/market/v1/get-hyperliquid-flow`. GetHyperliquidFlow retrieves Hyperliquid perp positioning flow (funding/OI/basis composite scores).

### military

- `GET /api/military/v1/list-military-flights`. ListMilitaryFlights returns paginated military aircraft observations within a bounding box, including callsign, position, altitude, operator, and source fields.
- `GET /api/military/v1/get-theater-posture`. Retrieve military posture assessments for all cached theaters, including posture levels, active flights, operations and assessment times in regional monitoring.
- `GET /api/military/v1/get-aircraft-details`. Retrieve Wingbits aircraft enrichment by ICAO24 hex, including available aircraft type and build details. PRO-gated. Requires an active Pro subscription.
- `POST /api/military/v1/get-aircraft-details-batch`. Retrieve Wingbits enrichment for multiple ICAO24 aircraft identifiers in one request, with aircraft details and requested versus fetched result counts.
- `GET /api/military/v1/get-wingbits-status`. Check whether Wingbits aircraft enrichment is configured for World Monitor, using the configuration flag before requesting aircraft details or batch enrichment.
- `GET /api/military/v1/get-usni-fleet-report`. Retrieve the latest parsed USNI Fleet Tracker report, with article date, source link, fleet summary and cache status for understanding published naval activity.
- `GET /api/military/v1/list-military-bases`. Explore military bases by country, type, map bounds and zoom level, with base details and server-side clusters for geographic military infrastructure analysis.
- `GET /api/military/v1/get-wingbits-live-flight`. GetWingbitsLiveFlight retrieves real-time position data from the Wingbits ECS network for a single aircraft.
- `GET /api/military/v1/list-defense-patents`. ListDefensePatents retrieves recent defense/dual-use patent filings from the USPTO Open Data Portal.
- `GET /api/military/v1/get-defense-industrial-base`. GetDefenseIndustrialBase returns annual military capacity and five-year arms-supplier dependency aggregates for one country. PRO-gated. Requires entitlement tier >= 1.

### natural

- `GET /api/natural/v1/list-natural-events`. ListNaturalEvents retrieves seeded EONET/GDACS/NHC/HKO natural events. Empty events with fetched_at=0 or data_available=false means the seed snapshot is unavailable/degraded, not that there are confirmed zero events.

### news

- `POST /api/news/v1/summarize-article`. Generate an article summary with language-model provider selection and fallback support, returning the chosen provider, model and reported processing errors.
- `GET /api/news/v1/summarize-article-cache`. GetSummarizeArticleCache looks up a cached summary by deterministic key (CDN-cacheable GET).
- `GET /api/news/v1/list-feed-digest`. ListFeedDigest returns a pre-aggregated digest of all RSS feeds for a site variant.
- `GET /api/news/v1/list-country-headlines`. ListCountryHeadlines reads fresh country reporting from existing RSS caches without fetching publishers or applying dashboard category caps.

### positive-events

- `GET /api/positive-events/v1/list-positive-geo-events`. ListPositiveGeoEvents retrieves geocoded positive news events from GDELT GEO API.

### prediction

- `GET /api/prediction/v1/list-prediction-markets`. ListPredictionMarkets retrieves active prediction markets from seeded market snapshots. Empty markets with fetched_at=0 or data_available=false means the seed snapshot is unavailable/degraded, not that there are confirmed zero markets.

### radiation

- `GET /api/radiation/v1/list-radiation-observations`. ListRadiationObservations retrieves normalized EPA RadNet and Safecast readings. Empty observations with fetched_at=0 or data_available=false means the seed snapshot is unavailable/degraded, not that radiation readings are confirmed absent.

### research

- `GET /api/research/v1/list-arxiv-papers`. ListArxivPapers retrieves recent papers from arXiv.
- `GET /api/research/v1/list-trending-repos`. ListTrendingRepos retrieves trending repositories from GitHub.
- `GET /api/research/v1/list-hackernews-items`. ListHackernewsItems retrieves top stories from Hacker News.
- `GET /api/research/v1/list-tech-events`. Find technology events from Techmeme, dev.events and curated sources, filtering by type, map availability, result limit and upcoming days for event discovery.

### resilience

- `GET /api/resilience/v1/get-resilience-score`. PRO-gated. Requires an active Pro subscription.
- `GET /api/resilience/v1/get-resilience-indicators`. GetResilienceIndicators explains one country's score at indicator level. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/resilience/v1/get-food-stocks`. Returns seeded PSD cereal balances with FAOSTAT gap fill. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/resilience/v1/get-demographics-capability`. GetDemographicsCapability returns age, education and industrial-workforce observations for one country. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/resilience/v1/get-resilience-ranking`. Retrieve country structural resilience rankings with coverage, confidence and snapshot metadata for comparison. PRO-gated. Requires an active Pro subscription.
- `GET /api/resilience/v1/get-runtime-manifest`. GetResilienceRuntimeManifest returns the public resilience-scoring runtime manifest: manifest version, generation timestamp, active formula tag, cache state, construct versions, and interval availability.

### safety

- `GET /api/safety/v1/get-toronto-safety`. Explore one Toronto Police Service dataset with area, offence and year filters, plus source attribution, data semantics and freshness for local safety analysis.

### sanctions

- `GET /api/sanctions/v1/list-sanctions-pressure`. ListSanctionsPressure retrieves normalized OFAC designation summaries and recent additions. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/sanctions/v1/lookup-sanction-entity`. LookupSanctionEntity searches the OFAC entity index by name, vessel, or aircraft.

### scenario

- `POST /api/scenario/v1/run-scenario`. RunScenario enqueues a scenario job on scenario-queue:pending. PRO-gated. Async job pattern: a successful enqueue returns HTTP 202 Accepted with a Location header pointing at GetScenarioStatus; poll it (or the statusUrl body field) with the returned jobId until status is "done" or "failed". The…
- `GET /api/scenario/v1/get-scenario-status`. GetScenarioStatus polls a single job's result. PRO-gated. Returns status="pending" when no result key exists, mirroring the worker's lifecycle state once the key is written. Requires entitlement tier >= 1.
- `GET /api/scenario/v1/list-scenario-templates`. ListScenarioTemplates returns the catalog of pre-defined scenarios. Not PRO-gated — used by documented public API consumers.

### scorecard

- `GET /api/scorecard/v1/get-five-factor-scorecard`. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/scorecard/v1/list-five-factor-scorecards`. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/scorecard/v1/get-bloc-scorecard`. PRO-gated. Requires entitlement tier >= 1.

### seismology

- `GET /api/seismology/v1/list-earthquakes`. ListEarthquakes retrieves recent earthquakes from USGS and Earthquakes Canada (NRCan).

### v2/shipping

- `GET /api/v2/shipping/route-intelligence`. RouteIntelligence scores a country-pair trade route for chokepoint exposure and current disruption risk. Partner-facing; wire shape is byte-compatible with the pre-migration JSON response documented at docs/api-shipping-v2.mdx. Empty exposure/bypass arrays with empty fetched_at mean the route sna…
- `GET /api/v2/shipping/webhooks`. ListWebhooks returns the caller's registered webhooks filtered by the SHA-256 owner tag of the calling API key. The `secret` is intentionally omitted from the response; use rotate-secret to obtain a new one. PRO-gated. Requires an active Pro subscription.
- `POST /api/v2/shipping/webhooks`. RegisterWebhook subscribes a callback URL to chokepoint disruption alerts. Returns the subscriberId and the raw HMAC secret — the secret is never returned again except via rotate-secret. PRO-gated. Requires an active Pro subscription.

### supply-chain

- `GET /api/supply-chain/v1/get-shipping-rates`. GetShippingRates returns current container shipping-rate indices; upstream_unavailable is set when the source could not be reached.
- `GET /api/supply-chain/v1/get-chokepoint-status`. GetChokepointStatus retrieves seeded chokepoint status. Empty chokepoints with upstream_unavailable=true means the seed snapshot is unavailable/ degraded, not that there are confirmed zero chokepoints.
- `GET /api/supply-chain/v1/get-chokepoint-history`. GetChokepointHistory returns transit-count history for a single chokepoint, loaded lazily on card expand. Keeps the status RPC compact (no 180-day history per chokepoint on every call).
- `GET /api/supply-chain/v1/get-critical-minerals`. GetCriticalMinerals returns critical-minerals supply indicators; upstream_unavailable is set when the source could not be reached.
- `GET /api/supply-chain/v1/get-mineral-production`. GetMineralProduction returns per-commodity mine and refinery country shares and HHI from the annual USGS MCS / BGS seed. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/supply-chain/v1/get-shipping-stress`. GetShippingStress returns carrier market data and a composite stress index.
- `GET /api/supply-chain/v1/get-country-chokepoint-index`. GetCountryChokepointIndex returns per-chokepoint exposure scores for a country. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/supply-chain/v1/get-bypass-options`. GetBypassOptions returns ranked bypass corridors for a chokepoint. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/supply-chain/v1/get-country-cost-shock`. GetCountryCostShock returns cost shock and war risk data for a country+chokepoint. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/supply-chain/v1/get-country-products`. GetCountryProducts returns the seeded bilateral-HS4 import basket for a country. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/supply-chain/v1/get-multi-sector-cost-shock`. GetMultiSectorCostShock returns per-sector cost-shock estimates for a country+chokepoint+closure-window. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/supply-chain/v1/get-sector-dependency`. GetSectorDependency returns dependency flags and risk profile for a country+HS2 sector. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/supply-chain/v1/get-route-explorer-lane`. GetRouteExplorerLane returns the primary maritime route, chokepoint exposures, bypass options with geometry, war risk, and static transit/freight estimates for a country pair + HS2 + cargo type. PRO-gated. Wraps the route-intelligence vendor endpoint's compute with browser-callable auth and adds…
- `GET /api/supply-chain/v1/get-route-impact`. GetRouteImpact returns route-level trade exposure: lane value, primary exporter concentration, strategic products, resilience score, dependency flags, and Comtrade provenance. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/supply-chain/v1/list-pipelines`. ListPipelines returns the curated oil & gas pipeline registry for the Energy Atlas PathLayer. Public badges are DERIVED from evidence bundles server-side and versioned (classifier_version). Free-tier; see docs/methodology/pipelines.mdx for data + classifier spec.
- `GET /api/supply-chain/v1/get-pipeline-detail`. GetPipelineDetail returns a single pipeline with full evidence bundle + auto-revision-log entries. Loaded lazily on drawer open.
- `GET /api/supply-chain/v1/list-storage-facilities`. ListStorageFacilities returns the curated strategic storage registry (UGS + SPR + LNG + crude tank farms) for the Energy Atlas DeckGL ScatterplotLayer. Public badges are DERIVED from evidence bundles server-side and versioned (classifier_version). Free-tier; see docs/methodology/storage.mdx.
- `GET /api/supply-chain/v1/get-storage-facility-detail`. GetStorageFacilityDetail returns a single facility with full evidence bundle + revision log. Loaded lazily on drawer open.
- `GET /api/supply-chain/v1/list-fuel-shortages`. ListFuelShortages returns the global fuel-shortage alert registry. Curated-only: severity ("confirmed" | "watch") is a row field authored at curation time, not a client-side derivation. Free tier.
- `GET /api/supply-chain/v1/get-fuel-shortage-detail`. GetFuelShortageDetail returns a single shortage with full evidence bundle and citation timeline. Loaded lazily on drawer open.
- `GET /api/supply-chain/v1/list-energy-disruptions`. ListEnergyDisruptions returns the disruption event log for pipelines and storage facilities. Supports per-asset or per-asset-type filtering so panel drawers can fetch a scoped timeline without pulling the full registry.
- `GET /api/supply-chain/v1/get-china-corridor-control-towers`. GetChinaCorridorControlTowers composes reviewed China logistics corridors from existing source caches. Conditions retain canonical provenance and explicit unavailable states; the response never emits a single risk score.
- `GET /api/supply-chain/v1/get-country-vulnerabilities`. GetCountryVulnerabilities returns the full per-commodity score evidence for one country. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/supply-chain/v1/get-chokepoint-dependencies`. GetChokepointDependencies returns the inverse country/commodity dependency index. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/supply-chain/v1/list-vulnerability-rankings`. ListVulnerabilityRankings returns a bounded global ranking with optional filters. PRO-gated. Requires entitlement tier >= 1.

### thermal

- `GET /api/thermal/v1/list-thermal-escalations`. ListThermalEscalations retrieves seeded thermal anomaly clusters. Empty clusters with empty fetched_at or data_available=false means the seed snapshot is unavailable/degraded, not that escalation is confirmed absent.

### trade

- `GET /api/trade/v1/get-trade-restrictions`. Get quantitative restrictions and export controls.
- `GET /api/trade/v1/get-tariff-trends`. Average applied tariff timeseries for one reporting economy: the MFN rate over all products, or with a partner and/or product group the effectively applied rate on those imports. Not an HS-line rate. PRO-gated. Requires entitlement tier >= 1.
- `GET /api/trade/v1/get-bilateral-tariff`. Applied tariff on one HS6 product between two countries (UNCTAD TRAINS). PRO-gated. Requires entitlement tier >= 1.
- `GET /api/trade/v1/get-us-import-duty`. Current US duty on one product from one country (USITC HTS). PRO-gated. Requires entitlement tier >= 1.
- `GET /api/trade/v1/get-trade-flows`. Get bilateral merchandise trade flows.
- `GET /api/trade/v1/get-trade-barriers`. Get SPS/TBT barrier notifications.
- `GET /api/trade/v1/get-customs-revenue`. Get US customs duties revenue (Treasury MTS data, seeded by Railway).
- `GET /api/trade/v1/list-comtrade-flows`. List UN Comtrade strategic commodity flows with anomaly detection. PRO-gated. Requires entitlement tier >= 1.

### unrest

- `GET /api/unrest/v1/list-unrest-events`. ListUnrestEvents retrieves protest, riot, and civil unrest events.

### webcam

- `GET /api/webcam/v1/list-webcams`. ListWebcams lists webcams in view, grouped into map clusters, with a total-in-view count.
- `GET /api/webcam/v1/get-webcam-image`. GetWebcamImage resolves a webcam id into its thumbnail and player URLs, title, and last-updated timestamp.

### wildfire

- `GET /api/wildfire/v1/list-fire-detections`. ListFireDetections retrieves satellite-detected active fires from NASA FIRMS. Empty fire_detections with fetched_at=0 or data_available=false means the seed snapshot is unavailable/degraded, not that there are confirmed zero fires.

### Platform endpoints

These sit outside the domain RPC catalog. Host `https://api.worldmonitor.app`.

- `GET /api/bootstrap`. One hydration of seeded cache keys. Auth is a browser session, `X-WorldMonitor-Key`, or `X-Api-Key`. `?keys=weatherAlerts` is public only when no key header is sent. A key header is validated even for weather: a malformed key is `401`, a key without API access is `403`. `?keys=weatherAlerts&public=1` is the cached public weather read and ignores credentials. Only URLs marked `public=1` are shared-cacheable. Other bootstrap URLs are `no-store`. User-key validation on this route has a fail-closed 60-second per-IP pre-check of 600 attempts. Call `https://api.worldmonitor.app/api/bootstrap` directly. There is no second gateway host.
- `GET /api/version`. Latest GitHub release of the desktop app, not the deployed site commit. Cached. `502` when GitHub is unreachable.
- `POST /api/cache-purge`. Internal. Not the user API key. A bearer relay secret is required. Anything else is `401`.
- `GET /api/health`. Freshness of registered seed keys. Evaluated verdicts are HTTP 200. `503` with `REDIS_DOWN` means the Redis health read failed. A pending refresh that is not owned returns the last verdict with HTTP 200 and `stale` true. `503` with `REFRESH_PENDING` and `Retry-After: 3` means no verdict is retained. Responses are not cached. `?compact=1` is the availability probe. Alert on any status other than `HEALTHY`. The full check list requires an operator or enterprise key.
- `GET /api/seed-health`. Separate cadence registry from `/api/health`. Both stay in step when a cadence changes.
- `POST /api/seed-contract-probe`. Internal producer/consumer envelope check.
- `GET /api/user-prefs` and `POST /api/user-prefs`. Per-user dashboard preferences. Clerk bearer. `POST` accepts an optional `Idempotency-Key`. The same key and body replay the original response.
- `POST /api/invalidate-user-api-key-cache`. Internal. Relay secret, not the user key.
- `GET /api/geo`. Geo-IP country for the caller. No parameters.
- `GET /api/reverse-geocode`. Lat/lon to nearest country and city. Cached seven days on a 0.001-degree grid. 60 requests per minute per IP. The domain twin is `GET /api/infrastructure/v1/reverse-geocode`.
- `GET /api/me/entitlement`. Clerk bearer. Missing or invalid token is `401`. `private, no-store`.
- `GET /api/user/mcp-quota`. Clerk session. `no-store`. A null limit means unlimited. Backend failure fails soft.
- `POST /api/user/mcp-revoke`. Clerk session. The user id comes from the session, not the body. `404` is also used to avoid token enumeration. `409` means already revoked. `503` sends `Retry-After: 5`. Revocation is visible to MCP within 60 seconds.
- `POST /api/security/report`. Anonymous browser report sink. Not a collection call. Body cap 32 KiB. Success is `204`.
- `POST /api/analytics-health` and `GET /api/correlation-runtime-mode`. Origin-gated operational surfaces. Other origins get `403`. Not collection calls.
- `GET /api/download`. Redirect to a desktop release asset. Not a data call.
- `POST /api/leads/v1/submit-contact` and `POST /api/leads/v1/register-interest`. Contact and Pro-waitlist mutations. Not collection calls. Browser callers pass Turnstile.

## TubeOnAI (`a4`, `a7`, and `a8`)

The repo assigns TubeOnAI to Public social monitoring (`a4`), Entity and record research (`a7`), and Artifact extraction (`a8`). The registered connection is MCP at `https://app.tubeonai.com/mcp`, with `TUBE_ON_API_KEY` sent as `Authorization: Bearer`. Direct REST uses a different credential. The page says a REST key is shown once and starts with `pk_live_`. The repo keeps that grant as `TUBE_ON_DEVELOPER_API_KEY` and does not substitute it for the MCP token. Do not put a key value in the repo, and do not send it from a browser page.

Base `https://app.tubeonai.com`. Every path below is prefixed with `/api/developer/v1`. Header `Authorization: Bearer`.

The page says TubeOnAI summarizes public YouTube videos, web articles, documents (PDF, Word, TXT), and public Rumble videos.

- `POST /api/developer/v1/summaries`. Create a summary. `url` is required. `type` is `youtube`, `article`, `document`, or `rumble`. `options.detail_level` is `concise`, `detailed` (default), or `comprehensive`. `options.tone` is `professional` (default), `casual`, or `academic`. `options.model` and `options.custom_prompt` are optional. `webhook_url` is an optional callback. A created request returns an id and status `pending`. Status values are `pending`, `processing`, `completed`, and `failed`. A pending or processing job is not a finished summary. Poll the id every 10–15 seconds. Retry if it stays stuck beyond a reasonable threshold. Repeated content is cached and returns faster.
- `GET /api/developer/v1/summaries/{id}`. Check one summary. When status is `completed`, the body includes the title, summary, key points, and duration.
- `GET /api/developer/v1/summaries`. List summaries.
- `POST /api/developer/v1/repurpose`. Repurpose an existing summary. Send `summary_id`. `format` is `linkedin`, `twitter`, `blog`, `email`, `bullet_points`, or `custom`. `prompt` and `tone` are optional.
- `GET /api/developer/v1/usage/credits`. Credit balance. The unit is seconds (`available` and `used_today`).
- `GET /api/developer/v1/usage`. Usage stats.

A missing or incorrect key is unauthenticated. Confirm the key is active. Insufficient credits means the balance is spent. The limit is 60 requests per minute. Wait and retry. Do not send duplicate or spam requests.

Processing times the page states: YouTube 2–5 minutes, maximum 60 minutes. A web article 1–3 minutes. A podcast 3–7 minutes, maximum 120 minutes. A document 2–4 minutes, maximum 500 pages. Rumble 3–5 minutes, maximum 60 minutes. The documented `type` values remain `youtube`, `article`, `document`, and `rumble`.

MCP is not this REST list. Its server is `https://app.tubeonai.com/mcp` and its token is separate. The page names the tools `summarize`, `query_content`, `manage_credits`, `search`, `manage_collections`, and `manage_channels`. The repo registers `summarize`, `query_content`, `search`, and `manage_credits`.

## SocialClaw (publishing, not a collector)

The repo does not assign SocialClaw to an agent. Do not attach it to a collector. It is a publishing backend.

Official site `https://getsocialclaw.com`. The OpenAPI server is `https://getsocialclaw.com`. Auth on the public integration routes is `Authorization: Bearer` from `SOCIALCLAW_API_KEY`. Keys use the `sc_live_` prefix and are created in the dashboard. Do not store a key value. Do not put the key in a delivery URL.

Hosted MCP `https://getsocialclaw.com/mcp` and the local client `npx -y socialclaw mcp` are not this REST list.

Validate with `POST /v1/posts/validate` before `POST /v1/posts/apply`. Send `idempotencyKey` so a retry does not create a second run. The schedule body may be the object itself or `{ schedule }`. `POST /v1/campaigns/preview` requires `campaigns[]`. A flat `posts[]` schedule conflicts.

Channels: X, Facebook Pages, Instagram business, Instagram standalone, Threads when enabled, Snapchat, TikTok, LinkedIn profile, LinkedIn page, Pinterest, YouTube, Reddit, Discord, Telegram, WordPress.

### Mission calls

- `GET /health`. No auth. Uptime only, not tenant health.
- `POST /v1/keys/validate`. Checks the bearer token. Not a content call.
- `GET /v1/me/usage` and `GET /v1/workspace/health`. Only when the mission asks for the workspace.
- `GET /v1/jobs`. Filters are `status`, `provider`, `account`, `runId` or `run_id`, and `limit`.
- `POST /v1/connections/start`, `GET /v1/connections`, `GET /v1/connections/health`, `GET /v1/connections/{connectionId}`. Telegram needs `botToken` and `chatId`. Discord needs `webhookUrl`. OAuth providers return an authorize URL. Do not call `GET /oauth/{provider}/callback`.
- `GET /v1/accounts`, `GET /v1/accounts/capabilities`, `GET /v1/accounts/{accountId}/capabilities`, `GET /v1/accounts/{accountId}/settings`, `GET /v1/accounts/{accountId}/actions`, `POST /v1/accounts/{accountId}/actions/{actionId}`. `DELETE /v1/accounts/{accountId}` only when the mission asks to disconnect.
- `GET /v1/posts`, `GET /v1/posts/{postId}`, `GET /v1/posts/{postId}/attempts`, `POST /v1/posts/{postId}/reconcile`, `POST /v1/posts/validate`, `POST /v1/posts/apply`, `POST /v1/posts/{postId}/retry`. `DELETE /v1/posts/{postId}` cancels a draft or scheduled post before publish. `POST /v1/posts/{postId}/delete` deletes the provider post. Do not use it to cancel.
- `GET /v1/runs/{runId}`, `GET /v1/runs/{runId}/status`, `GET /v1/runs/{runId}/campaign`, `GET /v1/runs/{runId}/table`, `POST /v1/runs/{runId}/publish`.
- `GET /v1/assets`. `POST /v1/assets/upload` for a small base64 file. `POST /v1/assets/import` for a direct file URL up to 1 GB. `201` is ready. `202` means poll `GET /v1/assets/{assetId}` until `ready`. `failed` is not retried as a new import of the same broken URL. `POST /v1/assets` registers an existing object. `DELETE /v1/assets/{assetId}` only when the mission asks to delete. Delivery URLs are `GET /media/{assetId}/{deliveryToken}/{filename}` and previews under `/previews/`.
- `POST /v1/campaigns/preview`. Requires `campaigns[]`.
- `POST /v1/analytics/refresh` before reading native stats. Then `GET /v1/analytics/posts/{postId}`, `GET /v1/analytics/accounts/{accountId}`, or `GET /v1/analytics/runs/{runId}`. Native stats: Instagram, TikTok, YouTube, Reddit, X, Pinterest, Snapchat. Other providers return null metrics. That is not a failed call.

### Off a normal mission

Do not call key create, list, revoke, or rotate: `GET /v1/keys`, `POST /v1/keys`, `DELETE /v1/keys/{keyId}`, `GET /v1/dashboard/keys`, `POST /v1/dashboard/keys`, `DELETE /v1/dashboard/keys/{keyId}`, `POST /v1/dashboard/keys/{keyId}/rotate`.

Do not call dashboard session routes. That includes `GET /v1/dashboard/session` and the other `/v1/dashboard/` routes (accounts, assets, compose, connections, and posts).

Do not call email sign-up or sign-in: `GET /v1/auth/config`, `POST /v1/auth/email/sign-up`, `POST /v1/auth/email/sign-in`, `POST /v1/auth/email/verify`, `POST /v1/auth/email/forgot-password`, `POST /v1/auth/email/reset-password`, `GET /auth/mobile/apple/start`, `POST /auth/mobile/apple/native`, `GET /auth/mobile/google/start`.

Do not call billing, checkout, or App Store: `POST /v1/billing/checkout`, `POST /v1/billing/manage`, `GET /v1/billing/state`, `POST /v1/billing/cancel/offer`, `POST /v1/billing/cancel/portal`, `POST /v1/billing/webhook`, `GET /v1/billing/app-store/products`, `GET /v1/billing/app-store/account-token`, `POST /v1/billing/app-store/transactions/claim`, `POST /v1/billing/app-store/notifications`.

Do not call support: `POST /v1/support/request`.

Do not call provider webhooks: `POST /webhooks/meta/data-deletion`, `POST /webhooks/meta/deauthorize`.

Those routes are browser, billing, or provider callbacks.

## Tavily (official REST)

The repo does not assign a Tavily REST provider. Do not treat this host as a collector base. The registered connection is MCP `tavily-mcp` at `https://mcp.tavily.com/mcp`, with `TAVILY_API_KEY` sent as `Authorization: Bearer`. That MCP is assigned to Public page collection (`a3`), Entity and record research (`a7`), and Artifact extraction (`a8`). Its registered tools are `tavily_search`, `tavily_extract`, `tavily_crawl`, `tavily_map`, and `tavily_research`. The local npx package is not spawned.

Public social monitoring (`a4`) already calls Tavily through SocialCrawl, not through this official host. Those shapes are `GET /v1/tavily/search`, `GET /v1/tavily/extract` (up to 20 comma-separated urls), `GET /v1/tavily/map`, and `GET /v1/tavily/crawl` on `https://www.socialcrawl.dev`. Map runs before crawl. They are commander-selectable SocialCrawl calls, not the official REST paths below.

Official base `https://api.tavily.com`. Auth is `Authorization: Bearer` with the Tavily API key. Do not put a key value in the repo, a query string, or browser code. Optional headers are `X-Project-ID`, `X-Session-Id`, and `X-Human-Id`. MCP fills `X-Session-Id` itself. `X-Human-Id` is forwarded only when the caller supplies it, and Tavily hashes it before storing it.

Development keys allow 100 requests per minute. Production keys allow 1,000, except crawl (100 on both) and creating a research task (20 on both). Polling a research task uses the default limit. `GET /usage` allows 10 requests per 10 minutes on both. A `429` includes `Retry-After` when the server sets it. Wait that many seconds. Do not match the error text. Production keys require a paid plan or pay-as-you-go. Keyless access is a different limit and is not these calls.

Credits: basic, fast, and ultra-fast search cost 1. Advanced search costs 2. Basic extract costs 1 credit per 5 successful URLs. Advanced extract costs 2 per 5 successful URLs. A failed URL extraction is not charged. Map costs 1 credit per 10 successful pages, or 2 per 10 when `instructions` is set. A failed map is not charged. Crawl cost is mapping cost plus extraction cost. Research `mini` is 4 to 110 credits. Research `pro` is 15 to 250. Free accounts receive 1,000 credits a month.

- `POST /search`. `query` is required. `search_depth` is `advanced`, `basic`, `fast`, or `ultra-fast`. `basic`, `fast`, and `ultra-fast` cost 1 credit. `advanced` costs 2. `chunks_per_source` applies to `advanced`, `basic`, and `fast`, not as a way to add snippets to `ultra-fast` (that depth returns one summary per URL). `topic` is `general`, `news`, or `finance`. `time_range` is `day`, `week`, `month`, `year`, or `d`, `w`, `m`, `y`. `include_answer` is off unless a short generated answer is needed. `include_domains` holds at most 300 domains. `exclude_domains` holds at most 150. `include_domains_mode` is `restrict` or `prefer`. `safe_search` is not supported for `fast` or `ultra-fast`. `auto_parameters` may change other parameters. The docs say `include_answer`, `include_raw_content`, and `max_results` still have to be set when response size matters.
- `POST /extract`. `urls` is required. One request holds at most 20 URLs. Successful URLs are in `results`. Per-URL failures are in `failed_results`. Read both even when the status is 200. Options apply to every URL in the batch. `extract_depth` is `basic` or `advanced`. A failed extraction is not charged.
- `POST /map`. `url` is required. Use map before crawl when the site structure is unknown. `instructions` raises the mapping cost. A failed map is not charged.
- `POST /crawl`. `url` is required. Crawl cost is the mapping cost plus the extraction cost. `extract_depth` is `basic` or `advanced`. `format` is `markdown` or `text`.
- `POST /research`. `input` is required. `model` is `mini`, `pro`, or `auto`. `mini` is for a narrow question. `pro` is the wider report. `stream` true returns `text/event-stream` on this same path. It is not a second endpoint. Status values are `pending`, `in_progress`, `completed`, and `failed`. A research task can run longer than one request budget. `citation_format` is `numbered`, `mla`, `apa`, or `chicago`. `output_length` is `short`, `standard`, or `long`. Those lengths are targets, not hard caps. `exclude_domains` is a hard block, including subdomains. `include_domains` is only a preference.
- `GET /research/{request_id}`. Read status and, when completed, the result. Polling uses the default rate limit, not the 20-per-minute create limit.
- `POST /feedback`. Free. It does not spend credits. Send it asynchronously. A failure is not fatal and must not block the agent. Zero Data Retention means the free text and URLs sent here are not stored when that setting is on.
- `GET /usage`. Key and account credit totals for the current period. Optional `X-Project-ID`. Limited to 10 calls per 10 minutes.
- `POST /logs`. Per-request logs. A free account receives `403`. Paid plan or pay-as-you-go is required.
- `POST /org-usage`. Organization usage. `organization_name` is required and case-sensitive. The caller must own that organization. Not a search call.

## Parallel (official REST)

The repo does not assign a Parallel REST provider. Do not treat these paths as a replacement for the MCP, and do not attach them to a collector by guess. The registered connection is MCP `parallel-search-mcp` at `https://search.parallel.ai/mcp`. Its tools are `web_search` and `web_fetch`. It is assigned to Public page collection (`a3`) and Entity and record research (`a7`). Without a key it runs on the free tier. Granting `PARALLEL_API_KEY` sends it as `Authorization: Bearer` for higher limits.

Official Search and Extract REST is a different host. Base `https://api.parallel.ai`. Auth is the header `x-api-key`. Do not put a key value in the repo. For new calls use `/v1/search` and `/v1/extract`. Use `/v1beta/search` and `/v1beta/extract` only for an integration that already calls those beta paths. On `/v1/extract`, `full_content`, `fetch_policy`, and `excerpt_settings` belong inside `advanced_settings`. Sending the beta top-level `excerpts`, `full_content`, or `fetch_policy` to `/v1/extract` returns `422`. Do not rewrite a documented FindAll or Ingest path onto `/v1`.

- `POST /v1/search`. `search_queries` is required: at least one concise keyword query, 3–6 words, and 2–3 queries for the best result. `objective` is the natural-language goal used with those queries. `mode` is `turbo`, `fast`, `basic`, or `advanced`. Omitted mode defaults to `advanced`. `turbo` is the fastest. `fast` is high quality inside about a second. `basic` is low latency and works best with 2–3 queries. `advanced` is the higher-quality retrieval. `session_id` can tie a later extract to this search. `advanced_settings` holds source policy, fetch policy, and excerpt settings. When it is omitted, excerpts stay on.
- `POST /v1/extract`. `urls` is required. This is the page read that follows a search. When `advanced_settings` is omitted, excerpts are on and full content is off. Put `full_content`, `fetch_policy`, and `excerpt_settings` inside `advanced_settings`.

## Off-Nadir Delta (official REST)

The repo does not assign an Off-Nadir REST provider. Do not replace the MCP with these paths, and do not attach the REST host to a collector by guess. The registered connection is MCP `off-nadir-delta-mcp` at `https://offnadir-delta.com/api/v1/mcp`, with `OFF_NADIR_DELTA_API_KEY` sent as `Authorization: Bearer`. It is assigned to Entity and record research (`a7`), Artifact extraction (`a8`), and Local context (`a9`). The registered tools are `query_signals`, `get_world_brief`, `get_usage`, `search_imagery`, `plan_event_imagery`, `rank_imaging_priority`, `predict_satellite_passes`, `assess_signal`, `ask_analyst`, `get_analyst_job`, `query_developments`, `get_event_thread`, `list_watches`, `list_notifications`, `get_watch`, `search_entities`, and `get_entity`. Watch creation, updates, deletion, and notes stay off that MCP list.

Official REST lives under `https://offnadir-delta.com/api/v1`. Auth is `Authorization: Bearer` or the `X-API-Key` header. Do not put a key value in the repo or in browser code. A plan limit that is not included comes back as `meta.filter_clamp`, `meta.window_clamp`, or `plan_lock`. It is not applied silently. `401` is a missing or invalid key. `403` is a plan that does not include the endpoint. `402` is not enough tokens. `400` is invalid parameters. `404` is not found. `410` is retired and the body names the replacement. `429` includes `Retry-After`. Wait that long. Successful responses include `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`.

`/signals` is cursor-paginated. Pass `meta.next_cursor` back while `meta.has_more` is true. Each page is billed as one query.

### Reads

- `GET /api/v1/signals`. 3–50 tokens per page. Another account’s `watch_id`, or an unknown id, is `404`.
- `GET /api/v1/signals/{id}`. 1 token. `id` is the UUID from a signals result.
- `GET /api/v1/developments`. 3–20 tokens per page.
- `GET /api/v1/events/{eventId}/thread`. Free.
- `GET /api/v1/events/{eventId}/related`. 1 token per lookup.
- `GET /api/v1/thermal-anomalies`, `GET /api/v1/nightlight-anomalies`, `GET /api/v1/so2-anomalies`, `GET /api/v1/quake-exposures`, and `GET /api/v1/cyclone-exposures`. 3–10 tokens per page.
- `GET /api/v1/transit-anomalies`. 3 tokens per request.
- `GET /api/v1/imagery`. 2 tokens per search.
- `GET /api/v1/collection/plan`. 4 tokens. `event_id` is required. An id folded into another event resolves to that event, and `meta.merged_from_request` says so.
- `GET /api/v1/collection/priority` and `GET /api/v1/collection/observability`. 1 token each.
- `GET /api/v1/passes`. 2 tokens. Systematic Sentinel or Landsat passes are geometric predictions, not a checked acquisition plan.
- `GET /api/v1/elevation`. Free. Land only. No coverage over water is absence, not 0 m. `lat` with `lon` is a point. `bbox` is `lon_min,lat_min,lon_max,lat_max`.
- `POST /api/v1/elevation`. Free. The same measurement clipped to a ring. `polygon` is a WGS84 ring of at least 3 vertices, or a GeoJSON Polygon or Feature. `bbox` as four numbers is the alternative. The response names the clip in `measured_over`.
- `GET /api/v1/terrain`. `operation` is required. For `sar_geometry`, pass `bbox`, `incidence_deg`, and `look_azimuth_deg`. Do not default the look direction.
- `POST /api/v1/index-series`. 0.5 tokens per scene measured.
- `POST /api/v1/ships`. 5 tokens per detection. `item_id` is required and is a STAC item id from `GET /api/v1/imagery`.
- `GET /api/v1/brief`. Free. `period` is `daily` (default), `weekly`, or `monthly`. Daily covers the previous UTC day.
- `POST /api/v1/assess`. 5 or 15 tokens. `eventId` is required. A prior assessment for the same event and kind is cached and not charged again. Pass `context.imagery_handoff.parameters` through to `/api/v1/imagery` unchanged.
- `POST /api/v1/analyst`. 5–123 tokens, metered by what the run uses. `question` is required and at most 500 characters. `mode` is `fast` (default) or `deep`. Deep raises the ceiling to 415 tokens. The call waits about 95 seconds and returns 200, or 202 with `job_id`. Send `Idempotency-Key`. The same key is the same run and is not charged twice.
- `GET /api/v1/analyst/{jobId}`. Free. The run is charged once, on completion. `completed_steps` reaches `total_steps` only when status is `done`.
- `GET /api/v1/entities`. `q` is required and at least 2 characters. Reading the registry is free.
- `GET /api/v1/entities/{entityId}`. 1 token per lookup.
- `GET /api/v1/standing-orders`. Free read of what is already watched.
- `GET /api/v1/watches`. Free. A cursor belongs to the query that produced it.
- `GET /api/v1/watches/{watchId}`. Free.
- `GET /api/v1/notifications`. Free.
- `GET /api/v1/layer-sets/{layerSetId}` and `GET /api/v1/uploads`. Free.
- `GET /api/v1/usage`. Free. Balance and plan. A metered query can still succeed and charge against an older corpus.
- `GET /api/v1/status`. Pipeline freshness. Read this before assuming a metered answer is current.
- `GET /api/v1/version`. Free. No key.

### Off a normal mission

These change a workspace. They stay off a normal mission.

- `POST /api/v1/standing-orders`. Creates a watch.
- `POST /api/v1/monitoring`. Creates scene monitoring. Creation is free. Each later scene is metered.
- `POST /api/v1/watches`. Creates a watch. Event imagery checks are metered per day.
- `PATCH /api/v1/watches/{watchId}` and `DELETE /api/v1/watches/{watchId}`.
- `POST /api/v1/watches/{watchId}/notes` and `DELETE /api/v1/watches/{watchId}/notes/{noteId}`.
- `POST /api/v1/notifications/read`. Marks notifications read.
- `DELETE /api/v1/notification-channel` and `POST /api/v1/notification-channel/test`.
