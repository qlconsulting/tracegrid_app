# MCP credential refresh — September 28, 2026

The owner added MCP secrets to the app and requested an accurate display of satisfied and still-missing credential requirements. This update refreshes credential metadata and its administrator presentation; it does not automatically test connections or execute tools.

## Changes

- The administrator catalog now separates credential availability from the last saved connection-health result. States cover supplied keys, missing secrets, saved/missing access tokens, public/optional-key endpoints, and granted secrets unavailable in the current runtime.
- Manual refresh and returning to the browser tab reload app-granted metadata without caching. Filters group supplied, needed, keyless and runtime-update states. A failed metadata read clears stale credential indicators; an older in-flight response cannot overwrite a newer result.
- GovInfo recognizes the exact alternate alias `GOV_INFO_API_KEY`, LegisMCP `LEGIS_API_KEY`, and Crawlbase `CRAWL_BASE_API_KEY`. Runtime credential resolution and the display share the same provider-scoped selection. Existing canonical aliases retain priority; unavailable canonical values do not silently switch to another account. No fuzzy key matching or cross-provider substitution is used.
- Separate OAuth/access-token providers still require their tokens. Related API-named secrets are explained on their cards instead of marked as satisfying OAuth. The public PubMed endpoint correctly reports no secret requirement despite a `PUB_MED_API_KEY` grant.
- API responses contain alias names and status metadata only. Secret values remain server-side. Customers still cannot read the administrative catalog. An explicit connection test is needed to verify provider acceptance and subscription entitlement.

## Observed live Preview snapshot

At `2026-09-28T16:59:18.488Z`, the 37 saved MCP entries reported:

| Credential state | MCP entries |
| --- | ---: |
| Key supplied and available in this runtime | 19 |
| No mandatory key: three public and three optional-key services | 6 |
| Secret not granted | 5 |
| Separate access token required | 6 |
| Granted key unavailable in the running app | 1 |

Newly recognized supplied credentials include:

| MCP | Selected alias | Connection test |
| --- | --- | --- |
| Apollo | `APOLLO_API_KEY` | Still not configured; not tested by refresh |
| Pearch | `PEARCH_API_KEY` | Still not configured; not tested by refresh |
| Equibles | `EQUIBLES_API_KEY` | Still not configured; not tested by refresh |
| GovInfo | `GOV_INFO_API_KEY` | Still not configured; not tested by refresh |
| LegisMCP | `LEGIS_API_KEY` | Still not configured; not tested by refresh |
| Crawlbase | `CRAWL_BASE_API_KEY` | Granted but unavailable in the running app |

The five missing secrets are `VIRALSKY_API_KEY`, `PERPLEXITY_API_KEY`, `WORLDMONITOR_API_KEY`, `NEWZAI_API_KEY`, and `APIFY_TOKEN`. Six separate token setups remain: Paperguide MCP, LocalTry, Fuse, Press Ranger, BlitzReels and OpsBliss. World Monitor's earlier secure credential request was cancelled; refresh did not reopen it or infer another authentication route.

These are time-stamped observations. Later credential grants and runtime updates are reflected on subsequent refreshes. No credential was copied, renamed, rotated or newly bound by this task.

## Verification

- **220 tests passed across 25 files**, including provider runtime, MCP/OAuth, credential aliases, customer boundaries, source recovery/privacy and all seven governance locks.
- New tests verify exact alias scoping, canonical priority, revoked and missing grants, unavailable environment values, related API secrets not satisfying OAuth, public/optional-key services, unreadable metadata, and the actual administrator GET route's authorization and zero-write behavior.
- **Five actual-component Chromium scenario groups passed**: credential refresh/revocation/filter/error-recovery flows at 1440 and 390 pixels; customer control isolation at both widths; and separate explicit Add/Test actions in the administrator catalog.
- **Nine changed code files passed ESLint**. `git diff --check` passed.
- Full TypeScript checking still reports **20 baseline diagnostics at the same file/line/code locations**. Four rendered union-type messages changed ordering only; no changed-file diagnostic or new error location was introduced. A clean full-project type check is not claimed.
- A real authenticated Preview visit opened Admin → Integrations, refreshed the catalog, and read current statuses. Hashes of all 14 returned registry fields were identical before and after, including connections, tools, grants, agents, missions, tasks, invocations, evidence, handoffs, cognitive/Conductor runs, source retrievals and active mission. The browser made **zero mutating API requests** after sign-in. No provider check or provider data tool was executed.

This update is saved for Preview. No publication was performed for this credential-display request; the prior published release remains version 126.
