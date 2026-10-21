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

Next, only when rtrvr did not return the page, or when the run has a query and no URL. That order stays. Auth stays the existing server-side `NOTTE_API_KEY` bearer: `Authorization: Bearer` on every request. `Content-Type` is `application/json` on POST and PATCH. Base `https://api.notte.cc`. The OpenAPI contract is `https://api.notte.cc/openapi.json`.

`200` is success. `401` is a missing or invalid key, or credits exhausted (`X-Error-Class: NotteApiInvalidApiKeyError` for a bad key). `422` is a validation error and uses `status_code` `10422`. `429` is a rate limit or too many active sessions, agents, vaults, or personas. Rate-limit responses have `X-Error-Class: NotteApiRateLimitExceededError` and do not send `Retry-After`. Retry with backoff. A full active-resource quota uses `X-Error-Class: NotteApiMaxActiveResourcesError`. `500` is an execution error (`X-Error-Class: NotteApiExecutionError`). `529` means no browser capacity. Wait the `Retry-After` seconds. Branch on the status and `X-Error-Class`, not the message text. Per-key windows apply to `POST /sessions/start`, `POST /agents/start`, and `POST /prompts/improve` with `POST /prompts/nudge`. The window sizes depend on the plan.

- `POST /scrape` for a URL rtrvr did not collect. `url` is required. Official defaults are `only_main_content` false, `scrape_links` true, and `scrape_images` false, which is the body this base sends. Add `instructions` when the mission asks for a specific extract. `scrape_images` true is the only way this call collects images. `only_main_content` true drops navbars and footers.
- `POST /search` when the run has a query and no URL. `q` is required. `depth` is `standard` (default), `fast`, or `deep`. `outputType` is `searchResults` (default), `sourcedAnswer`, or `structured`.
- `GET /audit-events` only when the run asks for the Notte account trail. It is the audit trail of account and workspace changes. It is not called while collecting a page. `limit` is 1 to 100 and defaults to 50. Pass `next_cursor` back as `cursor`. Optional filters are `since`, `until`, `action`, `entity_type`, and `actor_id`.

Registered names: `notte-scrape`, `notte-search`, `notte-audit`. Only the shape asked.

The rest of the OpenAPI is not an a3 base call and does not change the rtrvr, Notte, Search1API order. `GET /health` and `GET /ready` are checks. `GET /usage` and `GET /usage/logs` read the account. `POST /scrape_from_html` scrapes supplied HTML and is not the page-collection scrape. Sessions, agents, functions, vaults, profiles, personas, mailboxes, secrets, payments, managed-auth connect links, and prompt helpers change or depend on a Notte workspace. They stay off a normal page-collection mission.

- `POST /sessions/start`, `GET /sessions`, `GET /sessions/{session_id}`, `DELETE /sessions/{session_id}/stop`.
- `GET /sessions/{session_id}/auth`, `GET /sessions/{session_id}/profile-preview`, `GET /sessions/{session_id}/workflow/code`, `GET /sessions/{session_id}/debug`, `GET /sessions/{session_id}/offset`, `GET /sessions/{session_id}/network/logs`, `GET /sessions/{session_id}/replay`.
- `POST /sessions/{session_id}/page/observe`, `POST /sessions/{session_id}/page/screenshot`, `POST /sessions/{session_id}/page/execute`, `POST /sessions/{session_id}/page/scrape`.
- `POST /sessions/{session_id}/cookies` (`cookies` required) and `GET /sessions/{session_id}/cookies`.
- `POST /sessions/{session_id}/files`, `GET /sessions/{session_id}/files`, `GET /sessions/{session_id}/files/{file_id}`, `DELETE /sessions/{session_id}/files/{file_id}`.
- `POST /agents/start` (`task` and `session_id` required), `GET /agents`, `GET /agents/{agent_id}`, `GET /agents/{agent_id}/workflow/code`, `DELETE /agents/{agent_id}/stop`.
- `GET /functions/health`, `GET /functions`, `POST /functions`, `POST /functions/{function_id}`, `PATCH /functions/{function_id}`, `GET /functions/{function_id}`, `DELETE /functions/{function_id}`, `POST /functions/{function_id}/fork`, `POST /functions/{function_id}/rollback` (`version` required), `POST /functions/{function_id}/schedule` (`cron` and `variables` required), `DELETE /functions/{function_id}/schedule`.
- `POST /functions/{function_id}/runs/start` (`workflow_id` required), `GET /functions/{function_id}/runs`, `GET /functions/{function_id}/runs/{run_id}`, `PATCH /functions/{function_id}/runs/{run_id}` (`status` required), `DELETE /functions/{function_id}/runs/{run_id}`, `POST /functions/{function_id}/runs/{run_id}/payloads/{field}/upload` (`size_bytes` and `sha256` required), `GET /functions/{function_id}/runs/{run_id}/payloads/{field}`.
- `GET /vaults`, `POST /vaults/create`, `GET /vaults/{vault_id}`, `PATCH /vaults/{vault_id}` (`name` required), `DELETE /vaults/{vault_id}`, `POST /vaults/{vault_id}/credentials` (`url` and `credentials` required), `GET /vaults/{vault_id}/credentials`, `DELETE /vaults/{vault_id}/credentials`, `POST /vaults/{vault_id}/card` (`credit_card` required), `GET /vaults/{vault_id}/card`, `DELETE /vaults/{vault_id}/card`.
- `GET /profiles`, `POST /profiles/create`, `GET /profiles/{profile_id}`, `DELETE /profiles/{profile_id}`, `POST /profiles/{profile_id}/duplicate`, `POST /profiles/{profile_id}/cookies` (`cookies` required), `GET /profiles/{profile_id}/cookies`.
- `GET /personas`, `POST /personas/create`, `GET /personas/{persona_id}`, `PATCH /personas/{persona_id}` (`name` required), `DELETE /personas/{persona_id}`, `GET /personas/{persona_id}/emails`, `GET /personas/{persona_id}/sms`.
- `GET /mailboxes`, `GET /mailboxes/{mailbox_id}`, `POST /mailboxes/connect-token` (`success_redirect_uri`, `error_redirect_uri`, and `allowed_origin` required), `POST /mailboxes/sync`, `PATCH /mailboxes/{mailbox_id}` (`allow_all_senders` required), `DELETE /mailboxes/{mailbox_id}`.
- `GET /secrets`, `POST /secrets` (`namespace`, `name`, and `value` required), `GET /secrets/{name}`, `DELETE /secrets/{secret_id}`.
- `POST /payments/connect`, `POST /payments/disconnect`, `POST /sessions/{session_id}/payments` (`amount`, `currency`, `merchant_url`, `merchant_name`, and `description` required), `GET /payments/{payment_id}`.
- `POST /managed-auth/connect-links` (`template_id` and `label` required), `POST /managed-auth/connect-links/context`, `POST /managed-auth/connect-links/mailboxes`, `POST /managed-auth/connect-links/mailboxes/connect`, `POST /managed-auth/connect-links/mailboxes/sync` (`mailbox_id` required), `POST /managed-auth/connect-links/submit` (`credentials` required), `GET /managed-auth/connect-links/status`.
- `POST /prompts/improve` (`prompt` required) and `POST /prompts/nudge` (`task` and `agent_messages` required).
- `POST /anything/start` (`task` required).
- `POST /scrape_from_html`.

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

Both call Tracetify. CreatorLookup is Entity Discovery only. Retired 2026-10-16 (owner decisions): LeadOcean is no longer an agent base — it is the system-embedded people/business path (`lib/tracegrid/analyst/people-business`), run by the system at intake and at the start of execution, with the record handed to the agents as context to verify; and the LocalTry MCP is retired — LocalTry is used only as the encoded Social Research API (`lib/tracegrid/analyst/social-research/localtry.ts`).

## LeadOcean (`a5` only) — RETIRED as an agent base, 2026-10-16

Kept for history. The owner folded this into the system-embedded people/business path; no agent calls LeadOcean. The notes below describe the former REST base.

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

## LocalTry (`a5` and `a7`) — RETIRED, 2026-10-16

The `localtry-mcp` MCP server is no longer registered and no agent calls LocalTry. LocalTry is used only as the encoded Social Research API, called by the system with `LOCALTRY_RESEARCH_API_KEY` (`lib/tracegrid/analyst/social-research/localtry.ts`).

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

## AltGen (not a collector)

The repo does not assign AltGen to a collector. The grid preview calls `POST /v1/scraper/scan` only. Do not treat the host as a collector base.

Base `https://api.altgen.io/v1`. Every request sends the API key in the `x-api-key` header. Do not put a key value in the repo or in browser code. A `429` means the plan limit was exceeded. Wait for the retry window. Errors are JSON with `status`, `cause`, and `message`.

`POST /images/generate` requires `url`. Optional `style` is `terse`, `concise`, `direct`, or `elaborated`. Optional `preset` is `ecommerce`, `real_estate`, `food_restaurant`, `travel_hospitality`, `fashion`, `art_gallery`, `medical_healthcare`, `news_editorial`, `social_media`, or `technical_documentation`. `languages` holds one or more of the documented language codes. `customPrompt` is at most 300 characters. `pageContext` may hold `pageTitle`, `pageDescription`, `nearbyText`, `productName`, and `brandName`. Success is `201`.

`POST /scraper/scan` requires `url`. Success is `200`.

`POST /upload/file` requires `key`. The response returns `uploadUrl` and `key`. PUT the file to that presigned URL. It expires after 15 minutes. Build the CDN URL from the returned key and pass that URL to generate.

`POST /batches` requires `images` (1 to 5000). Each image requires `url`. Optional `type` is `bulk_upload`, `csv_import`, or `page_scraper`. `GET /batches`, `GET /batches/{id}`, and `POST /batches/{id}/retry-failed` read or retry a batch. `GET /images` lists images. `GET /images/{id}`, `PATCH /images/{id}`, `DELETE /images/{id}`, and `POST /images/{id}/retry` act on one image. `GET /export` requires `format`.

### Off a normal mission

These change an account or are internal workers. They stay off a normal mission.

- `GET /settings`, `PUT /settings`, `POST /settings/onboarding/complete`.
- `GET /webhooks`, `POST /webhooks`, `GET /webhooks/{id}`, `PUT /webhooks/{id}`, `DELETE /webhooks/{id}`, `GET /webhooks/{id}/attempts`, `POST /webhooks/test`.
- `POST /pubsub/on-user-created`, `POST /pubsub/on-webhook-delivery`, `POST /pubsub/on-batch-completed`.
- `POST /cloud-tasks/process-batch-item`.
- `GET /notifications`, `GET /notifications/count`, `POST /notifications/read`, `GET /notifications/preferences`, `POST /notifications/mute`, `POST /notifications/unmute`.
- `POST /scheduler/hello`, `POST /scheduler/appsumo-credits-renewal`, `POST /scheduler/appsumo-founder-emails`.
- `POST /appsumo/redeem`, `GET /credits/transactions`, `POST /credits/checkout`.
- `POST /subscriptions/checkout`, `GET /subscriptions`, `POST /subscriptions/downgrade`, `POST /subscriptions/cancel`, `POST /subscriptions/portal`.
- `GET /featurebase/jwt`, `POST /import/validate`.

## Springer Nature (`a7` and `a8`)

The repo assigns two REST providers on `https://api.springernature.com`. Metadata (`springer-meta-api`, `SPRING_NATURE_META_API_KEY`) is Entity and record research (`a7`) only. Open access (`springer-openaccess-api`, `SPRING_NATURE_OPEN_ACCESS_API_KEY`) is `a7` and Artifact extraction (`a8`). The key is the query parameter `api_key`. Do not put a key value in the repo. The pages do not document a header key.

- `GET /meta/v2/json`. The current metadata call. The documented first call passes `q` as a DOI query.
- `GET /meta/v1`. The page labels this the initial endpoint for basic metadata.
- `GET /openaccess/json`. Metadata for open access articles. The documented URL uses `api_key`.
- `GET /openaccess/jats`. Full text where it is available.

Subscription XML data is not a path these pages enable for this app.

## Pusher Channels (not a collector)

The repo does not assign Pusher. Do not guess a collector. The docs index presents the Channels HTTP API as the direct API. Beams is documented as server SDKs, not as this REST list.

Host `http://api-CLUSTER.pusher.com` or HTTPS. `CLUSTER` is the app cluster, such as `mt1`. Every request needs query authentication: `auth_key`, `auth_timestamp` within 600 seconds, `auth_version` `1.0`, `body_md5` as the hex MD5 of a non-empty body, and `auth_signature`. The signature is the hex HMAC-SHA256 of `METHOD\nPATH\n` plus the query parameters sorted by key, keys lowercased, joined as a query string and not URL-escaped. Sign with the app secret. Do not copy a key, secret, or example signature. GET parameters go in the query. POST parameters should be a JSON body with `Content-Type: application/json`. HTTP Keep-Alive is supported.

`200` is success. `400` is an error with details in the body. `401` is authentication. `403` means the app is disabled or over the message quota. Event data larger than 10KB is `413`.

### Reads

- `GET /apps/[app_id]/channels`. Occupied channels. `filter_by_prefix` limits the names. `info=user_count` is presence channels only. Asking for it without that limit is `400`.
- `GET /apps/[app_id]/channels/[channel_name]`. `occupied` is always returned. `user_count` is presence only. `subscription_count` is not presence and is off until enabled in the app settings. `cache` is for cache channels.
- `GET /apps/[app_id]/channels/[channel_name]/users`. Presence channels only. Any other channel type is `400`.

### Off a normal mission

Publishing and ending connections change a workspace. They stay off a normal mission.

- `POST /apps/[app_id]/events`. `name` and `data` are required. `channels` holds at most 100 names, or send one `channel`. `socket_id` excludes one connection. `info` makes the publish count as two messages. Counts are computed independently of the broadcast.
- `POST /apps/[app_id]/batch_events`. `batch` is an array of events, at most 10 on a multi-tenant cluster. Each event requires `name`, `data`, and `channel`.
- `POST /apps/[app_id]/users/[user_id]/terminate_connections`. No extra parameters. The user can reconnect.

## Pearch (official REST)

The repo does not assign a Pearch REST provider. Do not treat this host as a collector base, and do not replace the MCP. The registered connection is MCP `pearch-mcp` at `https://mcp.pearch.ai/mcp`, with `PEARCH_API_KEY` sent as `Authorization: Bearer`. It is assigned to Entity Discovery (`a5`) and Entity and record research (`a7`). Its tools are `search_people`, `search_company_leads`, `get_profile`, and `get_user_info`. Arguments `base_url` and `api_key` stay blocked.

Official REST base `https://api.pearch.ai/`. Auth is `Authorization: Bearer`. Do not put a key value in the repo. `GET /v1/user` resolves the user from that exact bearer key and echoes the key in `user.api_key`. Do not copy that field into a log or a record.

