# Supplied provider integrations

This batch encodes the two user-supplied MCP URLs and all three rtrvr attachments (API overview, Skills, Browser as API/MCP). Netlify metadata was verified for `strats-sight`, site `6a70b013-61ff-4308-adbf-3578bfd59041`. Its provider values are Netlify-only; no values were read into chat.

| Connection | Endpoint | Credential | Contracts |
| --- | --- | --- | --- |
| MiroMiro MCP | https://miromiro.app/mcp | `MIRO_MIRO_API_KEY`, Bearer in Netlify | Live MCP discovery |
| Paperguide MCP | https://mcp.paperguide.ai/mcp | OAuth access token in Configure Connection | Live discovery after authorization |
| Paperguide API | https://api.paperguide.ai | `PAPERGUIDE_API_KEY`, x-api-key in Netlify | GET /v1/usage and /v1/search |
| rtrvr MCP | https://mcp.rtrvr.ai/ | `RTRVR_API_KEY`, Bearer in Netlify | Live MCP discovery |
| rtrvr Agent API | https://api.rtrvr.ai | `RTRVR_API_KEY`, Bearer in Netlify | POST /agent; check uses documented get_current_credits at rtrvr's HTTP/MCP endpoint |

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

## Verification and installation

Recovery verification on 2026-09-23: 92 automated tests passed; lint had zero errors and one existing generated warning; production build succeeded. TypeScript checking reported only the four pre-existing generated authentication/credential errors. The worker verification key matches the app's granted signing key.

All five entries are durably installed in the administrator registry, with three reviewed REST contracts and no automatically assigned agent grants. Repeated authenticated Preview reads confirm persistence. Desktop and 390px mobile checks found no browser runtime errors or horizontal overflow. MCP tools remain undiscovered until real connectivity succeeds. Four worker-backed connections still require deployment of the two prepared files; Paperguide MCP still requires OAuth authorization. No billable collection or agent task was run.

## References

- https://miromiro.app/api/mcp
- https://helpcenter.paperguide.ai/mcp/connect-and-manage
- https://helpcenter.paperguide.ai/api
- https://helpcenter.paperguide.ai/api-search
- https://helpcenter.paperguide.ai/api-usage
- https://rtrvr.ai/docs/agent
- User-supplied rtrvr attachments
