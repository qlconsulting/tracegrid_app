# Direct app-credential provider verification — 2026-09-24

## Cursor reconciliation

Reviewed GitHub main `3c5f81f0850e24c5bf6994f5f399ad04c886e5c4` (Cursor Agent, “Route Search1, CustomJS, and Creator Insights through TraceGrid secrets”). Its provider catalog, vault, adapters, worker transport, worker implementation, and provider tests matched the local files. That commit supplied app secrets inside signed Netlify envelopes; it did not remove the worker hop.

The direct implementation preserves those aliases, reviewed CustomJS contracts, result-access rules, Press Ranger journalist-only filtering, LocalTry/Fuse integrations, and separate Paperguide MCP OAuth. Existing saved worker-credential identities remain valid; selected provider IDs now choose direct transport server-side. Other worker/OAuth paths remain unchanged.

## Changes

- Direct server requests for Creator Insights, Search1API, Paperguide REST and the three CustomJS interfaces.
- Verify the app secret grant before resolving its exact alias. No worker signing-key dependency for these paths.
- Exact catalog endpoint, origin, provider, connection identity and credential audience binding; approved origins and public DNS protections still apply.
- Protocol header allowlist; no caller cookies/authentication headers, credentials in arguments, redirects, retries, arbitrary MCP paths or unreviewed REST operations.
- Reuse the existing CustomJS validator exported from the retained worker source; additionally reject the ambiguous `/scraper` alias.
- Preserve 30-second request bounds, two-MiB responses, result redaction, and approval revalidation before execution. Withhold binary responses containing a literal credential echo.
- Setup labels and provider documentation describe the direct route.
- Corrected a test-only `unknown` request-body type in Cursor’s provider suite.

## Live authenticated Preview checks

Only MCP initialization/discovery, Paperguide usage, and CustomJS page listing were performed. No searches, scraping, JavaScript execution, file generation, missions, outreach or provider writes ran.

| Connection | Result | Available tools |
| --- | --- | --- |
| Creator Insights MCP | Connected; prior worker 401 is resolved on the direct path | 97 |
| Search1API MCP | Installed missing catalog connection, then Connected | 5 |
| Paperguide REST | Connected through GET /v1/usage | 2 |
| CustomJS MCP | Connected | 9 |
| CustomJS HTML pages | Connected through GET /pages/api/page | 2 |

All check responses were HTTP 200. Saved agent grants were unchanged across every check. Search1API installation created no grants. CustomJS execution API has no harmless probe and was not executed; transport/auth/contracts are covered by controlled tests, while the shared credential works against its MCP and HTML-pages services. Paperguide MCP retains its independent OAuth configuration and was not tested with the REST key.

## Automated verification

- Main suite: 239 passing tests, serialized with `--test-concurrency=1`.
- Additional chat/intake parity: 12 passing tests; final provider/direct suite rerun passes.
- Changed-file lint: clean.
- TypeScript: only the four previously known platform errors in the Google/Teable callback routes, `lib/auth.ts`, and `lib/credentials.ts`; no changed-file errors.
- Production build not run during this verification. Live checks used the managed Preview server.

No publishing, remote push, worker deployment or secret rotation was performed. Connectivity/discovery does not establish completed intelligence collection or independent QA.