- `POST /v2/search`. `query` is natural language, or use structured requirements. `custom_filters` AND across keys and OR within a key. `type` `pro` runs about 30 to 180 seconds. `type` `fast` is under about 50 seconds. Pagination is only `thread_id` plus `limit` and optional `offset`. Changing filters with a `thread_id` is `400`. The same `thread_id` and `limit` is a cached reload. `score` is present only when `profile_scoring` is true. Cost is profiles returned times the selected type and the insight, freshness, and reveal options. The search page names `/v2/search`, `/v2/search/count`, and `/v2/search/submit` as sharing 60 real searches per 60 seconds. Cached thread reloads are 120 per 60 seconds. A `429` includes the window. A search is capped at 1000 results. `total_estimate` on this response is the estimate. Do not use the count endpoint only to estimate. An async webhook requires `async` true.
- `POST /v2/search/count`. Same query shapes as a superfast search, and it does not return profiles. The search page says not to use this only to estimate a total. `stats` true aggregates a sample of up to 1000 profiles.
- `POST /v2/search_company_leads`. Companies and leads. A company-only call sends `company_query` alone.
- `POST /v2/search/feedback`, `GET /v2/search/feedback`, and `DELETE /v2/search/feedback`. Ratings belong to the thread. Copy `thread_id` to `chat_thread_id` and `uuid` to `search_call_uuid` from a completed search. Deleting a missing rating returns success with `deleted` false.
- `GET /v1/profile`. One of `docid`, `uuid`, or `email`.
- `POST /v1/profile/batch`. 1 to 100 items. Each item is exactly one of `docid`, `uuid`, or `email`. A valid batch is HTTP 200 even when an item is missing. Read each result's `http`, `profile`, and `error`.
- `GET /v2/company`. Exactly one of `linkedin_slug` or `domain`.
- `POST /v1/upsert_jobs`. One custom index per account. Cost is 1 credit per job. Each job has `job_id` and `job_description`.
- `POST /v1/find_matching_jobs`. Cost is 1 credit per found job. Upsert the index first.
- `GET /v1/list_jobs`. Cost 0. Newest first. `limit` bounds the list.
- `POST /v1/delete_jobs`. Permanent. Cost 0.
- `GET /v1/user` and `GET /v1/api_call_history`. Account and history. Do not copy the echoed key.
- `GET /v1/api_keys/capabilities`. Cost 0.

### Off a normal mission

Organization key and member routes are owner-only and change the account. They stay off a normal mission. Creating a member key returns the secret only in that response. Do not copy it.

- `GET /v1/organizations/{org_id}/api_keys`.
- `POST /v1/organizations/{org_id}/members/{member_id}/api_keys`.
- `DELETE /v1/organizations/{org_id}/api_keys/{key_id}`.
- `GET /v1/organizations/{org_id}/members`, `POST /v1/organizations/{org_id}/members`.
- `PATCH /v1/organizations/{org_id}/members/{member_id}`, `DELETE /v1/organizations/{org_id}/members/{member_id}`.
- `DELETE /v1/organizations/{org_id}/members/invites/{invite_id}`.

## NewsAPI.ai (official REST)

This is Event Registry at `https://eventregistry.org`. It is not NewzAI. NewzAI stays the MCP `newzai` at `https://api.newzai.ai/mcp/` for Public page collection (`a3`) and Local context (`a9`). The repo does not assign NewsAPI.ai. Do not guess a collector.

Auth is the `apiKey` URL parameter. A free registration gives 2,000 tokens. More than that needs a paid plan. Do not put a key value in the repo. A delegated OAuth token is the alternative the introduction documents: `Authorization: Bearer` replaces `apiKey`, those calls spend the user's own token quota, access tokens last 15 minutes, and refresh tokens rotate on every use. Do not copy a client secret, access token, or refresh token.

`2xx` is success. `204` means the request succeeded and the information is not available. `400` is a bad or missing parameter. `401` means the token limit was reached and the request is rejected. `429` means more than 5 requests are running at once. Make requests one after another. `403` means the IP or account is disabled, or the tokens are used. `500` is an internal error. `503` means the service is unavailable.

One query may include at most these conditions. Trial, then paid: sources 1,000 then 50,000; keywords 15 then 60; concepts 15 then 60; categories 10 then 20; languages 5 then 10; locations 10 then 15.

Token cost depends on the request and on whether the data is recent (the last 30 days) or archive (since 2014, charged per year covered). Search articles: 1 token recent, 5 tokens per searched year. Search events: 5 tokens recent, 20 per year. Simple aggregates (top concepts, tag cloud, locations, timeline, sources, sentiment, concept graph, categories): 5 tokens recent, 10 per year. Complex aggregates (concept trends, date mentions, event clustering, similar events): 10 tokens recent, 50 per year. Text analytics is charged per document and is below one token per document.

Text analytics are `GET` on `https://analytics.eventregistry.org/api/v1`. `text` is required for annotate. Article, event, and suggest calls are `GET` on `https://eventregistry.org`.


- `GET /annotate` on `https://analytics.eventregistry.org/api/v1`. identify people, locations, organizations and things mentioned in the document
- `GET /categorize` on `https://analytics.eventregistry.org/api/v1`. Categorize the content into a set of predefined categories
- `GET /semanticSimilarity` on `https://analytics.eventregistry.org/api/v1`. Compute semantic similarity of two documents, potentially in different languages
- `GET /sentiment` on `https://analytics.eventregistry.org/api/v1`. Vocabulary based sentiment detection
- `GET /sentimentRNN` on `https://analytics.eventregistry.org/api/v1`. Neural networks based approach to sentiment detection
- `GET /extractArticleInfo` on `https://analytics.eventregistry.org/api/v1`. Extract article information (title, body, authors, ...) from article URL
- `GET /detectLanguage` on `https://analytics.eventregistry.org/api/v1`. Detect the language of the input text
- `GET /api/v1/article/getArticles` on `https://eventregistry.org`. Obtain articles that match one or more search conditions
- `GET /api/v1/article/getArticlesForTopicPage` on `https://eventregistry.org`. Obtain articles that match a user generated topic page
- `GET /api/v1/article/getArticle` on `https://eventregistry.org`. Obtain details about a single or multiple news articles
- `GET /api/v1/minuteStreamArticles` on `https://eventregistry.org`. The minute stream of news articles added to Event Registry
- `GET /api/v1/articleMapper` on `https://eventregistry.org`. Mapping of the article URLs to the internal article URIs
- `GET /api/v1/event/getEvents` on `https://eventregistry.org`. Retrieve a list of events that match one or more search conditions
- `GET /api/v1/event/getEventsForTopicPage` on `https://eventregistry.org`. Obtain events that match a user generated topic page
- `GET /api/v1/event/getEvent` on `https://eventregistry.org`. Obtain details about a single event
- `GET /api/v1/minuteStreamEvents` on `https://eventregistry.org`. The stream of events that were added or updated in the last minute
- `GET /api/v1/event/getBreakingEvents` on `https://eventregistry.org`. Retrieve the list of breaking events
- `GET /api/v1/suggestConceptsFast` on `https://eventregistry.org`. Retrieve the concept URI for a given concept label/prefix
- `GET /api/v1/suggestCategoriesFast` on `https://eventregistry.org`. Retrieve the category URI for a given category label/prefix
- `GET /api/v1/suggestSourcesFast` on `https://eventregistry.org`. Retrieve the source URI for a given source name or url
- `GET /api/v1/suggestAuthorsFast` on `https://eventregistry.org`. Retrieve the author URI for a given author name
- `GET /api/v1/suggestLocationsFast` on `https://eventregistry.org`. Retrieve the location URI for a given location name
- `GET /api/v1/getEventForText` on `https://eventregistry.org`. Identify a recent event that best matches your input text and return a list of articles about the event

The minute stream of articles is the call that can return more than 100 articles. `recentActivityArticlesMaxArticleCount` defaults to 100 and the maximum specified value is 2,000. Tokens match the number of articles returned. Pass the documented `recentActivityArticlesNewsUpdatesAfterUri`, `recentActivityArticlesBlogUpdatesAfterUri`, or `recentActivityArticlesPrUpdatesAfterUri` name for the data type you need. Do not send the starred placeholder name.

## Exa (official REST)

The repo does not assign an Exa REST provider. Do not treat these paths as a collector base, and do not replace the MCP. The registered connection is MCP `exa-mcp` at `https://mcp.exa.ai/mcp`. It is assigned to Public page collection (`a3`), Entity Discovery (`a5`), and Entity and record research (`a7`). Without a key it runs on the free tier. Granting `EXA_API_KEY` sends it as `x-api-key`.

Official REST base `https://api.exa.ai`. Auth is `Authorization: Bearer` or the `x-api-key` header. Do not put a key value in the repo. The specs at `https://exa.ai/docs/exa-spec.yaml` and `https://exa.ai/docs/team-management-spec.yaml` are the schema source. Search and contents are the page calls. `POST /search` can include contents. `POST /findSimilar` is deprecated in favor of `/search` with a query that describes the source.


- `POST /search`. Search
- `POST /contents`. Contents
- `POST /answer`. Answer
- `POST /findSimilar`. Find similar links
- `POST /monitors`. Create a monitor
- `GET /monitors`. List monitors
- `POST /monitors/batch`. Batch action on monitors
- `GET /monitors/{id}`. Get a monitor
- `PATCH /monitors/{id}`. Update a monitor
- `DELETE /monitors/{id}`. Delete a monitor
- `POST /monitors/{id}/trigger`. Trigger a monitor
- `GET /monitors/{id}/runs`. List runs
- `GET /monitors/{id}/runs/{runId}`. Get a run
- `POST /agent/runs`. Create a run
- `GET /agent/runs`. List runs
- `GET /agent/runs/{id}`. Get a run
- `DELETE /agent/runs/{id}`. Delete a run
- `POST /agent/runs/{id}/cancel`. Cancel a run
- `POST /agent/runs/{id}/stop`. Stop a run
- `GET /agent/runs/{id}/events`. List run events
- `POST /batches`. Create a batch
- `GET /batches`. List batches
- `GET /batches/{id}`. Get a batch
- `DELETE /batches/{id}`. Delete a batch
- `POST /batches/{id}/cancel`. Cancel a batch
- `GET /v0/teams/me`. Get team info
- `POST /v0/websets`. Create a Webset
- `GET /v0/websets`. List all Websets
- `GET /v0/websets/{id}`. Get a Webset
- `POST /v0/websets/{id}`. Update a Webset
- `DELETE /v0/websets/{id}`. Delete a Webset
- `POST /v0/websets/{id}/cancel`. Cancel a running Webset
- `POST /v0/websets/{webset}/searches`. Create a Search
- `GET /v0/websets/{webset}/searches/{id}`. Get a Search
- `POST /v0/websets/{webset}/searches/{id}/cancel`. Cancel a running Search
- `POST /v0/websets/{webset}/enrichments`. Create an Enrichment
- `PATCH /v0/websets/{webset}/enrichments/{id}`. Update an Enrichment
- `GET /v0/websets/{webset}/enrichments/{id}`. Get an Enrichment
- `DELETE /v0/websets/{webset}/enrichments/{id}`. Delete an Enrichment
- `POST /v0/websets/{webset}/enrichments/{id}/cancel`. Cancel a running Enrichment
- `GET /v0/websets/{webset}/items/{id}`. Get an Item
- `DELETE /v0/websets/{webset}/items/{id}`. Delete an Item
- `GET /v0/websets/{webset}/items`. List all Items for a Webset
- `POST /v0/websets/preview`. Preview a webset
- `POST /v0/monitors`. Create a Monitor
- `GET /v0/monitors`. List Monitors
- `GET /v0/monitors/{id}`. Get Monitor
- `PATCH /v0/monitors/{id}`. Update Monitor
- `DELETE /v0/monitors/{id}`. Delete Monitor
- `GET /v0/monitors/{monitor}/runs`. List Monitor Runs
- `GET /v0/monitors/{monitor}/runs/{id}`. Get Monitor Run
- `POST /v0/imports`. Create an Import
- `GET /v0/imports`. List Imports
- `GET /v0/imports/{id}`. Get Import
- `PATCH /v0/imports/{id}`. Update Import
- `DELETE /v0/imports/{id}`. Delete Import
- `POST /v0/webhooks`. Create a Webhook
- `GET /v0/webhooks`. List webhooks
- `GET /v0/webhooks/{id}`. Get a Webhook
- `PATCH /v0/webhooks/{id}`. Update a Webhook
- `DELETE /v0/webhooks/{id}`. Delete a Webhook
- `GET /v0/webhooks/{id}/attempts`. List webhook attempts
- `GET /v0/events`. List all Events
- `GET /v0/events/{id}`. Get an Event

Monitors, webhooks, imports, and webset writes change a workspace. Those writes stay off a normal mission. `POST /v0/webhooks` returns the signing secret only on creation. Do not copy it. `GET /v0/webhooks/{id}` does not return the secret. Agent `POST /agent/runs/{id}/cancel` bills usage already accrued and returns no results. `POST /agent/runs/{id}/stop` is only for `ultra` effort and returns what was gathered. `POST /monitors/batch` defaults to `dry_run` true.

Team-management lives on `https://admin-api.exa.ai/team-management` and changes API keys. It stays off a normal mission. The paths are `POST /api-keys`, `GET /api-keys`, `GET /api-keys/{id}`, `PUT /api-keys/{id}`, `DELETE /api-keys/{id}`, and `GET /api-keys/{id}/usage`. Do not copy a key.

## Equibles (`a7` and `a10`)

The registered connection is MCP `equibles-mcp` at `https://mcp.equibles.com/mcp`. It is assigned to Entity and record research (`a7`) and Technical analysis (`a10`). Auth is OAuth, or an API key as `Authorization: Bearer` or `?api_key=`. Do not replace that MCP, and do not put a key value in the repo. A key uses the prefix `eq_` and is shown once. Prefer the header. `?auth=oauth` contains no secret and is the Grok setup URL. The default URL allows `initialize` and `tools/list` without a key. A tool call without auth is `401`. Keyless metadata is capped at 60 requests per minute per IP, with `Retry-After: 60`.

`X-Equibles-Output-Format: gcf`, or `output_format=gcf` beside a URL key, asks for compact tables on the requests the MCP page lists. Prices, statements, insider trades, dividends, 13F, and filing search stay markdown. Each data call counts against the daily limit. `ReportProblem` and `SuggestToolImprovement` are free and are not a substitute for an answer. The catalog excludes portfolio writes and those feedback tools from the registered tool list.

