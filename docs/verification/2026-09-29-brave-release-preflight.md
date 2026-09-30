# Brave API and release preflight — 29 September 2026

TraceGrid now has an explicitly installed **Brave Search API** connection with five reviewed GET operations: web, news, video, image and place search. It uses the existing `BRAVE_SEARCH_API_KEY` app grant as `X-Subscription-Token` only at `https://api.search.brave.com`. The separate Answer key is not used or substituted.

## Implemented behavior

| Operation | Fixed path | Maximum requested results |
| --- | --- | ---: |
| Web search | `/res/v1/web/search` | 20 |
| News search | `/res/v1/news/search` | 50 |
| Video search | `/res/v1/videos/search` | 50 |
| Image search | `/res/v1/images/search` | 200 |
| Place search | `/res/v1/local/place_search` | 100 |

The contracts support the relevant freshness, language, country, pagination, safe-search, spellcheck, snippet and geographic controls. Web/news Goggles are bounded repeated parameters; other duplicated query parameters remain rejected. Web result filters use the documented comma-separated representation. Place coordinates must appear as a pair and remain within geographic bounds. Place radius is a ranking bias, not a geographic exclusion guarantee.

Responses retain returned metadata, source links and query information and expose readable results. Snippets do not become full source content or validated claims. Image/video discovery does not download media. Place result groups remain available even when the response contains geographic matches rather than POIs.

Each explicit administrator connection check makes one web-search request with `count=1`. Research operations use API quota and are not designated harmless test tools. No automatic pagination, result follow-up, local-detail fan-out, retry or mission execution was introduced. Catalog refreshes do not install providers or grant tools. Existing agent permission and mission approval boundaries remain in effect.

## Live verification

The administrator API installed `provider_brave-search-api` and returned **Connected** at **2026-09-29T17:30:42.660Z**, with all five registered operations available. The app's actual direct adapter checked web search with the configured Search grant.

A separate bounded adapter verification completed at **2026-09-29T17:30:22.719Z**: news, video, image and place search each returned one result using the same verified app grant. These were four explicit diagnostic reads with one requested result each, in addition to the web connection check. No production mission or evidence record was created. This establishes access to the tested endpoints; it does not establish unlimited quota or all plan entitlements.

## Release checks

- **166/166 server tests passed**, no failures, skips or cancellations; 16,363.708618 ms. Coverage includes Brave contracts/transport, all existing provider and credential boundaries, MCP behavior, runtime authorization, the eight governance locks, current-session dashboard projection, intake reliability and native OAuth callbacks.
- Two controlled administrator credential browser cases passed at 1440 and 390 pixels, with zero writes.
- Four sign-in browser checks passed, including native Google entry with the intended account hint. No Google credentials or verification codes were submitted.
- Targeted ESLint and whitespace checks passed.
- No local full-project build/typecheck is claimed; deployment build status and public endpoint verification follow publication.

Preflight caught managed-workspace regressions in the Google/Teable callbacks and the owner notice in `teable.md`. Only the previously approved edits were restored, recovered from exact matching session tool records: fresh sign-in lands at `/`, unlisted account details stay private, Google confirms the current native account, and all eight owner locks remain documented. Native code exchange, popup relay and the current data guide were preserved. No governance formula, hash, ledger or approval boundary was changed.

## Publication and repository delivery

The owner explicitly requested publication of all updates. The release includes the existing intake/dashboard repairs and the previous research-provider integration, plus this Brave connection and restoration of approved sign-in safeguards. Deployment status and public smoke checks are verified separately after committing this preflight.

The app is linked to `qlconsulting/tracegrid_app`, branch `main`, through platform-managed GitHub synchronization. The current project instructions report sync status **error**. Available CLI/API discovery exposes publication but no repository retry/push control. Changes are committed for that managed link; no alternate connector, remote, clone or direct Git push is used. A successful public deployment is not evidence that GitHub received the commit.

## Service references

- https://api-dashboard.search.brave.com/documentation/services/web-search/index.html.md
- https://api-dashboard.search.brave.com/documentation/services/news-search/index.html.md
- https://api-dashboard.search.brave.com/documentation/services/video-search/index.html.md
- https://api-dashboard.search.brave.com/documentation/services/image-search/index.html.md
- https://api-dashboard.search.brave.com/documentation/services/place-search/index.html.md
