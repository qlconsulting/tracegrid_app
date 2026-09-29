# Link intake and large-catalog repair — September 28, 2026

## Report and diagnosis

The owner supplied a screenshot showing a global “500-tool contract” warning above a failed external-signal link. Read-only inspection of the actual saved registry found **581 tools, 548 available, across 41 connections**. The Conductor capability projection truncated this aggregate inventory to 500 and marked the entire app unready. The limit belongs to each MCP server's bounded discovery response, not the aggregate of multiple connected servers.

The screenshot's saved source request, `ef7a7777-ac9e-429d-aa13-56d8dd02dcc7`, was confirmed blocked before any reader dispatch. Direct retrieval of `https://www.nytimes.com/2026/09/25/world/europe/ukraine-russia-economy.html` returned HTTP 403. rtrvr, Search1API and CustomJS then stopped at historical-learning review; Notte did not expose a compatible single-call public-page reader.

The primary reader had two historical specialist failures and two matching Conductor failures: a timeout and a destination rejection. The previous revision acknowledged the timeout only. A later isolated check also established that the provider had added proxy configuration to its input schema; the stale-schema guard correctly stopped before tool dispatch.

## Repair

- Aggregate capability projection retains every tool and no longer uses the per-server 500-tool bound as a global readiness blocker. Required-agent, connection health, current revision and permission checks remain. Per-provider discovery limits remain 20 pages, 500 tools and 1 MiB.
- Source selection, task reservation and dispatch now verify the fixed provider endpoint against current approved HTTPS origins. A removed approval or changed destination blocks the call; the repair does not approve new origins.
- The primary reader's targeted methodology acknowledges exactly the previously reviewed timeout and destination failures. Unknown specialist and Conductor failures still block. Source recovery no longer automatically adds every historical Conductor failure to the acknowledged list.
- The reviewed current rtrvr schema digest is `5a3ea5587aeda0cffa3f781df7dae84eafb0b441c2122cf125e2f76c231c148e`. Its added proxy settings can inherit saved account routes when omitted. The exact single-page request therefore explicitly sends `settings.proxyConfig.mode: 'none'`. Account proxies, custom proxy credentials, auth tokens, sessions, extra URLs and arbitrary changed schemas remain disallowed.
- The customer notice distinguishes direct website restrictions from recovery readers stopped for historical-failure review. The input link remains retained, and Direct Entry/upload remain available.
- Previously approved OAuth account checks, fresh-sign-in redirects and owner-governance notices were restored after managed scaffold refresh reverted them. No governance hashes or approval boundaries were relaxed.

## Live evidence and limitations

Before the sandbox restart, authenticated Preview returned **all 581 tools, ready: true, blockers: []** with the repair. A read-only check against current production learning confirmed that both the primary reader and the Conductor accept the four exact reviewed failure keys. That check made no provider tool calls or production writes.

Three isolated article probes used a cloned runtime journal and local learning writes, preserving the production request and mission history:

1. The first probe stopped on the changed provider schema, with **zero tool dispatches**.
2. After schema review, a fresh isolated probe made **one primary-reader dispatch** and received a confirmed destination-validation failure. No uncertain operation was replayed.
3. A diagnostic probe made **one primary-reader dispatch**. The returned page used the exact requested NYT URL and contained only **401 characters of access-check content**. The parser rejected it as insufficient page text or an access interstitial. Direct retrieval still returned HTTP 403. No article text was accepted.

The final diagnostic completed at `2026-09-28T12:45:51.737Z` in 20,682 ms, isolated request `aef4c071-980e-488c-b417-e4d94635590f`. Each probe used a new temporary request and made zero production mission, learning, grant or retrieval-record writes. Provider calls may consume provider credits. No real-provider retry was repeated after the sandbox restart; only schema discovery was repeated to restore the exact fixture.

This repair does **not** make the restricted NYT article readable. Paste accessible article text into Direct Entry or upload a readable copy. Search1API and CustomJS retain their unresolved historical-failure gates; Notte still needs a separately reviewed compatible public reader. None was reclassified or granted broader authority to make this link succeed.

## Verification

After restoring source lost during the sandbox restart:

- **494 tests passed across 58 files**, including all seven governance locks, source privacy, learning, source retrieval, MCP protocol, provider transport, mission, session and OAuth checks.
- **14 changed code files passed lint**, in small memory-bounded batches.
- Regression tests cover a 1,001-tool capability inventory whose only eligible tool is last, a reader after 600 unrelated tools, exact known failure repairs, unknown failures remaining blocked, endpoint approval revocation, forbidden account-proxy inheritance, actual MCP schema revalidation, and truthful recovery notices.
- **Six actual-component browser scenarios passed again after the restart.** They cover blocked, learning-blocked, uncertain, successful, file and direct-text states, preserved links, safe customer notices and recovery using the original uncertain request ID.
- `git diff --check` passed.
- The full TypeScript check was interrupted by the sandbox restart. The prior project baseline had 19 diagnostics; this repair does not claim a clean full-project type check.

This is a Preview repair. No publication or authenticated production mission was performed for this request.
