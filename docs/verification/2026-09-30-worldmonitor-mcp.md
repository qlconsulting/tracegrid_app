# World Monitor MCP integration — 2026-09-30

## Result

TraceGrid's administrator Preview check returned `Connected` for `provider_worldmonitor`, with **76 registered and available tools**. Live server identity: `worldmonitor`, version `1.22.0`. Public discovery exposed 77 tools; the browser dashboard launcher `open_news_dashboard` is excluded because it is a separate interactive UI surface.

The supplied documentation was reviewed against the canonical live endpoint, `https://worldmonitor.app/mcp`. The existing `WORLD_MONITOR_API_KEY` grant is now an explicit alias for this integration. It is sent only as `X-WorldMonitor-Key` from the server. The canonical `WORLDMONITOR_API_KEY` binding retains precedence when both grants exist; an explicitly saved OAuth token retains its existing precedence. No secret was created, replaced, printed, or copied into source.

## Authentication and activation

An authenticated handshake alone was not treated as proof of data access. The administrator connection check discovers the live catalog and reads exactly `worldmonitor://account/mcp-allowance`, the documented quota-free authenticated account resource. It validates the expected account response and discards its content. No account resource, account counters, or account tool is added to a mission.

The direct transport admits only that fixed resource read as an exception to its existing MCP methods. Arbitrary data resources, UI resources, alternate destinations, credentials in arguments, and additional resource parameters are refused. Provider account access continues to require the existing administrator boundary.

The saved connection check returned HTTP 200, health `Connected`, 76 tools and 76 available schemas. No research data tool, generated brief, forecast, flight search, or media action was called during activation. Specific free-account and subscription datasets remain subject to the account's live entitlements; their access was not exhaustively tested.

## Reviewed operations and evidence

- The live schemas and provider access/weight metadata are pinned in `lib/tracegrid/provider-contracts/worldmonitor-mcp.json`. New names do not become available automatically. Live discovery is intersected with local boundaries, and changed schema digests invalidate stale grants.
- Explicit result limits replace unbounded/default windows wherever `limit` or `page_size` exists. Local caps are at most 50, retaining stricter upstream caps. Text, arrays, timestamps, coordinates, passenger counts and date windows are bounded; dependent arguments are checked before dispatch.
- On-demand tools retain `unknown` effect and the existing mission approval rules. This does not alter the owner-approved GRIDLOCK routing exception, mission grants, containment, revocations or authority hierarchy.
- HTTP/SDK errors distinguish authentication, entitlement, rate/allowance, invalid arguments and provider availability. The SDK's own timeout shares code `-32001` with World Monitor authentication; timeout metadata preserves an indeterminate timeout outcome. No automatic retry is introduced.
- Both structured and JSON text content are inspected. `_budget_exceeded`, `_jmespath_error` and explicit application errors fail the task instead of becoming successful evidence. Provider diagnostics are replaced with bounded explanations.
- Source-linked data retains URLs, timestamps, freshness and coverage fields and enters normal QA/QC as pending. Empty, stale, degraded, partial or truncated output does not become completed source evidence. A missing or unlinked dataset is not evidence that nothing happened.
- Generated briefs, forecasts, classifications, simulations, extracted-entity utility output and source/tool inventories remain operational results rather than source evidence. Historical search and similar-event results may supply evidence when they contain the original source-linked records; semantic similarity is not corroboration. `summary:true` and JMESPath projections are available for inspection but do not establish source evidence, since they may remove provenance or coverage.
- Source mapping distinguishes news, Reddit, X and intelligence data. Metadata and analysis tools are not mapped as source collectors. World Monitor is marked unavailable for intake execution; adding it does not start collection or assign mission tools.

## Preserved managed source and coordination

The generated local baseline again differed from the managed source in `teable.md` and the root Mission Tool Map schema. These two files were restored byte-for-byte from the saved source. Owner-Locked Governance remains above Critical Rules; the root schema again matches its Axiom Forge twin, including `REFERENCE_HOLDINGS` and `notNull:true`. No live database field was deleted or altered, and no locked algorithm, approval ledger or governance fingerprint was changed.

The administrator runtime response after activation reported:

```json
{
  "store": "NoCodeBackend",
  "configured": true,
  "instance": "777726_tracegrid",
  "host": "data.tracegrid.ai",
  "reachable": true,
  "enabledLimits": 0
}
```

No second database, real-provider limit, journal migration or deployment was created. Existing dispatch coordination and its prior outage behavior remain unchanged.

## Verification

- **664 tests passed** across 443 existing TraceGrid regression tests, 171 additional governance/workflow tests, 38 provider regression tests and 12 focused World Monitor tests. The focused cases cover live-schema intersections, credential precedence, administrator account checks, fixed transport resources, pre-dispatch bounds, current-schema checks, soft and protocol failures, no retries, source classification and runtime evidence handling.
- `pnpm lint` passed with **0 errors and 7 warnings** in unchanged files; whitespace checks passed.
- TypeScript reported **23 diagnostics in unchanged files**, including authentication callbacks, GRIDICON, the platform credential helper and intake code. No diagnostic references a World Monitor integration file. A clean project-wide typecheck is not claimed.
- The final focused tests are also included in `test:tracegrid` and available separately as `pnpm test:worldmonitor`.
- Actual administrator Preview activation succeeded without research collection. NoCodeBackend remained reachable with zero enabled real-provider limits.

Preview activation is verified. Publication was not requested or performed; no production readiness or subscription-data retrieval is claimed.
