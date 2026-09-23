# Supplied provider integrations

These integrations encode the supplied MCP configurations, REST documentation and rtrvr attachments. Netlify metadata was verified for `strats-sight`, site `6a70b013-61ff-4308-adbf-3578bfd59041`. Provider values are Netlify-only; no values were read into chat. Registry installation does not imply authenticated provider connectivity.

| Connection | Endpoint | Credential | Contracts |
| --- | --- | --- | --- |
| MiroMiro MCP | https://miromiro.app/mcp | `MIRO_MIRO_API_KEY`, Bearer in Netlify | Live MCP discovery |
| Paperguide MCP | https://mcp.paperguide.ai/mcp | OAuth access token in Configure Connection | Live discovery after authorization |
| Paperguide API | https://api.paperguide.ai | `PAPERGUIDE_API_KEY`, x-api-key in Netlify | GET /v1/usage and /v1/search |
| rtrvr MCP | https://mcp.rtrvr.ai/ | `RTRVR_API_KEY`, Bearer in Netlify | Live MCP discovery |
| rtrvr Agent API | https://api.rtrvr.ai | `RTRVR_API_KEY`, Bearer in Netlify | POST /agent; check uses documented get_current_credits at rtrvr's HTTP/MCP endpoint |
| Notte MCP | https://api.notte.cc/mcp/ | `NOTTE_API_KEY`, Bearer in Netlify | Live MCP discovery |
| NarrateAI MCP | https://mcp.narrateai.app/mcp | `NARRATE_AI_API_KEY`, x-api-key in Netlify | Live MCP discovery |
| SiteBeacon API | https://sitebeacon.ai | `SITE_BEACON_API_KEY`, Bearer in Netlify | 15 reviewed REST contracts; 14 enabled, 1 awaiting longer job support |
| Creator Insights MCP | https://api.creatorinsights.in/mcp | `CREATOR_INSIGHTS_API_KEY`, Bearer in Netlify | Live MCP discovery |

Paperguide documents browser sign-in for MCP separately from its REST key. The API key is never substituted for its OAuth token, and neither connection silently falls back to the other.

## Worker update

The two files under `worker/stratsight/` are ready to copy to matching paths in `qlconsulting/stratsight`:

- `app/api/tracegrid-tools/route.ts`
- `lib/tracegrid-tools.ts`

Existing source was inspected at commit `461a4b17f8a600113d638a5588835fd1cf738a22`. No dependencies or existing worker files need changing. Updating main triggers Netlify's linked deployment; deployment approval is required before publishing the worker update.

TraceGrid signs exact method/path/body envelopes with its app-granted `TRACEGRID_WORKER_SIGNING_KEY`. Only the public Ed25519 verification key ships in worker source. The provider keys remain in Netlify and must be available in Production / Functions. Metadata reports all three applicable scopes.

The worker verifies signatures with a 60-second timestamp window, a pinned protocol and route. It accepts only fixed provider IDs, routes, methods and permitted MCP headers. It rejects browser requests, arbitrary environment names, redirects and caller credentials. JSON/SSE responses preserve protocol headers, are bounded to 2 MiB, and redact key echoes across chunk boundaries. Cookies and provider error bodies are excluded. Timestamp verification authenticates requests; it is not a distributed idempotency mechanism. TraceGrid's durable task reservation prevents automatic re-execution, and the transport never retries.

## Agent permissions and execution

Provider installation is explicit, durable and idempotent. Installation does not report Connected, invent tools or grant them to agents. MCP contracts appear only after an actual handshake and tools/list. API contracts are fixed and checked again at dispatch. Suggested agents are MiroMiro → Artifact Extraction / Technical Analysis, Paperguide → Entity Research / Validation, rtrvr → Browser Collector. Actual agent permissions remain operator-controlled.

rtrvr /agent is an unknown-effect operation requiring exact-task approval. It is never a harmless connectivity test. Its wrapper accepts only input and optional URLs; forces final response verbosity; disables continuation, saved custom tools, artifact reuse, cookie sync and event/VNC output; caps inline output at 200 KB; and sets a five-credit stop ceiling. This provider ceiling is not a promise that calls are free. Account usage checks can also be subject to provider limits/billing.

rtrvr's reserved general skill is account-wide. The supplied documents do not establish a per-request memory-disable switch. TraceGrid does not load external account skills into its specialists or replace their mandatory isolated Success and Failure tables. If general contains cross-agent history, use a dedicated provider account before giving a siloed specialist access to rtrvr's planner. TraceGrid sends only explicit task arguments, not other agents' configurations or learning records.

## Additional provider details

**Notte:** Installed `nottelabs/notte-skills` using the pnpm equivalent of the supplied skills command. Reviewed source commit: `839fd26e3954f34b3af60eb08e1e918e62e287bb`. The four skills (`notte-browser`, `notte-functions-build`, `notte-functions-doctor`, `migrate-to-notte`) exist under `~/.agents/skills/`, with Pi links installed. The installer also attempted PromptScript, which does not support global installation; the Pi/Codex installs succeeded. These are coding-assistant guidance files, not TraceGrid tool grants or a substitute for isolated agent learning. No Notte CLI login, browser session, Function build/run or paid call was performed. The additional Anything API service mentioned in the package is not implicitly authorized or configured.

