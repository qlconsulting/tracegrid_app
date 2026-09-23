# TraceGrid execution runtime

## Current operating status

The reference logo, animated globe, authorization-screen composition, and violet/charcoal palette are installed. Original mission, planner, signal, graph, and briefing content remains in place. Integration controls and agent execution displays use the server registry instead of invented operational states.

**Production execution is blocked.** This base has no tables. The app has no platform login scaffold, credential grants, durable configuration/task/audit repository, approved external origins, or verified provider-tool catalog. `bootstrap.ts` deliberately binds neither an identity source nor a store. No browser draft, local file, in-memory object, unsigned header, boolean environment switch, or other app's table can authorize execution. In-memory test fixtures exist only under `tests/`.

The only authorized human email is **quintin@leveragelab.com**. The reference app's `.ai` access policy was not copied. Teable requires `userTableId` and `emailFieldId` to enable login. Creating the one Users table still requires the owner's exception to the no-new-tables constraint. No table was created. The displayed verification button is disabled; it does not pretend to issue an OTP.

Teable AI remains enabled, uses only `isInstance: true` system models, and charges Teable credits. Live model metadata availability was confirmed. Billable generation was not run during this change. AI endpoints now require verified administrator identity as well.

## Deployment dependencies

1. Enable Teable's platform login using an approved existing Users table or the approved one-table exception. Use the CLI-generated auth scaffold. Bind `IdentitySource.authenticate` to its verified server session and adapt the generated login flow to the installed authorization composition. Do not replace it with custom sessions or trust client-supplied emails. All protected data endpoints must retain server authorization.
2. Supply the existing conductor's durable repository and implement `RuntimeStore` against it. The runtime is an execution boundary for assigned tasks, not a new mission conductor. Do not create new base tables for configuration, tasks, or audit storage without a separate instruction.
3. Approve exact public HTTPS destination origins in the server composition, or select a managed provider. Origins cannot be added by a browser request. Internal/private endpoints, arbitrary ports, URL credentials, redirects, and local MCP processes are unsupported.
4. Grant the chosen credential specifically to this TraceGrid app through Teable's secure authorization card. The current app-token metadata endpoint was verified to return HTTP 200 and zero grants. Another user's integration or a grant to another app is insufficient. No provider account was invented or authorized during development.
5. For a managed provider, search its tools through the supported platform search, review their contracts and effects, and add only those verified entries to the server catalog. `check` materializes tools from that catalog and executes a reviewed, no-argument read probe. No arbitrary browser tool slug is accepted.
6. Run a real-provider smoke test only after these dependencies exist. That test is **pending**, not passed.

AxiomForge specifications are inputs to the existing agent/conductor workflow. Specification generation does not count as a tool invocation, source collection, or completed mission task. No AxiomForge production endpoint or credential was supplied, so no such integration is claimed. OPORD is outside this change.

## Durable repository contract

`lib/tracegrid/runtime/contracts.ts` defines the adapter boundary. A production implementation must provide all of the following before it is bound:

- Persist connections, connection revisions, discovered/registered tools, schema digests, agent grants, existing missions/assignments, tasks, invocations, evidence, and validation/QA handoffs.
- Use transactions or equivalent atomic operations. `reserveInvocation` must compare the complete authorization/configuration revision, revalidate current mission ownership and task/agent assignment, check enabled flags and the grant's connection revision/schema digest, and acquire a unique execution key for the stored task. Separate read-then-write requests are insufficient.
- Configuration changes must use compare-and-swap semantics. Tool registration and grant changes must validate the current connection revision inside the write transaction. Every change relevant to task authorization must change `TaskContext.revision`.
- Discovered tools removed by a server must become unavailable. Changed schemas and changed connection revisions must invalidate old grants. Disabling a tool or connection cannot leave its queued work authorized.
- `finishInvocation` must atomically commit the invocation result, final task outcome, evidence, and validation/QA handoff. Failed, blocked, and indeterminate outcomes must not produce successful evidence. Successful collection remains **pending validation**.
- `recordRejectedAttempt` must retain the denied attempt. For a task in the caller's authorized mission, record the blocked requirement for QA/QC; an unauthorized caller must not mutate another mission's task.
- `createHarmlessTestTask` must check the mission, assigned agent, and current grant atomically. The test enters the same executor as every other stored task.
- Preserve reservations across worker crashes. Reconcile an uncertain provider outcome before any operator-authorized retry; do not delete its execution key and repeat a possible write.
- Keep registry reads bounded and return persisted values. Apply appropriate read caching to ordinary display data; credential grants, task authorization, and dispatch checks must be fresh.

