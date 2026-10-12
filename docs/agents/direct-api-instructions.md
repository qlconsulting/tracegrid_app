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
