# Equibles MCP verification — 2026-09-30

## Integration and account access

TraceGrid connects to `https://mcp.equibles.com/mcp` using the existing app-granted `EQUIBLES_API_KEY`. Explicitly saved OAuth credentials retain precedence. No credential was replaced, printed, or stored in this report.

Reviewed the supplied Equibles documentation and the live 117-tool catalog. The integration pins 107 read schemas; the matching MCP registry has the same allowlist and disables intake use. Ten operations are excluded: portfolio creation/deletion, lot mutations, watch/unwatch, and the two feedback submission tools.

`GetMyPortfolio`, `ListWebDataFeeds`, and `GetWebDataFeed` are administrator-only. Worker grants, administrator mission ownership, task approval, GRIDLOCK routing, and stale tool flags do not make them mission capabilities. Public institutional portfolio data remains distinct from the caller's personal portfolio.

An authenticated Preview check installed/reused `provider_equibles-mcp` and returned HTTP 200, `Connected`, 107 tools, and 107 available tools. Exactly one `GetMarketStatus` read verified the existing credential. No personal portfolio, stored feed, paid quote, option-chain, or other research call was made during activation. Public discovery alone does not establish authentication. Each administrator connection check consumes one data call; paid-data entitlements remain untested.

The existing NoCodeBackend coordinator reported instance `777726_tracegrid`, host `data.tracegrid.ai`, reachable, and zero enabled provider limits. No database or provider limit was created.

## Dispatch and evidence

Local contracts intersect with fresh live schemas. Unknown operations, unexpected arguments, changed schema digests, and tools reclassified as mutating are unavailable. Inputs bound arrays, query strings, pagination, fiscal periods, numeric ranges, dates, and filing excerpts. Document reads are limited to 200 lines per call; explicit output limits prevent unlimited default excerpts. No automatic provider retry was introduced.

Quota, plan, authentication, and application failure responses are rejected even when delivered in ordinary tool-result content. The documented denial wording is not a formal provider schema; tests cover reviewed patterns and structured failure indicators, without claiming every possible future message is recognized.

Results retain exact symbols/share classes, source dates, fiscal periods, transcript speaker labels, line references, quote sessions and unavailable values. The integration does not replace unknown values with zero or infer corporate silence from incomplete coverage. Derived briefs, tone/theme analysis, forecasts and clone backtests; headline/event/filing metadata; personal data; market-status checks; empty results; and stale live quotes do not become source evidence. Eligible results enter ordinary validation rather than being declared verified facts. This is not certification of individual datasets or financial accuracy.

## Restart recovery

The sandbox restarted before the source commit. Durable catalog, activation, and test artifacts survived; uncommitted source did not. The integration was reconstructed from the reviewed changes and saved catalog. Four regenerated existing files (`teable.md`, the root Mission Tool Map schema, `next.config.mjs`, and `lib/request.ts`) were restored byte-for-byte from the latest managed export, which matched saved commit `a93d095`. No locked algorithm or live table column changed. Model tracing and offline assets were preserved.

The successful provider check was not repeated after restart. Recovered source and a patch were backed up outside the application tree before further verification.

## Verification

Recovered verification completed successfully:

- 468 TraceGrid tests, including 13 focused Equibles tests.
- 171 additional governance/workflow tests.
- 38 provider regression tests.
- Total: **677 passing tests**, zero failed.
- Lint: zero errors; seven warnings in unchanged files.
- TypeScript: 23 existing diagnostics, byte-for-byte identical to the earlier World Monitor baseline; none in the Equibles integration. A clean project-wide typecheck is not claimed.
- Whitespace checks passed; protected source matched the managed export and the Mission Tool Map schema twins remained identical.

After restart, authenticated read-only `GET /api/runtime?view=registry` returned HTTP 200, the saved `Connected` state, 107 available tools, the same three administrator-only tools, and the healthy existing coordinator with zero enabled limits. This made zero provider calls and does not claim a second live credential test.

## Deployment

This integration is for the saved application and Preview. The previously authorized publication remains blocked by the managed uploader's 10 MB request limit. No required model archive, doctrinal PDF, or governance record was removed to work around that limit. No successful production deployment or outgoing GitHub delivery is claimed.

## References

- https://www.equibles.com/docs/mcp/tools
- https://www.equibles.com/docs/rate-limits
- https://www.equibles.com/docs/mcp/tools/prices
- https://www.equibles.com/docs/mcp/tools/options
- Live schema fixture: `tests/fixtures/equibles-mcp-tools.json`
- Reviewed contracts: `lib/tracegrid/provider-contracts/equibles-mcp.json`
- Focused tests: `pnpm test:equibles`