There is no production repository implementation in this base yet. The adapter contract and controlled tests do not imply durable production persistence is already operational.

## Execution behavior

The HTTP action accepts a stored task ID. Identity, mission, agent, connection, tool, schema, and arguments come from the verified server context and repository, not browser selections or a model's instructions. Any client-supplied argument change for an existing task is rejected by the command contract.

The executor validates scope and schema, atomically reserves the task, reloads permissions, and supplies a deadline-bound dispatch check to the transport. MCP repeats that check **after discovery and immediately before `tools/call`**. Revoking a grant while discovery is running prevents dispatch. An expired operation cannot start a late tool call.

A grant is bound to connection ID, connection revision, tool ID, and schema digest. Equal remote tool names on different servers are different identities. Reconfiguration or a changed contract requires a new grant.

Unknown or mutating effects require explicit administrator approval bound to the exact task, arguments, schema, mission, agent, connection, and connection revision. The existing durable task/conductor workflow must supply that approval; there is no browser flag that creates it. Harmless tests require a reviewed read-only tool and its actual agent grant.

Only successful provider responses create collection evidence. Each record carries mission/task/agent/connection/tool/invocation references, start/finish times, duration, sanitized errors/results, and the provider's request reference when one is supplied. Missing references are shown as unavailable, never invented. Failure and timeout details are routed to the durable blocked-requirement handoff. UI views never label this as validated evidence.

No automatic generation or tool retries occur. Duplicate requests for the same task reuse a completed record or return a running-task conflict. Timeout outcomes are indeterminate. If result persistence fails after an external call, the reservation remains and the response explicitly forbids blind retry.

## Transports and credentials

- **MCP:** official SDK, remote Streamable HTTP initialization, protocol/capability negotiation, paginated `tools/list` (20 pages / 500 tools / 1 MiB catalog), reviewed input contracts, current-contract revalidation, then `tools/call`. A plain HTTP 200 is not a handshake. `isError` is a failure. Descriptions and annotations are untrusted data and never authorize a read or write. Local stdio, legacy SSE, redirects, and interactive MCP OAuth are unsupported.
- **HTTPS JSON APIs:** explicitly registered fixed paths, methods, scalar query parameters, optional JSON bodies, and bounded object input schemas. Connection checks require a reviewed no-argument GET/HEAD probe. Generic API operations other than GET/HEAD require write or unknown classification and exact-task approval. Generic credentials use app-granted bearer tokens or bearer secrets; other provider-specific authentication belongs in its reviewed adapter.
- **Managed providers:** fresh app-grant verification and `callConnection`. Tokenless connections never enter `getConnectionToken`. Server catalog entries, not client tool slugs, select operations.
- **Token connections:** the shipped `getConnectionToken` helper exchanges the app's alias server-side. No user's integration token is copied into app code.
- **Secrets:** only aliases are configured; raw secrets are retrieved from this app's granted server environment after a fresh grant check. Teable system credential aliases are forbidden.

The shared transport requires an approved HTTPS origin, validates public addresses inside the actual connection's DNS lookup, forbids redirects and cross-origin credential forwarding, removes incoming cookies/authorization, limits response bodies to 2 MiB, and applies deadlines. Tokens and errors are redacted before persisted results or browser responses. Requests that cannot meet these requirements fail closed.

## Verification

Run `pnpm test:tracegrid` for AI and runtime regressions, or `pnpm test:runtime` for execution and protocol checks. The suite uses an actual controlled MCP HTTP server and a test-only repository. It covers negotiation, pagination, real `tools/call` responses, `isError`, changed schemas, exact-task approvals, missing credentials, disabled/revoked grants, revocation during discovery, expired dispatch, duplicate tasks, redaction, provenance, failed audit commits, destination restrictions, and Teable-credit model selection.

All 39 controlled tests passed. The production build, ESLint, whitespace checks, desktop/mobile authorization checks, all ten gated routes, animated-globe checks, and client credential-boundary checks passed. Admin and Agent Operations also render their blocked states without invented operational metrics.

No external provider account or live mission was used. The real-provider smoke test remains pending. Full-workspace TypeScript checking also reports the existing platform-owned `lib/credentials.ts:120` error (TS2559); that locked helper was left unchanged.