MCP and REST share one daily counter, reset at 00:00 UTC. Free is 100 requests a day, Plus 10,000, Pro 100,000. The pricing page is the live allowance. REST `400` through `599` do not consume the allowance. Each successful REST request counts once, including each page. Each key or OAuth account runs at most 4 MCP tool calls at once. Extra calls wait up to 20 seconds. A call with no slot returns a tool result that starts "Too many parallel Equibles requests" and does not count. A call with no JSON-RPC id gets `429` and `Retry-After: 5`. Over the daily limit, MCP text starts "Daily call limit exceeded". REST returns `429` with code `rate_limited` and `Retry-After`.

REST base `https://api.equibles.com`. Paths below are under `/v1` on that host. The OpenAPI spec is `https://api.equibles.com/openapi/v1.json`. Every REST request needs a key. There is no keyless REST path. JSON fields are camelCase. Dates are `YYYY-MM-DD`. `v1` does not take breaking changes. Paged lists use `limit` and `offset` and return `data` plus `meta`. `meta.hasMore` means another page. Maximum `limit` is 500. `limit` of zero or less is `400`. Unknown query parameters are `400` `invalid_parameter`. A retired US ticker works on the company-history endpoints the guide names. Prices, dividends, valuation, filing lists and search, holdings, and short data take current tickers only.

`200` is a successful read. `400` is `invalid_parameter`. `401` is `unauthorized`. `403` is `forbidden` when the plan does not include the data or the action is not allowed. Intraday quotes, live quotes, option chains, and trackers are plan-gated. Index-forecast candidates without the plan return `200` with `candidatesLocked` true and empty `rows`. `404` is `not_found`. `429` is `rate_limited`. `500` is `internal_error`. `503` is `service_unavailable`. Counted responses send `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`. Public-data GETs are safe to retry. On `429`, wait `Retry-After`. On `500`, retry with backoff. Repeating a portfolio create can duplicate data.

Ratio fields are not on one scale. Read the scale on the endpoint you call. `shortInterestPercentOfShares` arrives as a fraction.

### Reads