**NarrateAI:** The supplied command is a local Python stdio server, which cannot be spawned as a persistent service inside TraceGrid's managed Next.js app. The official MCP setup page's source documents `https://mcp.narrateai.app/mcp`. Its hosted mode uses `x-api-key`; `narrateai-mcp` 0.7.3 source confirms this. The Netlify variable is `NARRATE_AI_API_KEY` (different from the local package's `NARRATEAI_API_KEY`). The worker maps the saved key to the documented header. No shell execution or Python dependency was added to the app. An unauthenticated initialize request returned HTTP 401; actual authenticated discovery remains pending worker deployment.

**Creator Insights:** The actual Netlify key name is uppercase `CREATOR_INSIGHTS_API_KEY`, despite the mixed-case label in the supplied note. Use the user's canonical `https://api.creatorinsights.in/mcp`; neither `https://backend.proshare.in/mcp` nor the separately advertised OAuth/SSE service is an automatic fallback. Both supplied API URLs returned HTTP 401 without a key, which confirms reachability only. Do not report a successful handshake, schemas, tools or token validity until authenticated discovery succeeds.

**SiteBeacon:** Contracts were reviewed against the official developer page and `@kumokodo/sitebeacon-mcp` 0.3.3 (package shasum `5e2ddb6376692d44acbaf2b45dfdb0198522384f`). The prepared worker calls the REST API directly; no stdio package runs in production.

| Operation | Method and path | Credits / behavior |
| --- | --- | --- |
| Account check | GET /api/agent/me | Free; sole connection probe |
| Search | POST /api/agent/search | 2; refunded on failure; explicit task approval |
| Stored search list / result | GET /api/agent/searches and /:searchId | Free; reuse before another paid search |
| Lead read | GET /api/agent/lead | Free tool requires findEmail=false |
| Email enrichment | GET /api/agent/lead | Separate approved operation requiring findEmail=true; 1 only if found |
| Analysis / outreach draft | POST /api/agent/analyze | 1; explicit task approval |
| CRM list / read | GET /api/agent/leads and /:leadId | Free; retain suppressed and outreachStatus fields |
| CRM save / update | POST /api/agent/leads; PATCH /api/agent/leads/:leadId | Free writes still require approval |
| Find contact | POST /api/outreach/find-contact | 1 for found email or 2 for social hunt; no automatic sending |
| Outreach status | POST /api/outreach/status | Free write; no-thanks is permanent suppression; clear does not unsuppress |
| AI visibility | POST /api/outreach/aivis | 3 per category/city/language; provider caches 30 days |
| Website audit | POST /api/ai/website-audit | 2; unavailable because it may require 3 minutes |

Website audit is recorded with `available=false`; grants, adapter dispatch and the worker route all block it. It requires a durable background job path before enabling it, since the current runtime has a 30-second task deadline and the prepared route a 60-second maximum. No paid audit is started and then retried after timing out.

SiteBeacon record IDs are single bounded path segments. Unknown arguments, duplicate query keys, credential arguments and suppression overrides are rejected. The adapter verifies the reviewed schema, binding, availability, effect and harmless-test classification at dispatch. Searches are limited by the provider to 20/minute, analysis to 30/minute, others to 100/minute. The worker preserves numeric Retry-After for HTTP 429 and performs no automatic retries. Provider credit balances and membership enforce account/team billing.

## Verification and installation

Recovery verification on 2026-09-23: 92 automated tests passed; lint had zero errors and one existing generated warning; production build succeeded. TypeScript checking reported only the four pre-existing generated authentication/credential errors. The worker verification key matches the app's granted signing key.

Expansion verification on 2026-09-23: 98 automated tests passed; lint has zero errors and one existing generated warning; production build succeeded. TypeScript checking still reports only the four existing platform errors. Nine provider entries are durably installed, with 18 reviewed REST contracts (17 enabled; the website audit unavailable). Authenticated Preview checks confirm the four additions, unchanged grants and invocation counts, and persistence after reload. Desktop and 390px mobile checks found no browser runtime errors or horizontal overflow.

MCP tools remain undiscovered until real connectivity succeeds. Eight worker-backed connections require deployment of the same two prepared files; Paperguide MCP separately requires OAuth authorization. No billable provider task was run and no messages were sent.

## References

- https://miromiro.app/api/mcp
- https://helpcenter.paperguide.ai/mcp/connect-and-manage
- https://helpcenter.paperguide.ai/api
- https://helpcenter.paperguide.ai/api-search
- https://helpcenter.paperguide.ai/api-usage
- https://rtrvr.ai/docs/agent
- User-supplied rtrvr attachments
- https://github.com/nottelabs/notte-skills
- https://api.narrateai.app/mcp (hosted URL appears in the raw page source)
- https://pypi.org/project/narrateai-mcp/0.7.3/
- https://sitebeacon.ai/developers
- https://www.npmjs.com/package/@kumokodo/sitebeacon-mcp/v/0.3.3
- https://creatorinsights.in/product/mcp (OAuth/SSE documentation; supplied Bearer API is configured separately)
