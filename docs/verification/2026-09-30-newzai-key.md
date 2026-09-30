# NewzAI dedicated-key activation — 2026-09-30

## Result

The newly supplied `NEWZAI_API_KEY` is granted to TraceGrid, available in the runtime, and accepted by `https://api.newzai.ai/mcp/` as an Authorization Bearer credential. The existing `provider_newzai` connection is Connected in Preview with four available reviewed reads:

- `get_news_headlines`
- `get_news_by_category`
- `search_news`
- `get_related_news`

Verification performed only MCP initialization and catalog discovery. It made zero news queries, zero preference/account calls and zero mission executions. Authentication/catalog availability does not prove every regional dataset or individual tool entitlement.

## Authentication evidence and implementation

The current official page, https://newzai.ai/for-ai, documents dedicated keys for unattended agents alongside Google OAuth. It does not specify the key header. A bounded live comparison established the working header: anonymous initialization returned HTTP 401, while Bearer-key initialization returned HTTP 200 and tools/list exposed five tools. The response was checked for credential echoes before retaining the public catalog; no secret value was logged or written into source.

The existing catalog had treated `NEWZAI_API_KEY` as an unrelated secret for an OAuth-only service. This update maps it to direct Bearer authentication, normalizes an optional pasted Bearer prefix, and requires the app's current credential grant. Explicitly saved OAuth credentials keep precedence. The existing browser OAuth/PKCE flow is unchanged. No previously saved OAuth account was replaced during activation.

## Reviewed scope

The four existing news operations retain their agent assignments (`a3`, `a9`) and mission approval boundaries. Local bounds now match the authenticated live catalog: explicit region and result limit for searches/category/related news, supported region/category/search-type values, bounded optional recency/language fields, and at least one non-null related-news selector. Fresh discovery refuses tools whose read-only annotations change.

`get_full_article` was newly discovered but is not included in this update. Personal feeds, preferences/settings and mutations remain excluded. Headlines and derived summaries are discovery output even when they include publisher links; they are not accepted as collected original-source evidence. Output language is not a source-language filter, and syndicated items are not independent corroboration. NewzAI remains unavailable to native intake.

## Verification

The focused suite passed 46 checks covering the key mapping/grant, OAuth precedence, metadata-only connection checks, query bounds, excluded operations, changed schemas/annotations, evidence exclusions, browser OAuth and registry consistency.

The broader run passed 487 TraceGrid regression checks and 11 additional governance checks, with zero failures. Lint passed with zero errors and seven existing warnings. TypeScript retained the same 23 diagnostic locations/codes as the prior baseline, with no new diagnostics; a clean project-wide typecheck is not claimed. Whitespace checks passed. Detailed logs are under `/home/agent/workspace/outputs/newzai-*.log`.

The administrator connection check returned HTTP 200, Connected, four available read tools and no error. Detailed sanitized artifacts:

- `newzai-auth-verification.json`
- `newzai-live-catalog.json`
- `newzai-activation.json`
- `newzai-check-results.json`

## Preservation and deployment

The latest managed export matched `f432458`, including the approved intake repair. The generated baseline had replaced `teable.md` and the root Mission Tool Map schema; both were restored from the matching authoritative managed source. Existing governance, schema twins, empty-write handling, model tracing, archive restoration and the CSS data-scan exclusion are preserved. No live database columns, saved account tokens, real-provider limits or locked algorithms were changed.

This connection was verified in Preview. Production still requires the separately authorized deployment, which remains subject to the previously documented managed uploader limit. A local commit or Connected registry state does not establish production code deployment or outgoing GitHub delivery.