- `GET /v1/stocks/{ticker}/analyst-estimates`. Read verified analyst consensus, including company, product, segment and operating forecasts with original units and publication dates. Values and period labels retain the source's units and accounting basis. Reading never runs a scraper.
- `GET /v1/stocks/{ticker}/buyback-programs`. A company's share-repurchase picture: tracked buyback programs, the latest authorization figures, and the repurchase history (cash spent, shares, average price) by fiscal year and recent quarters. Figures are XBRL facts plus verified extractions; empty when nothing is on file.
- `GET /v1/stocks/{ticker}/atm-programs`. A company's at-the-market (ATM) equity offering programs: original agreement date and stated precision, latest amendment, money and/or share capacity, cumulative sold and remaining figures with their own as-of dates, expiry, derived utilization/expiry flags, and source filings. Bare table figures are normalized only from an exact grounded filing scale header. Figures come from verified extractions of the company's own 10-K/10-Q/8-K filings scanned over roughly the last 13 months (ATM programs have no tagged XBRL equivalent) — an empty list means no program was captured there, NOT proof the company runs no ATM program.
- `GET /v1/fda/catalysts`. Scheduled FDA advisory-committee (AdComm) meetings — announced regulatory catalyst dates for biotech and pharma — soonest first. Sourced from the FDA.gov advisory-committee calendar: a forward-looking calendar whose historical coverage begins November 2025, with no stock-ticker linkage; follow each row's sourceUrl to see the product or sponsor under review.
- `GET /v1/cftc/contracts`. Search tracked CFTC futures contracts. An exact market code or verified futures alias wins; otherwise every punctuation-independent query word must match before a sparse any-word fallback. Results are sorted by category then market name. The tracked universe is a curated set of ~35 major contracts; omit query to list all of them (the default limit fits the full universe).
- `GET /v1/cftc/contracts/{marketCode}/positions`. Weekly Commitments of Traders (COT) positioning reports for a futures contract, newest first.
- `GET /v1/cftc/positions/latest`. Latest COT positioning snapshot across all tracked futures contracts, sorted by category then market name. Net positions are long minus short; report fields are null for contracts without stored reports yet.
- `GET /v1/congress/members`. Search the tracked congressional roster by punctuation-independent name words in any order, sorted by name. Exact filed names and verified aliases win; otherwise every word must match before a sparse any-word fallback. hasMore flags a truncated match set.
- `GET /v1/congress/trades`. Congressional stock trades filtered by ticker and/or member, newest first. At least one of ticker or memberId is required; when both are given the filters combine. Amounts are the disclosed STOCK Act band bounds, never exact figures; filingDate is when the market could first know of the trade.
- `GET /v1/congress/members/{id}/net-worth`. A congress member's net worth history from annual financial disclosures, newest first. Values are bands (minimum-maximum), read from electronically filed reports only — a missing year means no electronic filing, not zero net worth.
- `GET /v1/congress/market-activity`. Market-wide congressional trading activity: per-stock aggregates of every trade disclosed in the trailing window across all members and tickers, ranked by estimated net flow. Flows are estimates — each trade counts as the midpoint of its disclosed amount range. The window is anchored on the disclosure (filing) date because STOCK Act filings lag the trade by up to ~45 days.
- `GET /v1/stocks/{ticker}/correlated`. Stocks whose daily price returns are most (or least) correlated with one stock — Pearson correlation of daily log returns on raw closes inside each exact listing's comparable post-split interval, computed over the trading days both stocks priced. Dividends are excluded; correlations are never computed on price levels. Candidates need a $100M market cap and enough overlapping trading days; each row reports the observation count behind its coefficient.
- `GET /v1/stocks/{ticker}/debt-profile`. Get source-linked reported debt balances, company-reported total history, and identified notes, loans, or facilities with filing and covenant coverage. Reported balance categories remain separate and do not imply completed instrument extraction.
- `GET /v1/stocks/{ticker}/debt-instruments/{instrumentId}`. Get one durable debt instrument by its Equibles identifier, including every linked filing observation, verified covenant term, and governing or amending document.
- `GET /v1/stocks/{ticker}/dividends`. Stored declared cash dividends for an exact stock or ETF listing, newest ex-date first. A share class or fund series never inherits another listing's payments. Future ex-dates can appear after declaration.
- `GET /v1/stocks/{ticker}/investor-events`. A company's investor events — earnings calls plus other webcast events (conferences, investor days, shareholder meetings) — newest first. Event ids feed the per-event speakers and slides endpoints.
- `GET /v1/stocks/{ticker}/earnings-calls/{fiscalYear}/{fiscalQuarter}`. The earnings-call event for a fiscal quarter — the record grouping the quarter's call artefacts (audio, transcript, slide deck, 8-K earnings release), with the release's extracted guidance rows when approved ones exist.
- `GET /v1/stocks/{ticker}/earnings-calls/{fiscalYear}/{fiscalQuarter}/speakers`. The speaker-labelled transcript of a fiscal quarter's earnings call — every turn in order, attributed to the real person only when the identity resolution is trusted. Long calls page via offset; totalTurnCount and hasMore signal the remainder.
- `GET /v1/investor-events/{eventId}/speakers`. The speaker-labelled transcript of an investor event by its event id — the route for conferences and other non-earnings events, which have no fiscal quarter to key on. Long events page via offset; totalTurnCount and hasMore signal the remainder.
- `GET /v1/stocks/{ticker}/earnings-briefs`. The AI earnings brief for a company's recent calls — a verifier-approved TL;DR, bullish and bearish points, verbatim pull-quotes, a deterministic narrative shift, and company-guidance updates plus reported results versus prior company guidance when available. Newest quarter first.
- `GET /v1/stocks/{ticker}/call-insights`. The AI-scored insights for a company's recent calls — management tone and hedging scores plus key themes with mention counts. Newest call first, verifier-approved.
- `GET /v1/investor-events/{eventId}/slides`. Metadata for an investor event's captured slide deck: a PDF deck links to the file stream, an image-slideshow deck lists its slide-image URLs in order.
- `GET /v1/investor-events/{eventId}/slides/file`. Streams an investor event's captured slide-deck PDF.
- `GET /v1/etfs`. Search exchange-traded funds and products by ticker, fund name, or sponsor. ETF identity comes from the authoritative active security-type directory; SEC series facts are attached when a matching Form NPORT-P series is stored.
- `GET /v1/etfs/{ticker}`. Get an ETF profile with exact-ticker settled market performance, split-safe range coverage, SEC-reported assets and concentration, asset and country allocation, and the ten largest stored portfolio holdings. Fields unavailable from the current SEC holdings dataset are omitted rather than inferred.
- `GET /v1/etfs/{ticker}/holdings`. Get an ETF's stored holdings from its latest SEC Form NPORT-P report, largest position first. holdingsCoverage is fullPortfolio, trackedEquitiesOnly, or unknown when counts are missing or inconsistent.
- `GET /v1/stocks/{exchange}/{ticker}/director-transactions`. 
- `GET /v1/stocks/{exchange}/{ticker}/financial-reports`. 
- `GET /v1/stocks/{exchange}/{ticker}/financial-reports/native`. List captured native financial reports for the exact listed issuer.
- `GET /v1/stocks/{exchange}/{ticker}/financial-reports/native/{reportId}`. Read reported numeric occurrences with exact periods, units and source statement roles.
- `GET /v1/stocks/{exchange}/{ticker}/european-fund-holdings`. 
- `GET /v1/stocks/{ticker}/filings`. SEC filings and earnings call transcripts for a stock, newest first. Document ids feed the per-document line and keyword-search endpoints. Investor-relations news items and European ESEF reports are excluded from the unfiltered list, and each is reachable by asking for it: documentType=IrNews or documentType=EsefAnnualReport or documentType=EsefReport.
- `GET /v1/filings`. Stored SEC filings and earnings call transcripts across the market or for one optional ticker, newest first. Returns company identity, document ids, types, filing/reporting dates, exact SEC item numbers, and line counts.
- `GET /v1/filings/{documentId}/lines`. A range of numbered text lines from one filing or transcript.
- `GET /v1/filings/{documentId}/keyword-search`. Case-insensitive exact keyword search within one filing or transcript, matching typographic punctuation (curly quotes, dashes) interchangeably with ASCII. Returns matching lines with one line of context each; matchCount is the returned-row count and totalMatchingLines the document-wide total.
- `GET /v1/filings/{documentId}/assets/{name}`. One of a filing's as-filed images (an 8-K deck slide, logo, figure), stored at capture time. Image names come from the slides metadata endpoint's imageUrls.
- `GET /v1/stocks/{ticker}/fails-to-deliver`. SEC fails-to-deliver (FTD) records for an exact listed stock or ETF, newest first. Each row is the aggregate outstanding fail position on its settlement date (a balance, not a flow) at the prior trading day's closing price; the SEC publishes FTD data in half-month batches with a roughly two-week lag. coverageStartDate is the first fully covered settlement date: from it onward, absent dates mean no reported fails; earlier dates are only partially covered, so their absence is not evidence of no fails.
- `GET /v1/securities/{ticker}/fails-to-deliver`. SEC fails-to-deliver (FTD) records for an exact listed stock or ETF, newest first. Each row is the aggregate outstanding fail position on its settlement date (a balance, not a flow) at the prior trading day's closing price; the SEC publishes FTD data in half-month batches with a roughly two-week lag. coverageStartDate is the first fully covered settlement date: from it onward, absent dates mean no reported fails; earlier dates are only partially covered, so their absence is not evidence of no fails.
- `GET /v1/stocks/{ticker}/exempt-offerings`. Exempt securities offerings (Regulation D private placements) reported by a company on SEC Form D, newest first. A "D/A" amendment row restates a prior notice for the SAME offering (issuers re-amend annually), so summing amounts across rows overcounts capital raised — group rows by dateOfFirstSale and keep the latest filing per offering.
- `GET /v1/stocks/{ticker}/financial-statements/{statement}`. A company's income statement, balance sheet, or cash-flow statement for one fiscal period, sourced from structured SEC XBRL. Values use the latest restatement per line. Quarterly flow rows are discrete quarters; exact quarters derived from cumulative USD facts are marked derived.
- `GET /v1/stocks/{ticker}/financial-facts/{concept}`. One consolidated financial concept over time for a company, sourced from structured SEC XBRL. Returns separate annual and discrete-quarter series, oldest first, using the latest restated value for each fiscal period and today's split basis for per-share facts.
- `GET /v1/fred/series`. Search tracked FRED series. An exact series id or verified standard alias wins; otherwise every punctuation-independent query word must match the id, title, or category before a sparse any-word fallback. Results are sorted by category then series id.
- `GET /v1/fred/series/{seriesId}/observations`. Historical observations for a FRED series, newest first, with the series metadata embedded.
- `GET /v1/fred/latest`. Latest observation for every tracked economic indicator series, sorted by category then series id. Date and value are null for series without stored values yet.
- `GET /v1/fred/calendar`. Economic release calendar — scheduled (upcoming) and recent publication dates of US macro data releases, chronological, with the FRED series each release updates and an importance tier per release (High = tier-1 scheduled market movers such as CPI, PPI, jobs, GDP, PCE, retail sales; Medium = other genuine scheduled prints; Low = daily rate/market levels). FOMC meetings are NOT included — FRED's release feed has no real FOMC meeting dates; use the Federal Reserve's published meeting calendar for those. The low tier emits several daily-rate rows per business day, so the default page can clip the window — check meta.hasMore, raise limit, or pass minImportance=medium/high.
- `GET /v1/stocks/{ticker}/revenue-breakdown`. A company's revenue disaggregated by business segment, geography, and product/service from its dimensional XBRL facts, annual fiscal years only, latest restated values. Also carries per-segment operating income and margin when tagged. Empty axes mean the issuer reports revenue only as a consolidated total. Axis members may overlap hierarchically (a parent line tagged alongside its children), so never sum members — consolidatedRevenue carries the real per-year totals.
- `GET /v1/stocks/{ticker}/customer-concentration`. A company's verified narrative customer-concentration disclosure ("one customer accounted for 31% of revenue"): each figure's basis, customer count, percentage, period, and verbatim quote, with the source filing. hasDisclosure is false when this REST surface returns no narrative row — missReason then says why: current tagged XBRL served by the MCP tool, a scanned filing that stated nothing, or a company not processed yet. A newer narrative supersedes stale tags. Never a statement of no risk.
- `GET /v1/stocks/{ticker}/going-concern`. Whether a company's latest SEC filing states substantial doubt about its ability to continue as a going concern, with the verbatim disclosure, the source filing, and the history of examined filings showing when doubt appeared, was alleviated, or cleared. Coverage begins at coverageStartDate — filings before it were never examined, so an episode predating it is invisible here, not disproven. examined is false when no filing has been checked yet.
- `GET /v1/funds`. Search the tracked directory of registered investment companies and UIT ETFs that file SEC Form NPORT-P. Exact identifiers and verified share-class aliases win; otherwise every punctuation-independent query word is required before a sparse any-word fallback. Results are largest by net assets first and include stored holdingCount, full reportedHoldingCount when available, holdingsCoverage, and a profileId accepted by the fund read endpoints. Money market funds and small business investment companies do not file NPORT-P; fixed-income-only trust series can also be absent from this tracked directory.
- `GET /v1/funds/{ticker}/holdings`. Portfolio holdings of a fund or ETF from its most recent SEC Form NPORT-P report, largest stored position first. Accepts the same exact profileId, SEC series id, stored series ticker, or verified share-class alias as directory search. Returns stored totalHoldings beside the filing's full reportedHoldingCount when available; holdingsCoverage is fullPortfolio for equal counts, trackedEquitiesOnly for fewer stored rows, or unknown for missing or inconsistent counts.
- `GET /v1/funds/{ticker}/operations`. Operational data for a registered fund from SEC Form N-CEN annual reports, newest first, each with the service providers named on it. Accepts the same exact fund-series identifiers and verified aliases as directory search. N-CEN is registrant-level and currently imported through tracked issuer feeds; coverage and coverageNote make that boundary explicit when data is empty.
- `GET /v1/stocks/{ticker}/fund-owners`. Registered funds and ETFs holding an exact stock or ETF listing on each fund series' most recent SEC Form NPORT-P report, largest position first. Matched by the listed security's authoritative CUSIP, and series that stopped filing more than 18 months ago are excluded, so an exited position never shows as current. Report dates differ per series (each fund files on its own fiscal quarter), so values are as of each row's reportPeriodDate.
- `GET /v1/securities/{ticker}/fund-owners`. Registered funds and ETFs holding an exact stock or ETF listing on each fund series' most recent SEC Form NPORT-P report, largest position first. Matched by the listed security's authoritative CUSIP, and series that stopped filing more than 18 months ago are excluded, so an exited position never shows as current. Report dates differ per series (each fund files on its own fiscal quarter), so values are as of each row's reportPeriodDate.
- `GET /v1/investment-advisers`. Search SEC-registered investment advisers (Form ADV) by firm name, largest by regulatory assets under management first. Matches both the legal name and the "doing business as" name.
- `GET /v1/investment-advisers/{crd}`. Full Form ADV profile of one SEC-registered investment adviser by its Organization CRD number.
- `GET /v1/stocks/{ticker}/government-contracts`. Federal government contract awards (from USAspending.gov) won by a public company, sorted by largest amount or newest date. latestActionDate echoes the dataset's coverage as-of so an empty window is distinguishable from a coverage gap.
- `GET /v1/government-contracts/top`. Public companies ranked by total federal contract dollars awarded (from USAspending.gov) over a date range, largest total first. latestActionDate echoes the dataset's coverage as-of so an empty ranking is distinguishable from a coverage gap.
- `GET /v1/stocks/{ticker}/guidance`. A company's earnings guidance from its Item-2.02 8-K releases and earnings-call transcripts — each guided metric with its range, unit, GAAP/non-GAAP basis, period, the verbatim disclosure, and as-announced provenance, newest release first. Revenue and diluted-EPS guidance also carries the reported actual and an above/within/below verdict once the facts land.
- `GET /v1/stocks/{ticker}/institutional-holders`. Top institutional holders (13F filers) of an exact stock or ETF listing, ranked by reported quantity. A row's quantity is common shares, an option position's notional underlying shares, or a principal amount, so the total is aggregate 13F exposure rather than pure ownership. While the newest quarter's 45-day filing window is open, non-ETF primary stocks use the combined view (new filings + prior-quarter carry-forward); ETF listings remain exact and as-filed because carry-forward is filer-wide. Share counts are restated onto today's basis.
- `GET /v1/securities/{ticker}/institutional-holders`. Top institutional holders (13F filers) of an exact stock or ETF listing, ranked by reported quantity. A row's quantity is common shares, an option position's notional underlying shares, or a principal amount, so the total is aggregate 13F exposure rather than pure ownership. While the newest quarter's 45-day filing window is open, non-ETF primary stocks use the combined view (new filings + prior-quarter carry-forward); ETF listings remain exact and as-filed because carry-forward is filer-wide. Share counts are restated onto today's basis.
- `GET /v1/stocks/{ticker}/institutional-ownership`. Aggregate reported 13F exposure history for an exact stock or ETF listing across quarterly report dates, oldest first. The legacy totalShares field sums common-share, put/call notional-underlying, and any tracked principal-denominated rows, so it is not pure share ownership. Non-ETF primary stocks use the combined view while the newest quarter's filing window is open; ETF listings remain exact and as-filed because carry-forward is filer-wide. Share totals are restated onto today's split basis before the change.
- `GET /v1/securities/{ticker}/institutional-ownership`. Aggregate reported 13F exposure history for an exact stock or ETF listing across quarterly report dates, oldest first. The legacy totalShares field sums common-share, put/call notional-underlying, and any tracked principal-denominated rows, so it is not pure share ownership. Non-ETF primary stocks use the combined view while the newest quarter's filing window is open; ETF listings remain exact and as-filed because carry-forward is filer-wide. Share totals are restated onto today's split basis before the change.
- `GET /v1/stocks/{ticker}/institutional-activity`. Top institutional buyers and sellers of an exact stock or ETF listing — biggest absolute share additions and reductions versus the previous 13F report date, including new and sold-out positions. Sellers are counted only among funds that filed a 13F for the target quarter: while the filing window is open a fund that has not filed yet is not a seller, and on closed quarters a fund that stopped filing under its CIK (entity migration, deregistration) is not shown as a mass seller. New-position buyers whose first 13F on record is the target quarter carry isFirst13F=true — often the receiving entity of a CIK migration rather than fresh buying. Share counts are restated onto today's split basis.
- `GET /v1/securities/{ticker}/institutional-activity`. Top institutional buyers and sellers of an exact stock or ETF listing — biggest absolute share additions and reductions versus the previous 13F report date, including new and sold-out positions. Sellers are counted only among funds that filed a 13F for the target quarter: while the filing window is open a fund that has not filed yet is not a seller, and on closed quarters a fund that stopped filing under its CIK (entity migration, deregistration) is not shown as a mass seller. New-position buyers whose first 13F on record is the target quarter carry isFirst13F=true — often the receiving entity of a CIK migration rather than fresh buying. Share counts are restated onto today's split basis.
- `GET /v1/13f/market-activity`. Market-wide 13F leaderboards for a quarter — which stocks were most bought, most sold, most initiated or most exited across all 13F filers versus the prior quarter. Mover deltas are restated onto today's split basis; ordering is by change in published position value. Values normally use report-date closing prices, may fall back to filer values, and can be zero when unavailable; the delta therefore includes price movement, not just net buying or selling.
- `GET /v1/13f/most-held`. Cross-sectional ranking of stocks by institutional 13F breadth for a quarter — stocks ranked by number of 13F filers (default), by quarter-over-quarter change in filer count, or by total published position value, with Δ filers, Δ value and the stock's share of the 13F filer universe. Values normally use report-date closing prices, may fall back to filer values, and can be zero when unavailable.
- `GET /v1/indexes`. Every covered US stock index, with the state of the constituent list published for it. A list is published only once a tracking fund's filing reaches us whole, so constituentCount is 0 and asOfDate null while none is complete.
- `GET /v1/indexes/{index}`. One index's current constituent list, heaviest first, with the fund and filing it came from. fundShares and fundValueUsd size the TRACKING FUND's position, never the company. Rows that could not be matched to a tracked company keep the name the fund reported and carry isLinked=false rather than being dropped.
- `GET /v1/indexes/{index}/changes`. Companies that joined or left an index, newest first. Derived by comparing consecutive lists from the funds that track it, so each change is dated to the window between two reports (previousAsOfDate to observedAsOfDate) rather than to an announcement. Records from several funds for the same company and direction over overlapping windows are collapsed into one event, keeping the narrowest window.
- `GET /v1/indexes/{index}/forecast`. An index's own published entry rules applied to every company we track, with a rule-by-rule scorecard behind each company. The S&P 500 adds a versioned probability over probabilityHorizonDays for each eligible join candidate and every current member exit. kind is "Screen" for the S&P indexes, whose additions a committee decides, and "Projection" for the Russell indexes and Nasdaq-100, whose membership a published ranking decides. Each model revision is immutable; a model-version change may append a higher revision for the same trading day, and readers use the highest revision.
- `GET /v1/stocks/{ticker}/insider-transactions`. Insider transactions for a stock from SEC Forms 4/5, newest first. Form 3 establishes initial ownership rather than reporting transactions. transactionType is the coarse Buy/Sell/Award/Gift/Exercise label; transactionCode carries the filed SEC code's meaning (Conversion, Tax Payment, …) — non-market codes surface there, so check it before reading a row as an open-market trade.
- `GET /v1/stocks/{ticker}/insider-ownership`. Current insider ownership for a stock: each insider's latest actual-share (non-derivative) position — the end-of-filing balance of their most recent Form 3/4/5 — largest holding first (positions restated onto today's split basis before ranking).
- `GET /v1/stocks/{ticker}/proposed-sales`. Proposed insider sales for a stock from SEC Form 144 notices, newest filing first.
- `GET /v1/insiders`. Search tracked corporate insiders (directors, officers, 10% owners) by whole name words, never arbitrary substrings. Exact legal names and verified aliases win; otherwise every word must match before a sparse any-word fallback. Recently active filers rank first; each result carries the most recent filing's company so namesakes are tellable apart.
- `GET /v1/insider-sentiment-scores`. Stocks ranked by composite insider-sentiment score — a peer-relative 0-100 measure of how aggressively insiders are accumulating over a trailing 90-day window, from open-market Forms 4/5 buys and sells by officers and directors (a holder that is only a 10% owner is excluded). Highest score first. Rank reflects the full scored universe and does not renumber when liquidity filters are applied. Pass ticker for one stock's score and universe rank (the other filters do not apply then).
- `GET /v1/institutions`. Search the tracked 13F filer set by name or SEC CIK. Every punctuation-independent query word is required first; the search broadens to any word only when no strict row matches. CIK-prefix matches and verified flagship aliases are included. Results rank recently-active, larger filers first and include their latest 13F report date, published tracked portfolio value and position count so namesakes can be distinguished. The legacy reportedAum field normally uses report-date closing prices, may fall back to filer values, and can include zero for unavailable valuations. The returned CIK is the identifier every v1/institutions/{cik}/* endpoint accepts; meta reports the total tracked match count so truncation is visible.
- `GET /v1/institutions/{cik}/portfolio`. The tracked stock positions reported by an institution for an actual 13F report date, ranked by stored position value. Share counts are restated onto today's split basis by each position's own stock's splits. Value normally derives from shares times the report-date close, falls back to filed value when needed, and can be zero when valuation is unavailable.
- `GET /v1/institutions/{cik}/summary`. Portfolio summary header for an institution — published tracked portfolio value, position count, top-10/top-25 concentration and quarter-over-quarter turnover, computed over the institution's 13F filings for the resolved report date. The legacy reportedAum field normally uses report-date closing prices, may fall back to filer values, and can include zero for unavailable valuations.
- `GET /v1/institutions/{cik}/sector-allocation`. An institution's 13F portfolio allocation grouped by industry or broad sector, sorted by percent of portfolio descending with unclassified holdings in one final slice.
- `GET /v1/institutions/{cik}/activity`. An institution's quarterly position-change activity — initiated / increased / reduced / exited stocks diffed against the immediately prior quarter, each bucket sorted by absolute Δ value descending. Share counts are restated onto today's split basis before bucketing so a split does not surface as a phantom move.
- `GET /v1/stocks/{ticker}/ir-news`. Press releases scraped from the company's investor-relations website, newest first. Coverage is partial — the coverage block states whether the company's IR page has been discovered and scraped, so an empty page is interpretable.
- `GET /v1/stocks/{ticker}/ir-events`. Upcoming investor-relations events (earnings webcasts, conferences, presentations, shareholder meetings) from the company's IR website, soonest first. Coverage is partial — the coverage block states whether the company's IR page has been discovered and scraped, so an empty list is interpretable.
- `GET /v1/super-investors`. The curated superinvestor directory — well-known value investors and fund managers, each with their 13F filer CIK, latest published tracked portfolio value, position count, quarter-over-quarter change, and report date. Values normally use report-date closing prices, may fall back to filer values, and can be zero when unavailable. Use the CIK with the institution endpoints for a manager's full holdings.
- `GET /v1/consensus-holdings`. The consensus (combined) portfolio of 2-25 institutions for their latest common 13F report date — stocks ranked by how many funds hold them, then by combined published position value. Values normally use report-date closing prices, may fall back to filer values, and can be zero when unavailable. Answers "what do these funds agree on?".
- `GET /v1/ipos`. US S-1/F-1 registration pipeline, newest filing activity first — each row labels the verified transaction as Primary, Resale, DirectListing, NonOffering, or Unknown; selects the newest 424B4 (otherwise newest amendment) as the effective terms source without falling back to older filings; and includes lifecycle status, verified equity terms, and latest full-year financials. termsAvailability and financialsAvailability expose pending/unavailable states. Use /v1/ipos/{cik} for source quotes, list availability, and the filing chain.
- `GET /v1/ipos/{cik}`. One S-1/F-1 registration's full picture by SEC CIK: verified offering classification and terms with exact effective-prospectus provenance, business summary, use of proceeds, explicit underwriter/risk-factor availability, annual financials, and filing chain. Superseded approved filings never substitute for unavailable effective-prospectus terms.
- `GET /v1/stocks/{ticker}/kpis`. A company's own KPIs (subscribers, ARR, units, adjusted EBITDA, free cash flow, …) extracted from its written earnings releases and MD&A — each a time series with the latest value, period, year-over-year change only against an exactly comparable prior-year period (same quarter/full year, YTD cadence, or instant month/day), and a GAAP-to-non-GAAP bridge when stated. Earnings-call transcripts are deliberately not a KPI figure source. Pass metric to return one metric's full history.
- `GET /v1/stocks/{ticker}/non-gaap-bridge`. A company's non-GAAP-to-GAAP reconciliations extracted from its earnings releases — for each stated measure, the GAAP starting line, each adjustment in order, and the non-GAAP result, with period, unit and source quote. Verifier-approved, newest filing first. filingsExamined says how many filings the pipeline has read: an empty data list with filingsExamined > 0 means the filings were read and stated no reconciliation, while filingsExamined 0 means the company has not been processed yet.
- `GET /v1/market/put-call-ratios`. CBOE put/call ratio history for one ratio type, newest first. Only rows whose ratio reconciles with its own volumes are served. Data runs from late 2006 to present; the Vix ratio type starts October 2019, and pre-2013 history is sampled roughly weekly.
- `GET /v1/market/vix`. CBOE Volatility Index (VIX) daily OHLC history, newest first. Data available from 1990 to present.
- `GET /v1/market/status`. Current US equity market status (NYSE/Nasdaq), evaluated in America/New_York: whether the market is open, the current session (pre-market, regular, after-hours, or closed), whether today is a full-day holiday or a 1:00 p.m. ET early close, today's regular hours, and the next open and close. Backed by the exchange's curated holiday and early-close calendar.
- `GET /v1/market/calendar`. US equity market holidays and early-close (1:00 p.m. ET) half days for a calendar year (NYSE/Nasdaq), in date order. Defaults to the current year. The calendar is curated for 2025 through 2027; a year outside that range is rejected.
- `GET /v1/stocks/{ticker}/valuation-multiples`. A company's current valuation multiples (EV/Revenue, EV/EBIT, P/E on TTM figures) with a peer median, quartiles, and the actual sample count for each ratio. The subject is excluded from its own peers; similar-size industry peers are used when the industry holds enough of them, else the rest of the industry. Diluted EPS is published only when it reconciles to income and diluted weighted shares on one effective split basis. REITs also carry P/FFO and P/AFFO, and any filer with a verified reconciliation carries EV over its own stated Adjusted EBITDA, from the company's SEC-stated reconciliation.
- `GET /v1/stocks/{ticker}/valuation-multiples/history`. A company's valuation multiples over time — EV/Revenue, EV/EBIT, EV/EBITDA, and P/E recomputed point-in-time at each past quarter's filing date, oldest first (up to ~10 years); REITs also carry P/FFO and P/AFFO, and any filer with a verified reconciliation carries EV over its own stated Adjusted EBITDA, from the company's SEC-stated reconciliation as it existed at each sample date. Each sample uses only facts filed by that date and that day's raw close; a completed exact-primary split reconciliation preserves older samples, while anchors before an unresolved split are omitted. Absent ratios carry a machine-readable reason (evMissingReason / peMissingReason) instead of an estimate.
- `GET /v1/stocks/{ticker}/options/expirations`. The available option expiration dates for a stock, ascending, with the number of listed contracts at each. Use one of these as the `expiration` for the option chain. This endpoint returns dates and counts, not price quotes; an empty successful response means the stock has no listed options, while an unavailable feed returns 503.
- `GET /v1/securities/{ticker}/options/expirations`. The available option expiration dates for a stock, ascending, with the number of listed contracts at each. Use one of these as the `expiration` for the option chain. This endpoint returns dates and counts, not price quotes; an empty successful response means the stock has no listed options, while an unavailable feed returns 503.
- `GET /v1/stocks/{ticker}/options/chain`. The option chain (calls and puts) for a stock for ONE expiration: strike, greeks (delta/gamma/theta/vega), implied volatility, open interest, daily price figures, and bid/ask. Defaults to the nearest upcoming expiration; pass `expiration=YYYY-MM-DD` to pick another. When the expiration holds more contracts than `limit`, the ones nearest the money are returned (`truncated` flags the cut). Narrow with `minStrike`/`maxStrike` and `type` (call/put) to reach the wings. Each contract's daily price and volume fields belong to snapshotDate, while openInterest belongs to its separate openInterestDate; bid/ask use real-time consolidated OPRA on Pro or a 15-minute delayed indicative feed on Plus. The Free plan covers end-of-day data only and receives 403.
- `GET /v1/securities/{ticker}/options/chain`. The option chain (calls and puts) for a stock for ONE expiration: strike, greeks (delta/gamma/theta/vega), implied volatility, open interest, daily price figures, and bid/ask. Defaults to the nearest upcoming expiration; pass `expiration=YYYY-MM-DD` to pick another. When the expiration holds more contracts than `limit`, the ones nearest the money are returned (`truncated` flags the cut). Narrow with `minStrike`/`maxStrike` and `type` (call/put) to reach the wings. Each contract's daily price and volume fields belong to snapshotDate, while openInterest belongs to its separate openInterestDate; bid/ask use real-time consolidated OPRA on Pro or a 15-minute delayed indicative feed on Plus. The Free plan covers end-of-day data only and receives 403.
- `GET /v1/stocks/{ticker}/options/contract`. A single option contract's snapshot by its OCC symbol (e.g. O:AAPL260724C00110000): greeks, implied volatility, open interest, daily price figures, and bid/ask. Daily price and volume fields belong to snapshotDate, while openInterest belongs to its separate openInterestDate; bid/ask use real-time consolidated OPRA on Pro or a 15-minute delayed indicative feed on Plus. The Free plan covers end-of-day data only and receives 403.
- `GET /v1/securities/{ticker}/options/contract`. A single option contract's snapshot by its OCC symbol (e.g. O:AAPL260724C00110000): greeks, implied volatility, open interest, daily price figures, and bid/ask. Daily price and volume fields belong to snapshotDate, while openInterest belongs to its separate openInterestDate; bid/ask use real-time consolidated OPRA on Pro or a 15-minute delayed indicative feed on Plus. The Free plan covers end-of-day data only and receives 403.
- `GET /v1/stocks/{ticker}/executive-changes`. A company's executive and director changes (appointments, resignations, terminations, retirements) from its 8-K Item 5.02 filings, newest filing first. Extracted and verified before publication. meta signals truncation; page past it with offset.
- `GET /v1/stocks/{ticker}/executive-compensation`. A company's named-executive compensation from its DEF 14A proxy Summary Compensation Tables — salary, bonus, stock and option awards, non-equity incentive, other, and the company-reported total per executive per fiscal year, newest year first. Figures are exactly as disclosed. Coverage reflects the proxies imported so far and may trail the company's newest DEF 14A — the newest year returned is the newest IMPORTED, not necessarily the newest disclosed.
- `GET /v1/portfolios`. Your portfolios, with how many lots each holds. Deliberately unpriced: valuing every             portfolio to render a list would fan out to the market data for each one. Fetch a single             portfolio to have it valued.
- `GET /v1/portfolios/shared`. Portfolios colleagues shared with your organization, with what you may do with each and             who shared it. Unpriced, like your own list; fetch one by id to have it valued.
- `GET /v1/portfolios/{id}`. One portfolio, priced. Open lots are rolled up into a position per instrument, each             marked from its own price lane and labelled with the trading session that mark belongs to; a             position that could not be priced carries nulls and a reason rather than a zero. Closed lots             are listed with their realized profit and loss, and instruments watched but not held come in             a separate `watching` array carrying marks only, outside every total. Totals are in the             portfolio's `currency`; each position and lot states its own currency, with its figures             converted at the official rates listed in `conversionRates`.
- `GET /v1/stocks/{exchange}/{ticker}/public-short-positions`. 
- `GET /v1/stocks/{ticker}/quote`. Latest available consolidated SIP intraday quote for one active U.S. listing — a market reading, not a daily bar. Requires a paid plan: Pro receives real-time trade and bid/ask, Plus receives the same fields 15 minutes delayed, and Free receives 403 because it covers end-of-day data only. SessionDate and ExpectedSessionDate identify the market sessions involved; Stale is true when the last trade predates the expected session, so an old print is never silently presented as current. Use /v1/stocks/{ticker}/prices for stored traded daily history when available.
- `GET /v1/securities/{ticker}/quote`. Latest available consolidated SIP intraday quote for one active U.S. listing — a market reading, not a daily bar. Requires a paid plan: Pro receives real-time trade and bid/ask, Plus receives the same fields 15 minutes delayed, and Free receives 403 because it covers end-of-day data only. SessionDate and ExpectedSessionDate identify the market sessions involved; Stale is true when the last trade predates the expected session, so an old print is never silently presented as current. Use /v1/stocks/{ticker}/prices for stored traded daily history when available.
- `GET /v1/quotes`. Latest available consolidated SIP intraday quotes for up to 25 active U.S. listings in one call. Requires a paid plan: Pro receives real-time trade and bid/ask, Plus receives the same fields 15 minutes delayed, and Free receives 403 because it covers end-of-day data only. Tickers with no reading are omitted rather than returned with a placeholder price, so compare the returned tickers against the ones you asked for.
- `GET /v1/screener/stocks`. Screen the stock universe by combining optional range filters across datasets — market cap and price, sector and industry, 13F filer count and its change, short interest and days to cover, composite short-squeeze and insider-sentiment scores, net insider buying (90d), the going-concern doubt flag, and daily-refreshed derived metrics (trailing P/E, dividend yield from split-restated TTM cash dividends per share divided by share price, revenue growth YoY, gross margin, average daily dollar volume, TTM net income). A bound on a metric excludes stocks with no data on that axis. Sorted by the chosen metric (default market cap, descending); page walks past the first page and vintages state each dataset's freshness.
- `GET /v1/filings/search`. Hybrid keyword and semantic search across all companies' SEC filings and earnings call transcripts. Returns matching excerpts with their document ids. When too few excerpts match every query word, the search automatically broadens to match any of the words — precise matches keep their rank and broader hits only fill the remainder.
- `GET /v1/stocks/{ticker}/filings/search`. Hybrid keyword and semantic search across one company's SEC filings and earnings call transcripts. When too few excerpts match every query word, the search automatically broadens to match any of the words — precise matches keep their rank and broader hits only fill the remainder.
- `GET /v1/filings/{documentId}/search`. Hybrid keyword and semantic search within one filing or transcript. When too few excerpts match every query word, the search automatically broadens to match any of the words — precise matches keep their rank and broader hits only fill the remainder.
- `GET /v1/stocks/{ticker}/short-volume`. Daily FINRA short volume for an exact stock or ETF listing, newest first. Volumes cover FINRA-reported off-exchange facility trades only (roughly 40% of consolidated tape volume, so a 40-50% short percentage is the normal baseline) and are restated onto today's split basis. Daily coverage begins 2026-04-06 — earlier dates return an empty page (use short-interest for deep history).
- `GET /v1/securities/{ticker}/short-volume`. Daily FINRA short volume for an exact stock or ETF listing, newest first. Volumes cover FINRA-reported off-exchange facility trades only (roughly 40% of consolidated tape volume, so a 40-50% short percentage is the normal baseline) and are restated onto today's split basis. Daily coverage begins 2026-04-06 — earlier dates return an empty page (use short-interest for deep history).
- `GET /v1/stocks/{ticker}/short-interest`. Bi-monthly FINRA short interest for an exact stock or ETF listing, newest first. Share counts are restated onto today's split basis; days to cover is as reported except that FINRA's zero-volume 999.99 placeholder returns null (the ratio is undefined) — a returned 999.99 is a genuine reading meaning "999.99 or more" (FINRA's cap).
- `GET /v1/securities/{ticker}/short-interest`. Bi-monthly FINRA short interest for an exact stock or ETF listing, newest first. Share counts are restated onto today's split basis; days to cover is as reported except that FINRA's zero-volume 999.99 placeholder returns null (the ratio is undefined) — a returned 999.99 is a genuine reading meaning "999.99 or more" (FINRA's cap).
- `GET /v1/stocks/{ticker}/short-interest/forecast`. The model's estimate of the next short-interest settlement — the one FINRA has already measured but has not published yet. This is a PREDICTION, not a reported figure: never cite it as FINRA data. It carries a likely range (P10-P90) and a confidence band, and it is withdrawn as soon as the official figure for that settlement exists. Returns 404 when there is nothing to forecast, which is the normal state in the days after a release.
- `GET /v1/stocks/{ticker}/off-exchange-volume`. Weekly off-exchange (dark pool / OTC) volume for an exact stock or ETF listing from the FINRA OTC/ATS Transparency data, newest first. FINRA publishes Tier 1 weeks on a ~2-week delay. Rows affected by the historical symbol-map gap are flagged.
- `GET /v1/securities/{ticker}/off-exchange-volume`. Weekly off-exchange (dark pool / OTC) volume for an exact stock or ETF listing from the FINRA OTC/ATS Transparency data, newest first. FINRA publishes Tier 1 weeks on a ~2-week delay. Rows affected by the historical symbol-map gap are flagged.
- `GET /v1/short-interest/snapshot`. Latest market-wide short interest snapshot, one row per exact stock or ETF listing, sorted by days to cover descending by default. FINRA caps days to cover at 999.99: capped rows are a sentinel (almost always illiquid names with a tiny average-daily-volume denominator) and rank after real readings; pass minAverageDailyVolume (e.g. 100000) to drop illiquid names entirely.
- `GET /v1/short-volume/largest`. Exact stock and ETF listings with the largest daily short volume for a single trading day, sorted by short volume descending by default. Volumes cover FINRA-reported off-exchange facility trades only, so a 40-50% short percentage is the normal baseline. Pass sortBy=shortPercent with a minTotalVolume floor to rank by short intensity instead of raw size.
- `GET /v1/short-squeeze-scores`. Highest composite short-squeeze scores — a peer-relative 0-100 rank: a weighted mean of six factor percentiles (short interest % of shares 30%, days to cover 20%, price vs trailing VWAP 15%, short-volume trend 15%, short-interest change 10%, fails-to-deliver pressure 10%) plus catalyst boosts for an unusual price spike, volume surge, or a scheduled earnings call within a few weekdays (+10 each, capped at +20, clamped to 100), highest score first. Untradeable micro-caps dominate the raw board; pass minMarketCap and/or minDollarVolume to keep only names clearing your liquidity bar (scores stay peer-relative to the full universe).
- `GET /v1/stocks/{exchange}/{ticker}/short-disclosures`. 
- `GET /v1/stocks/{ticker}/prices`. Stored daily OHLCV price history for a stock, newest first, in US dollars. Zero-volume carry-forward candles are excluded because they do not establish a traded market price. Open, high, low, close and volume are split-adjusted, not dividend-adjusted: once a captured split reconciles, the stored history is restated onto the post-split share basis, and /v1/stocks/{ticker}/splits says whether each split's restatement is confirmed. AdjustedClose also reflects cash dividends; it is the provider's stored value, can change when corporate actions reconcile, and is not certified as a consistent total-return series.
- `GET /v1/securities/{ticker}/prices`. Stored daily OHLCV price history for a stock, newest first, in US dollars. Zero-volume carry-forward candles are excluded because they do not establish a traded market price. Open, high, low, close and volume are split-adjusted, not dividend-adjusted: once a captured split reconciles, the stored history is restated onto the post-split share basis, and /v1/stocks/{ticker}/splits says whether each split's restatement is confirmed. AdjustedClose also reflects cash dividends; it is the provider's stored value, can change when corporate actions reconcile, and is not certified as a consistent total-return series.
- `GET /v1/prices/latest`. Most recent traded closing price, volume, and trailing 52-week range for up to 25 stocks, in US dollars. Zero-volume carry-forward candles are excluded. Each row is that ticker's newest traded, settled daily bar: shortly after a US close some tickers may still show the prior session while the fresh bar settles, so anchor on each row's date, not the wall clock.
- `GET /v1/stocks/{ticker}/technicals/atr`. Average True Range (ATR) — a volatility measure — over a stock's daily bars, newest first. Extra look-back bars are fetched before the window so in-range points are fully computed; atr is null only when the stock's history itself is shorter than the lookback.
- `GET /v1/securities/{ticker}/technicals/atr`. Average True Range (ATR) — a volatility measure — over a stock's daily bars, newest first. Extra look-back bars are fetched before the window so in-range points are fully computed; atr is null only when the stock's history itself is shorter than the lookback.
- `GET /v1/stocks/{ticker}/technicals/bollinger-bands`. Bollinger Bands — a moving average with ± standard-deviation envelopes — over a stock's daily closes, newest first. Extra look-back bars are fetched before the window so in-range points are fully computed; bands are null only when the stock's history itself is shorter than the period.
- `GET /v1/securities/{ticker}/technicals/bollinger-bands`. Bollinger Bands — a moving average with ± standard-deviation envelopes — over a stock's daily closes, newest first. Extra look-back bars are fetched before the window so in-range points are fully computed; bands are null only when the stock's history itself is shorter than the period.
- `GET /v1/stocks/{ticker}/technicals/obv`. On-Balance Volume (OBV) — a cumulative volume flow indicator — over a stock's daily bars, newest first. OBV is seeded at 0 on the window's first bar, so the level is comparable only within one requested window.
- `GET /v1/securities/{ticker}/technicals/obv`. On-Balance Volume (OBV) — a cumulative volume flow indicator — over a stock's daily bars, newest first. OBV is seeded at 0 on the window's first bar, so the level is comparable only within one requested window.
- `GET /v1/stocks/{ticker}/technicals/stochastic`. Stochastic oscillator (%K and its %D smoothing) over a stock's daily bars, newest first. Extra look-back bars are fetched before the window so in-range points are fully computed; values are null only when the stock's history itself is shorter than the lookback.
- `GET /v1/securities/{ticker}/technicals/stochastic`. Stochastic oscillator (%K and its %D smoothing) over a stock's daily bars, newest first. Extra look-back bars are fetched before the window so in-range points are fully computed; values are null only when the stock's history itself is shorter than the lookback.
- `GET /v1/stocks/{ticker}/splits`. Captured stock splits and reverse splits for an exact stock or ETF listing, newest effective date first. Each row says whether the stored daily price history has already been restated onto the post-split basis. Announced splits can appear before their effective date. A share class or fund series never inherits another listing's splits.
- `GET /v1/web-data-feeds`. Lists the trackers (recurring web data feeds) owned by the API-key account. This             endpoint is read-only and never contacts a source website. Create and manage trackers in the             Equibles Portal under Dashboard → Trackers.
- `GET /v1/custom-data-sets`. Lists the trackers (recurring web data feeds) owned by the API-key account. This             endpoint is read-only and never contacts a source website. Create and manage trackers in the             Equibles Portal under Dashboard → Trackers.
- `GET /v1/web-data-feeds/{id}`. Returns the latest independently verified stored result for one tracker             owned by the API-key account, or the latest result at or before an optional historical             cutoff. It never triggers a live collection, and a newer failed run does not replace the             last good result.
- `GET /v1/custom-data-sets/{id}`. Returns the latest independently verified stored result for one tracker             owned by the API-key account, or the latest result at or before an optional historical             cutoff. It never triggers a live collection, and a newer failed run does not replace the             last good result.

These POST calls are the spec's method for a public-data read. They are not portfolio writes:



### Off a normal mission

Portfolio writes change the caller's account. They stay off a normal mission. A view-only share, or a delete by someone other than the creator, is `403`.


- `POST /v1/portfolios`. Creates an empty portfolio. The name must be unique among your own portfolios and is             how the MCP tools address it.
- `DELETE /v1/portfolios/{id}`. Deletes a portfolio and every lot in it, including the closed ones and their realized             history. This cannot be undone.
- `POST /v1/portfolios/{id}/lots`. Records one purchase or sale as a lot. Pass `optionContract` with the OCC symbol to             record an option contract, or omit it for shares. `quantity` is signed — negative for a short             sale or a written option — and `costPerUnit` is always a positive price per share, because the             direction is carried by the sign of the quantity alone. Repeating an identical request within             a few minutes returns the lot already recorded with `deduplicated: true` and HTTP 200 instead             of adding a second holding, so a retried timeout is safe.
- `PATCH /v1/portfolios/{id}/lots/{lotId}`. Corrects a lot that was entered wrong. Only the fields you send change. The             instrument itself cannot be edited — a lot on the wrong stock or contract is a different             holding, so delete it and add the right one. To record a sale, close the lot instead of             editing its quantity down; editing it away loses the realized profit.
- `DELETE /v1/portfolios/{id}/lots/{lotId}`. Removes a lot as though it had never been recorded. Use this for something entered by             mistake — a sale is recorded by closing the lot, which keeps its realized profit and loss.             This cannot be undone.
- `POST /v1/portfolios/{id}/lots/{lotId}/close`. Records a sale. Closing part of a lot splits it: the closed quantity becomes its own             closed row and the remainder stays open on its original cost basis, so a later close of the             rest is still priced against what was actually paid for it. The response carries the CLOSED             lot, whose id differs from the original one after a partial close.
- `POST /v1/portfolios/{id}/watches`. Puts an instrument on this portfolio's watchlist without recording any position.             Pass `optionContract` with the OCC symbol to watch an option, or omit it to watch the stock.             The instrument is verified against the live reference data before anything is stored, and             the priced portfolio then lists it in `watching` with a mark and no economics. Watching an             instrument the portfolio already watches answers 400; buying an instrument you watch folds             the watch row into the held position rather than showing two rows.
- `DELETE /v1/portfolios/{id}/watches/{watchId}`. Stops watching an instrument. Removes only the watch row — any lots on the same             instrument are untouched, so unwatching something you hold simply stops pinning it to the             portfolio once the lots close.

## Bright Data (`a3`, `a4`, `a5`, `a7`, `a8`, and `a9`)

The glossary page at `https://brightdata.com/glossary/api` defines the word API. It is not the endpoint list. The linked product docs are `https://docs.brightdata.com/introduction`. The registered connection is MCP `brightdata-mcp` at `https://mcp.brightdata.com/mcp`, assigned to Public page collection (`a3`), Public social monitoring (`a4`), Entity Discovery (`a5`), Entity and record research (`a7`), Artifact extraction (`a8`), and Local context (`a9`). `BRIGHT_DATA_API_KEY` is injected server-side. Do not replace that MCP.

REST auth is `Authorization: Bearer` with the API key. Native proxy username and password is a second method and is billed at the same rate. Do not put a key value in the repo. The key is shown once. API-key permission is one of Admin, or the other four levels the authentication page lists. Only an admin can create a key, and each user can have one key.

Base `https://api.brightdata.com`. Do not invent a `dataset_id`. Look it up in `https://docs.brightdata.com/scrapers.json`. Scraper API does not need a zone. Web Unlocker and SERP API pass `zone`. Browser API uses the zone credentials.

- `POST /datasets/v3/scrape`. Synchronous scrape. `dataset_id` is a query parameter. The body requires `input`, an array of objects whose fields depend on the scraper. `limit_per_input` may be an integer or null. `custom_output_fields` is a `|`-separated field list. Omitted `format` returns NDJSON. `format=json` returns a JSON array.
- `POST /datasets/v3/trigger`. Asynchronous scrape. Same query and body shape. The response returns `snapshot_id`.
- `GET /datasets/v3/progress/{snapshot_id}` and `GET /datasets/v3/snapshot/{snapshot_id}`. Progress and download for an async snapshot. The synchronous page names these paths.
- `POST /request`. Web Unlocker and SERP API. The body includes `zone` and `url`. Unlocker `format` includes `raw`. SERP returns structured results for Google, Bing, Yandex, and DuckDuckGo.
- `GET /dca/collectors_list`. Scraper Studio scrapers in the account, with id, name, active status, delivery, and output schema.
- `POST /datasets/search/:dataset_id` and `POST /datasets/filter`. Dataset Marketplace search and bulk filter. The marketplace page states a shared filter syntax and $2.5 CPM.

### Off a normal mission

Account, zone, and billing routes stay off a normal mission.

- `POST /zone`. Creates a zone. The account-management reference is the place the docs send zone and account settings. Do not call billing routes from a mission.

## ClickHouse (not a collector)

The repo does not assign ClickHouse. Do not guess a collector. This section is the HTTP interface and the Cloud REST API. It is not the SQL manual.

The application client is `lib/tracegrid/runtime/clickhouse.ts`. It sends one read to the Cloud Query API at `CLICKHOUSE_QUERY_URL` (`https://queries.clickhouse.cloud/service/{serviceId}/run`). HTTP Basic auth uses `CLICKHOUSE_DEVELOPER_KEY_ID` and `CLICKHOUSE_DEVELOPER_KEY` when that secret is a single token, and otherwise `CLICKHOUSE_KEY_ID` and `CLICKHOUSE_KEY`. A missing URL or key sends nothing. It is not the journal. Native SQL on port 8443 still needs a SQL user; the developer key is not one.

### HTTP interface

`clickhouse-server` listens on port 8123 for HTTP. Port 8443 for HTTPS can be enabled. `GET /` with no parameters returns `200` and the string `Ok.` (`http_server_default_response`). `GET /ping` returns `Ok.` with a trailing line feed, from version 18.12.13. `GET /replicas_status` checks replica delay. `GET /play` is the web UI, not a data call.

A query is the `query` URL parameter, a POST body, or the start of the query in `query` and the rest in the body. A line feed is inserted between those two parts. The URL is limited to 1 MiB by default (`http_max_uri_size`). Success is `200` and the body. An error is `500` and a text description. GET is readonly. A query that modifies data has to be POST. The default format is `TabSeparated`. `FORMAT` in the query, `default_format`, and `X-ClickHouse-Format` select the output. `X-ClickHouse-Format` overrides a `FORMAT` clause unless `http_x_clickhouse_format_overrides_output_format` is `0`. `input_format` parses an INSERT body. `compression` is an HTTP parameter, a path extension, or a profile. It is rejected inside an in-query `SETTINGS` clause.

From 26.8, and on by default since 26.10, a path can be `/database/table.format.compression` when `http_allow_path_requests`, `http_allow_table_as_file`, and `http_allow_database_as_path` allow it. An unknown path is a pre-authentication `404` when path requests are disabled. `http_allow_filters_as_unrecognized_url_parameters` is off by default. `filter` is not access control. `select`, `filter`, `order`, `sort`, `limit`, `offset`, and `page` wrap the query. `page` requires `limit` and cannot be combined with `offset`. `sort` cannot be combined with `order`. A construction setting on an `INSERT ... SELECT` shapes the statement result, not the rows inserted.

Auth is one of HTTP Basic, the `user` and `password` URL parameters (the page says not to use those, because they are logged), or the headers `X-ClickHouse-User` and `X-ClickHouse-Key`. An omitted user is `default`. An omitted password is empty. Do not put a password in the repo. `session_id` starts a session. It ends after 60 seconds of inactivity unless `session_timeout` or `default_session_timeout` says otherwise. `session_check=1` checks it. One query runs in a session at a time. Optional `query_id` and `quota_key` are any string. `role` repeats as a query parameter and sets the role before the statement. Multi-statements are refused. A `200` does not by itself prove the query succeeded if the error is written after the headers. `wait_end_of_query=1` buffers the whole response. `buffer_size` is the in-memory threshold.

DDL, user administration, and cluster changes sent through this interface stay off a normal mission.

### Cloud REST API

Base `https://api.clickhouse.cloud`. The OpenAPI document is `https://api.clickhouse.cloud/v1`. Auth is HTTP Basic with the API key. Do not copy a key. An organization may have 100 API keys. Each key allows 10 requests per 10 seconds. A key must hold every permission listed on the operation. `tier` is no longer accepted on service create, get, or patch.

Reads:


- `GET /v1/whoami`. Resolve the caller identity
- `GET /v1/organizations`. Get list of available organizations
- `GET /v1/organizations/{organizationId}`. Get organization details
- `GET /v1/organizations/{organizationId}/prometheus`. Get organization metrics
- `GET /v1/organizations/{organizationId}/prometheus/discovery`. List Prometheus scrape targets
- `GET /v1/organizations/{organizationId}/roles`. List all available roles for an organization
- `GET /v1/organizations/{organizationId}/roles/{roleId}`. Get role details
- `GET /v1/organizations/{organizationId}/quotas`. Get organization quotas
- `GET /v1/organizations/{organizationId}/quotas/{quotaCode}`. Get organization quota details
- `GET /v1/organizations/{organizationId}/serviceProfiles`. List available service profiles
- `GET /v1/organizations/{organizationId}/services`. List of organization services
- `GET /v1/organizations/{organizationId}/services/{serviceId}`. Get service details
- `GET /v1/organizations/{organizationId}/services/{serviceId}/privateEndpointConfig`. Get private endpoint configuration
- `GET /v1/organizations/{organizationId}/services/{serviceId}/serviceQueryEndpoint`. Get the service query endpoint for a given instance
- `GET /v1/organizations/{organizationId}/services/{serviceId}/prometheus`. Get service metrics
- `GET /v1/organizations/{organizationId}/services/{serviceId}/scalingSchedule`. Get service autoscaling schedule
- `GET /v1/organizations/{organizationId}/services/{serviceId}/upgradeWindow`. Get service upgrade window
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickhouseSettings`. List ClickHouse settings
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickhouseSettings/schema`. Get ClickHouse settings schema
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickhouseSettings/{settingName}`. Get ClickHouse setting
- `GET /v1/organizations/{organizationId}/services/{serviceId}/backups`. List of service backups
- `GET /v1/organizations/{organizationId}/services/{serviceId}/backups/{backupId}`. Get backup details
- `GET /v1/organizations/{organizationId}/services/{serviceId}/snapshots`. List of service snapshots
- `GET /v1/organizations/{organizationId}/services/{serviceId}/snapshots/{snapshotId}`. Get snapshot details
- `GET /v1/organizations/{organizationId}/services/{serviceId}/backupConfiguration`. Get service backup configuration
- `GET /v1/organizations/{organizationId}/services/{serviceId}/snapshotConfiguration`. Get service snapshot configuration
- `GET /v1/organizations/{organizationId}/services/{serviceId}/replicaAwareRouting`. Get replica aware routing
- `GET /v1/organizations/{organizationId}/services/{serviceId}/backupBucket`. Get service backup bucket
- `GET /v1/organizations/{organizationId}/keys`. Get list of keys
- `GET /v1/organizations/{organizationId}/keys/{keyId}`. Get key details
- `GET /v1/organizations/{organizationId}/members`. List organization members
- `GET /v1/organizations/{organizationId}/members/{userId}`. Get member details
- `GET /v1/organizations/{organizationId}/invitations`. List all invitations
- `GET /v1/organizations/{organizationId}/invitations/{invitationId}`. Get invitation details
- `GET /v1/organizations/{organizationId}/activities`. List of organization activities
- `GET /v1/organizations/{organizationId}/activities/{activityId}`. Organization activity
- `GET /v1/organizations/{organizationId}/notificationTypes`. List notification types
- `GET /v1/organizations/{organizationId}/usageCost`. Get organization usage costs
- `GET /v1/organizations/{organizationId}/activeBalances`. Get organization active prepaid balances
- `GET /v1/organizations/{organizationId}/creditBalances`. Get organization active credit balances
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickpipes`. List ClickPipes
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickpipes/context`. Get ClickPipes service context
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickpipes/{clickPipeId}`. Get ClickPipe
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickpipes/{clickPipeId}/settings`. Get ClickPipe settings
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickpipesCdcScaling`. Get CDC ClickPipes scaling
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickstack/dashboards`. ClickStack: List Dashboards
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickstack/dashboards/{clickStackDashboardId}`. ClickStack: Get Dashboard
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickstack/alerts`. ClickStack: List Alerts
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickstack/sources`. ClickStack: List Sources
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickstack/sources/{clickStackSourceId}`. ClickStack: Get Source
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickstack/alerts/{clickStackAlertId}`. ClickStack: Get Alert
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickstack/webhooks`. ClickStack: List Webhooks
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickstack/roles`. ClickStack: List Roles
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickstack/roles/{clickStackRoleId}`. ClickStack: Get Role
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickstack/saved-searches`. ClickStack: List Saved Searches
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickstack/saved-searches/{clickStackSavedSearchId}`. ClickStack: Get Saved Search
- `GET /v1/organizations/{organizationId}/postgres`. List of organization Postgres services
- `GET /v1/organizations/{organizationId}/postgres/prometheus`. Get organization PostgreSQL metrics
- `GET /v1/organizations/{organizationId}/postgres/{postgresId}`. Get PostgreSQL service details
- `GET /v1/organizations/{organizationId}/postgres/{postgresId}/caCertificates`. Get Postgres CA certs
- `GET /v1/organizations/{organizationId}/postgres/{postgresId}/config`. Get PostgreSQL service configuration
- `GET /v1/organizations/{organizationId}/postgres/{postgresId}/prometheus`. Get PostgreSQL service metrics
- `GET /v1/organizations/{organizationId}/postgres/{postgresId}/metrics`. Get Postgres time-series metrics
- `GET /v1/organizations/{organizationId}/postgres/{postgresId}/backups`. List of Postgres service backups
- `GET /v1/organizations/{organizationId}/postgres/{postgresId}/slowQueryPatterns`. List Postgres slow query patterns
- `GET /v1/organizations/{organizationId}/postgres/{postgresId}/slowQueryPatterns/{queryId}`. Get a Postgres slow query pattern with recent executions
- `GET /v1/organizations/{organizationId}/postgres/{postgresId}/logs`. List Postgres server logs
- `GET /v1/organizations/{organizationId}/privateEndpointConfig`. Get private endpoint configuration for region within cloud provider for an organization
- `GET /v1/organizations/{organizationId}/byocInfrastructure/{byocInfrastructureId}`. Get BYOC infrastructure details
- `GET /v1/organizations/{organizationId}/byocInfrastructure/{byocInfrastructureId}/progress`. Get BYOC infrastructure provisioning progress
- `GET /v1/organizations/{organizationId}/byocInfrastructure/{byocInfrastructureId}/tags`. Get BYOC infrastructure tags
- `GET /v1/organizations/{organizationId}/byocInfrastructure/{byocInfrastructureId}/privateEndpointConfig`. Get BYOC infrastructure private endpoint configuration
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickpipesReversePrivateEndpoints`. List reverse private endpoints
- `GET /v1/organizations/{organizationId}/services/{serviceId}/clickpipesReversePrivateEndpoints/{reversePrivateEndpointId}`. Get reverse private endpoint
- `GET /v1/organizations/{organizationId}/services/{serviceId}/query-api-endpoints`. List Query API endpoints
- `GET /v1/organizations/{organizationId}/services/{serviceId}/query-api-endpoints/{endpointId}`. Get a Query API endpoint
- `GET /v1/organizations/{organizationId}/services/{serviceId}/saved-queries`. List saved queries
- `GET /v1/organizations/{organizationId}/services/{serviceId}/saved-queries/{queryId}`. Get a saved query
- `GET /v1/organizations/{organizationId}/udfs`. List UDFs
- `GET /v1/organizations/{organizationId}/udfs/{functionName}`. Get UDF
- `GET /v1/organizations/{organizationId}/udfs/{functionName}/attachments`. List UDF attachments
- `GET /v1/organizations/{organizationId}/udfs/{functionName}/attachments/{serviceId}`. Get UDF attachment
- `GET /v1/organizations/{organizationId}/udfs/{functionName}/versions`. List UDF versions

### Off a normal mission

These create, change, or delete services, replicas, passwords, users, roles, keys, invitations, ClickPipes, Postgres, BYOC, query endpoints, saved queries, and user-defined functions. That is user administration and cluster change. They stay off a normal mission.


- `PATCH /v1/organizations/{organizationId}`. Update organization details
- `POST /v1/organizations/{organizationId}/roles`. Create a new role
- `PATCH /v1/organizations/{organizationId}/roles/{roleId}`. Update a role
- `DELETE /v1/organizations/{organizationId}/roles/{roleId}`. Delete a role
- `POST /v1/organizations/{organizationId}/services`. Create new service
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}`. Update service basic details
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}`. Delete service
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/serviceQueryEndpoint`. Delete the service query endpoint for a given instance
- `POST /v1/organizations/{organizationId}/services/{serviceId}/serviceQueryEndpoint`. Upsert the service query endpoint for a given instance
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/state`. Update service state
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/scaling`. Update service auto scaling settings
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/replicaScaling`. Update service auto scaling settings
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/password`. Update service password
- `POST /v1/organizations/{organizationId}/services/{serviceId}/privateEndpoint`. Create a private endpoint
- `POST /v1/organizations/{organizationId}/services/{serviceId}/scalingSchedule`. Create or replace service autoscaling schedule
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/scalingSchedule`. Delete service scheduled scaling
- `PUT /v1/organizations/{organizationId}/services/{serviceId}/upgradeWindow`. Set service upgrade window
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/upgradeWindow`. Delete service upgrade window
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/clickhouseSettings`. Update ClickHouse settings
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/clickhouseSettings/{settingName}`. Reset ClickHouse setting to default
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/backupConfiguration`. Update service backup configuration
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/snapshotConfiguration`. Update service snapshot configuration
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/replicaAwareRouting`. Update replica aware routing
- `POST /v1/organizations/{organizationId}/services/{serviceId}/backupBucket`. Create service backup bucket
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/backupBucket`. Update service backup bucket
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/backupBucket`. Delete service backup bucket
- `POST /v1/organizations/{organizationId}/keys`. Create key
- `PATCH /v1/organizations/{organizationId}/keys/{keyId}`. Update key
- `DELETE /v1/organizations/{organizationId}/keys/{keyId}`. Delete key
- `PATCH /v1/organizations/{organizationId}/members/{userId}`. Update organization member
- `DELETE /v1/organizations/{organizationId}/members/{userId}`. Remove an organization member
- `POST /v1/organizations/{organizationId}/invitations`. Create an invitation
- `DELETE /v1/organizations/{organizationId}/invitations/{invitationId}`. Delete organization invitation
- `POST /v1/organizations/{organizationId}/services/{serviceId}/clickpipes`. Create ClickPipe
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/clickpipes/{clickPipeId}`. Update ClickPipe
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/clickpipes/{clickPipeId}`. Delete ClickPipe
- `PUT /v1/organizations/{organizationId}/services/{serviceId}/clickpipes/{clickPipeId}/settings`. Update ClickPipe settings
- `POST /v1/organizations/{organizationId}/services/{serviceId}/clickpipes/schemaDiscovery`. Discover ClickPipe source schema
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/clickpipes/{clickPipeId}/scaling`. Update ClickPipe scaling
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/clickpipes/{clickPipeId}/state`. Update ClickPipe state
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/clickpipesCdcScaling`. Update CDC ClickPipes scaling
- `POST /v1/organizations/{organizationId}/services/{serviceId}/clickstack/dashboards`. ClickStack: Create Dashboard
- `PUT /v1/organizations/{organizationId}/services/{serviceId}/clickstack/dashboards/{clickStackDashboardId}`. ClickStack: Update Dashboard
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/clickstack/dashboards/{clickStackDashboardId}`. ClickStack: Delete Dashboard
- `POST /v1/organizations/{organizationId}/services/{serviceId}/clickstack/dashboards/validate`. ClickStack: Validate Dashboard
- `POST /v1/organizations/{organizationId}/services/{serviceId}/clickstack/alerts`. ClickStack: Create Alert
- `POST /v1/organizations/{organizationId}/services/{serviceId}/clickstack/sources`. ClickStack: Create Source
- `PUT /v1/organizations/{organizationId}/services/{serviceId}/clickstack/sources/{clickStackSourceId}`. ClickStack: Update Source
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/clickstack/sources/{clickStackSourceId}`. ClickStack: Delete Source
- `PUT /v1/organizations/{organizationId}/services/{serviceId}/clickstack/alerts/{clickStackAlertId}`. ClickStack: Update Alert
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/clickstack/alerts/{clickStackAlertId}`. ClickStack: Delete Alert
- `POST /v1/organizations/{organizationId}/services/{serviceId}/clickstack/webhooks`. ClickStack: Create Webhook
- `PUT /v1/organizations/{organizationId}/services/{serviceId}/clickstack/webhooks/{clickStackWebhookId}`. ClickStack: Update Webhook
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/clickstack/webhooks/{clickStackWebhookId}`. ClickStack: Delete Webhook
- `POST /v1/organizations/{organizationId}/services/{serviceId}/clickstack/roles`. ClickStack: Create Role
- `PUT /v1/organizations/{organizationId}/services/{serviceId}/clickstack/roles/{clickStackRoleId}`. ClickStack: Update Role
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/clickstack/roles/{clickStackRoleId}`. ClickStack: Delete Role
- `POST /v1/organizations/{organizationId}/services/{serviceId}/clickstack/saved-searches`. ClickStack: Create Saved Search
- `PUT /v1/organizations/{organizationId}/services/{serviceId}/clickstack/saved-searches/{clickStackSavedSearchId}`. ClickStack: Update Saved Search
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/clickstack/saved-searches/{clickStackSavedSearchId}`. ClickStack: Delete Saved Search
- `POST /v1/organizations/{organizationId}/postgres`. Create new Postgres service
- `DELETE /v1/organizations/{organizationId}/postgres/{postgresId}`. Delete a PostgreSQL service
- `PATCH /v1/organizations/{organizationId}/postgres/{postgresId}`. Update a PostgreSQL service
- `POST /v1/organizations/{organizationId}/postgres/{postgresId}/restoredService`. Restore a Postgres service
- `PATCH /v1/organizations/{organizationId}/postgres/{postgresId}/password`. Update Postgres superuser password
- `PATCH /v1/organizations/{organizationId}/postgres/{postgresId}/state`. Update Postgres service state
- `POST /v1/organizations/{organizationId}/postgres/{postgresId}/readReplica`. Create a read replica for a Postgres service
- `POST /v1/organizations/{organizationId}/postgres/{postgresId}/config`. Replace Postgres service configuration
- `PATCH /v1/organizations/{organizationId}/postgres/{postgresId}/config`. Update Postgres service configuration
- `POST /v1/organizations/{organizationId}/byocInfrastructure`. Create BYOC Infrastructure
- `POST /v1/organizations/{organizationId}/byocInfrastructure/validate`. Validate BYOC infrastructure prerequisites
- `DELETE /v1/organizations/{organizationId}/byocInfrastructure/{byocInfrastructureId}`. Remove a BYOC infrastructure
- `PATCH /v1/organizations/{organizationId}/byocInfrastructure/{byocInfrastructureId}`. Update BYOC Infrastructure
- `POST /v1/organizations/{organizationId}/services/{serviceId}/clickpipesReversePrivateEndpoints`. Create reverse private endpoint
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/clickpipesReversePrivateEndpoints/{reversePrivateEndpointId}`. Delete reverse private endpoint
- `PATCH /v1/organizations/{organizationId}/services/{serviceId}/clickpipesReversePrivateEndpoints/{reversePrivateEndpointId}`. Update reverse private endpoint
- `POST /v1/organizations/{organizationId}/services/{serviceId}/query-api-endpoints`. Create a Query API endpoint
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/query-api-endpoints/{endpointId}`. Delete a Query API endpoint
- `PUT /v1/organizations/{organizationId}/services/{serviceId}/query-api-endpoints/{endpointId}`. Update a Query API endpoint
- `POST /v1/organizations/{organizationId}/services/{serviceId}/saved-queries`. Create a saved query
- `DELETE /v1/organizations/{organizationId}/services/{serviceId}/saved-queries/{queryId}`. Delete a saved query
- `PUT /v1/organizations/{organizationId}/services/{serviceId}/saved-queries/{queryId}`. Update a saved query
- `POST /v1/organizations/{organizationId}/udfUploads/url`. Create UDF upload URL
- `POST /v1/organizations/{organizationId}/udfs`. Create UDF
- `DELETE /v1/organizations/{organizationId}/udfs/{functionName}`. Delete UDF
- `DELETE /v1/organizations/{organizationId}/udfs/{functionName}/attachments/{serviceId}`. Detach UDF from service
- `PUT /v1/organizations/{organizationId}/udfs/{functionName}/attachments/{serviceId}`. Attach UDF to service
- `POST /v1/organizations/{organizationId}/udfs/{functionName}/versions`. Create UDF version
- `DELETE /v1/organizations/{organizationId}/udfs/{functionName}/versions/{version}`. Delete UDF version

## Apollo (official REST)

The repo does not assign an Apollo REST provider. Do not treat this host as a collector base, and do not replace the MCP. The registered connection is MCP `apollo-mcp` at `https://mcp.apollo.io/mcp`, assigned to Entity Discovery (`a5`) and Entity and record research (`a7`). The app sends `APOLLO_API_KEY` as `X-Api-Key`. The catalog admits a master key and does not register contact creation or sequence changes.

Official REST base `https://api.apollo.io/api/v1`. Apollo users send `x-api-key` on every request. Partners use OAuth 2.0 bearer tokens. Do not put a key or token in the repo. An API key acts as the workspace's longest-standing active admin. OAuth acts as the user who granted the token. `GET /users/api_profile` returns that acting user. Some endpoints, including the user list, require a master key. `GET /auth/health` tests the key.

Limits are per team, per endpoint, and per minute, hour, and day together. Free, then Basic, Professional, and Organization, for a normal endpoint: 50/200/200/200 per minute, 200/400/400/600 per hour, 600/2,000/2,000/6,000 per day. People and organization enrichment, bulk enrichment, job postings, and complete person or organization info are higher on paid plans: free is 50 per minute (20 for bulk), 200 per hour (100 for bulk), and 600 per day. Paid enrichment is 1,000 per minute and has no hourly or daily limit. Enrichment still spends credits. People search, organization search, and news search on paid plans are 200 per minute, 6,000 per hour, and 50,000 per day. Saved-record search uses the normal plan limits. Query analytics is 5 per hour. Conversation export on Free is 1 per minute and 20 per hour. After auth, the response may include `x-rate-limit-minute`, `x-rate-limit-hourly`, `x-rate-limit-24-hour`, the matching usage and remaining headers, and `retry-after` on a `429`. Windows start at the first request, not on the clock. MCP limits are separate and do not return these headers.

`401` is a missing or invalid key or token, or an inactive account. `403` is `API_INACCESSIBLE` when the plan or credential cannot call the endpoint. `404` is a missing or inaccessible record. `422` is validation. Read `error_details.code`, not the message. Legacy root error fields are removed on 16 February 2027. `429` is the rate limit. `500` may be retried. A `403` usually means the token is missing a scope.

People and company reads:

- `POST /people/match` and `POST /people/bulk_match`.
- `GET /organizations/enrich` and `POST /organizations/bulk_enrich`. A `422` from `GET /organizations/enrich` may have `error_details` and no root `error`.
- `POST /mixed_people/api_search` and `POST /mixed_companies/search`.
- `GET /organizations/{organization_id}/job_postings`.
- `GET /organizations/{id}` and `GET /people/{id}`.
- `POST /news_articles/search`.
- `POST /accounts/search`, `GET /accounts/{id}`, `GET /account_stages`.
- `POST /contacts/search`, `GET /contacts/{contact_id}`, `GET /contact_stages`.
- `GET /users/search` and `GET /users/api_profile`. Master key where the page requires it.
- `POST /usage_stats/api_usage_stats` and `POST /usage_stats/credit_usage_stats`.
- `GET /webhook_result/{request_id}`.

Other documented reads and workspace calls that are not contact creation or sequence changes stay on their own pages. The operations below are the ones this file records. Calls that create contacts or change sequences are in the off-mission list.


- `POST /agents/task`. Run an Assistant task
- `POST /accounts`. Create an account
- `PATCH /accounts/{account_id}`. Update an account
- `POST /accounts/bulk_create`. Bulk create accounts
- `POST /accounts/bulk_update`. Bulk update accounts
- `POST /accounts/update_owners`. Update account owner for multiple accounts
- `GET /account_stages`. List account stages
- `PATCH /contacts/{contact_id}`. Update a contact
- `GET /contacts/{contact_id}`. View a contact
- `POST /contacts/{contact_id}/opportunities`. View associated deals
- `POST /contacts/update_stages`. Update contact stage for multiple contacts
- `POST /contacts/update_owners`. Update contact owner for multiple contacts
- `POST /contacts/bulk_update`. Bulk update contacts
- `GET /contact_stages`. List contact stages
- `GET /emailer_schedules`. List email schedules
- `POST /opportunities`. Create deal
- `GET /opportunities/search`. List all deals
- `GET /opportunities/{opportunity_id}`. View deal
- `PATCH /opportunities/{opportunity_id}`. Update deal
- `GET /opportunity_stages`. List deal stages
- `POST /tasks`. Create a task
- `POST /tasks/bulk_create`. Bulk create tasks
- `GET /tasks/{id}`. Get a task
- `PATCH /tasks/{id}`. Update a task
- `POST /tasks/{id}/complete`. Complete a task
- `POST /tasks/{id}/skip`. Skip a task
- `POST /tasks/search`. Search for tasks
- `GET /email_accounts`. Get a list of email accounts
- `GET /labels`. Get a list of all lists
- `POST /labels`. Create a list
- `PATCH /labels/{id}`. Update a list
- `POST /labels/add_entity_ids_to_label_names`. Add records to a list
- `POST /labels/remove_entity_ids_from_label_names`. Remove records from a list
- `GET /fields`. Get a list of fields
- `POST /fields`. Create a custom field
- `PATCH /fields`. Update a custom field
- `GET /typed_custom_fields`. Get a list of all custom fields
- `GET /accounts/{id}`. View an account
- `GET /phone_calls/search`. Search for calls
- `POST /phone_calls`. Create call records
- `PUT /phone_calls/{id}`. Update call records
- `GET /notes`. Get a list of notes
- `POST /reports/sync_report`. Query analytics report
- `POST /conversations/search`. Search conversations
- `GET /conversations/{id}`. Get conversations info
- `POST /conversations/export`. Export conversations
- `GET /conversations/export/{id}`. Get conversations export
- `POST /emailer_campaigns/search`. Search for sequences
- `POST /emailer_campaigns/activity_feed`. Get contact sequence activity
- `POST /emailer_messages/get_content`. Get email content
- `POST /emailer_messages/email_send_status`. Check email send status
- `GET /emailer_messages/{id}/activities`. Check email stats
- `GET /emailer_messages/search`. Search for outreach emails

### Off a normal mission

Contact creation and sequence changes stay off a normal mission, matching the MCP rule. Creating, activating, stopping, or archiving a sequence, and drafting or sending sequence email, stay off with them.

- `POST /contacts`. Create a contact
- `POST /contacts/bulk_create`. Bulk create contacts
- `POST /emailer_campaigns/{sequence_id}/add_contact_ids`. Add contacts to a sequence
- `POST /emailer_campaigns/remove_or_stop_contact_ids`. Update contact status in a sequence
- `POST /sequences`. Create a sequence
- `PUT /sequences/{id}`. Update a sequence
- `POST /emailer_messages`. Create an email draft
- `POST /emailer_messages/{id}/send_now`. Send email now
- `POST /emailer_campaigns/{sequence_id}/approve`. Activate a sequence
- `POST /emailer_campaigns/{sequence_id}/abort`. Deactivate a sequence
- `POST /emailer_campaigns/{sequence_id}/archive`. Archive a sequence

## Reach MCP LinkedIn reads

This is not the Reap video connection. Reap stays `https://public.reap.video` and `https://mcp.reap.video/mcp`, with `REAP_AI_API_KEY` for REST and OAuth for MCP. Reap's Automation OpenAPI has no LinkedIn route. The reads below are the operations published by Reach MCP.

Host `https://app.reachmcp.com`. OpenAPI `https://app.reachmcp.com/openapi.json`. Auth on these reads is the header `X-API-Key` from `REACH_MCP_API_KEY`. Do not send `REAP_AI_API_KEY` to this host. Do not put the key in the URL or in a browser page.

`account_id` is the Reach id of a connected LinkedIn account. `GET /api/linkedin-accounts` lists those accounts with the same header. Do not invent an account id.

`GET /api/linkedin/{account_id}/scrape-profile`

- `account_id` is a required path integer.
- `linkedin_id_or_url` is a required query string. Accepted forms are a standard profile URL (`https://www.linkedin.com/in/john-doe`), a vanity name (`john-doe`), a Sales Navigator lead URL, or an internal member ID (`ACw…`).

A Sales Navigator URL or an internal member ID uses the Sales Navigator profile read when that account has Sales Navigator. A vanity name or a standard `/in/` URL does not. Sales Navigator cannot take a vanity name. Those reads use the multi-call Voyager profile read.

A 200 body is `LinkedInScrapedUserOut`. `linkedin_id` is required. The other published fields may be null when that search type does not return them. `company_specialties` is null in the published schema. A 422 body is `HTTPValidationError`.

`GET /api/linkedin/{account_id}/scrape-search`

One page of a LinkedIn, Sales Navigator, or Recruiter search. The search type comes from `url`: `linkedin.com/talent` is Recruiter, `linkedin.com/sales` is Sales Navigator, and any other URL is standard LinkedIn.

- `account_id` is a required path integer.
- `url` is a required query string. It is a LinkedIn, Sales Navigator, or Recruiter search URL.
- `start` is an optional query integer. The default is 0 and the minimum is 0.
- `count` is an optional query string. The published maximum is 25 and the default is 25. Sales Navigator and Recruiter honor it. Standard LinkedIn ignores it and returns about 10 rows per call, so the next page uses `start` plus 10.

A 200 body is `LinkedInScrapeSearchPageOut`. `start`, `count`, and `items` are required. Each item is a `LinkedInScrapedUserOut`. `next_start`, when present, is the `start` for the next page. `total` is the total LinkedIn reported, and it may be null. A 422 body is `HTTPValidationError`.

`GET /api/linkedin/{account_id}/scrape-post`

Likers and commenters of one LinkedIn post. The published limit is 1,000 likers and 799 comments. At least one of `liked` or `comments` must be true.

- `account_id` is a required path integer.
- `post_id_or_url` is a required query string. Accepted forms are a full post URL, a feed update URL, an activity URN (`urn:li:activity:…`), a bare numeric id, or a post slug.
- `liked` is an optional query boolean. The default is false. True includes people who liked the post.
- `comments` is an optional query boolean. The default is false. True includes people who commented.

A 200 body is `LinkedInScrapePostOut`. `post_id` and `items` are required. `total_likes` and `total_comments` default to 0. Each item is a `LinkedInPostEngagerOut`. `type` is required and is `like` or `comment`. Comment items include `comment_id` and `comment_text`. The published description marks a nested reply with `is_reply` true. The item schema also includes `reply_to_comment_id`, the parent comment URN. A 422 body is `HTTPValidationError`.

`GET /api/linkedin/{account_id}/scrape-my-posts`

Likers and commenters of recent posts published by the connected LinkedIn account. The published source is that account's `MY_POSTS_ALL` notification feed. At least one of `liked` or `comments` must be true.

- `account_id` is a required path integer.
- `liked` is an optional query boolean. The default is false. True includes people who liked each post.
- `comments` is an optional query boolean. The default is false. True includes people who commented on each post.
- `since_hours` is an optional query integer. The default is 24, the minimum is 1, and the maximum is 720. Only posts published within that many hours are considered.
- `max_posts` is an optional query integer. The default is 10, the minimum is 1, and the maximum is 20.

A 200 body is `LinkedInScrapeMyPostsOut`. `posts` and `total_posts` are required. Each post is a `LinkedInMyPostOut`. `post_urn`, `post_url`, and `items` are required. `post_text` is an excerpt and may be null. `published_at`, `total_likes`, and `total_comments` may be null. Each item is a `LinkedInPostEngagerOut`, the same like or comment record as `scrape-post`. A 422 body is `HTTPValidationError`.

`GET /api/linkedin/{account_id}/user-posts`

Recent posts published by another LinkedIn member. The next page uses `start` plus the `count` already requested.

- `account_id` is a required path integer.
- `linkedin_id_or_url` is a required query string. Accepted forms are an internal member ID (`ACo…`), a vanity name (`john-doe`), or a profile URL (`https://www.linkedin.com/in/john-doe`).
- `count` is an optional query integer. The default is 10, the minimum is 1, and the maximum is 50.
- `start` is an optional query integer. The default is 0 and the minimum is 0.

A 200 body is `LinkedInUserPostsOut`. `posts` and `total_posts` are required. Each post is a `LinkedInUserPostOut`. `post_urn` and `post_url` are required. `post_text`, `published_at_relative`, `total_likes`, and `total_comments` may be null. `published_at_relative` is a relative phrase such as "3 days ago", not a timestamp. A 422 body is `HTTPValidationError`.

These reads are not registered on a collector. Messages, invitations, posts, and profile visits stay off a normal mission.

## Teable (not a collector)

The repo does not assign Teable to a collector. It holds TraceGrid’s granted secrets. Do not guess a collector. Do not put a token or a secret value in the repo.

Cloud base `https://app.teable.ai`. A self-hosted instance uses its own domain. Every path below starts with `/api` on that host. Auth is `Authorization: Bearer`, either a personal access token or an OAuth access token. Both are scoped. `403` usually means the token is missing the required scope. `fieldKeyType` is `name` (default), `id`, or `dbFieldName`. `cellFormat` is `json` (default) or `text`. List calls use `take` and `skip`.

Record reads and space reads are the mission calls.

- `GET /api/table/{tableId}/record`. Scope `record|read`. `take` defaults to 100 and the maximum is 1000. `skip` defaults to 0. `cursor` is the previous `nextCursor` and cannot be combined with `skip` greater than 0. `viewId` applies that view's filter and sort. `ignoreViewQuery` true ignores them. `projection` limits fields. `filterByTql` is deprecated.
- `GET /api/table/{tableId}/record/{recordId}`. Scope `record|read`.
- `GET /api/table/{tableId}/record/{recordId}/status`. Scope `table|read`. Visibility and deletion status.
- `GET /api/table/{tableId}/record/collaborators`. Scope `record|read`.
- `GET /api/table/{tableId}/record/{recordId}/history`. Scope `record|update`, as the page states.
- `GET /api/table/{tableId}/record/history`. Scope `table_record_history|read`.
- `GET /api/space`. Scope `space|read`.
- `GET /api/space/{spaceId}`. Scope `space|read`.
- `GET /api/space/{spaceId}/collaborators`. Scope `space|read`.
- `GET /api/space/{spaceId}/search`. Scope `space|read`.
- `GET /api/base/{baseId}`. Scope `base|read`. A project read, not a write.
- `GET /api/base/access/all`. Scope `base|read_all`.
- `POST /api/base/{baseId}/sql-query`. Scope `base|query_data`. Body `sql` is required. The documented example is a SELECT and the response is `rows`. A statement that creates, updates, or deletes records stays off a normal mission.
- `GET /api/credential`. Lists the caller's secrets and OAuth connections and the resources they are granted to. The page says values are never returned.

### Off a normal mission

Creating, updating, or deleting records, bases, and secrets stays off a normal mission.

- `POST /api/table/{tableId}/record`. Scope `record|create`.
- `PATCH /api/table/{tableId}/record/{recordId}` and `PATCH /api/table/{tableId}/record`. Scope `record|update`.
- `DELETE /api/table/{tableId}/record/{recordId}` and `DELETE /api/table/{tableId}/record`. Scope `record|delete`.
- `POST /api/table/{tableId}/record/{recordId}/duplicate`. Scope `record|create`.
- `POST /api/base`. Scope `base|create`.
- `PATCH /api/base/{baseId}`. Scope `base|update`.
- `DELETE /api/base/{baseId}`. Scope `base|delete`.
- `POST /api/credential/secret`. Stores a secret. The value does not come back.
- `POST /api/credential/grant` and `DELETE /api/credential/grant/{grantId}`.

A path that returns a secret or access-token value is not listed.
