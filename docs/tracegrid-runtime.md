# TraceGrid execution runtime

## Current operating status

Native Teable email-OTP login and durable runtime storage are connected. The authorized administrator email is **quintin@tracegrid.ai**. The existing Users record was updated in place, preserving its ID and mission ownership. Google, Teable, email, and developer-preview sign-in can open a session only for an enabled TraceGrid Users row whose record ID matches the session. Role `User` identifies a customer. Role `Administrator` is honored only for an email in the chosen administrator list. A Google account that is not listed does not receive a session. A customer sees only the missions, evidence, drafts, and workspace history that belong to that customer's own account; configuration and the Admin page stay with the administrator. Native OTP and logout remain integrated with the platform scaffold, with the explicitly requested development-preview extension below.

The reference logo, animated globe, authorization composition, and violet/charcoal palette remain installed. Sample connections, intelligence, metrics and run histories have been removed. Screens show stored data or empty states. Integrations keeps shared connections above per-agent configuration and Success/Failure tables; see `agent-learning.md`.

Teable AI is enabled and selects only `isInstance: true` system models, charging Teable credits. Live metadata confirms GPT 5.6 Terra. Verification did not send an email, run billable generation, or contact an external provider.

Live provider discovery and account checks are documented in [supplied provider integrations](supplied-provider-integrations.md), with the separate Notte browser lifecycle check in [agent skills](agent-skills.md). Provider connectivity does not establish mission execution. No operational results are invented.

## Developer preview access

The login page includes **Developer bypass** when running the managed `next dev` preview. It enters the same enabled Administrator account without sending an email code. The server requires `NODE_ENV === "development"` when issuing and reading a preview session; production builds omit the button and reject preview cookies and direct bypass requests. Request headers, URLs, browser state, and environment labels such as `preview` cannot enable it.

Preview cookies are HMAC-signed with app/base/purpose binding, expire after one hour, and are Secure and HTTP-only. They use a distinct two-part format that cannot pass as a native session JWT. Embedded previews use a separately named partitioned cookie; native logout clears both preview variants with matching attributes. Existing user-enabled/Administrator checks, tool grants, destination restrictions, and execution audits still apply.

API handlers share identity verification within each request to avoid duplicate native SQL calls. Separate and concurrent requests each verify identity afresh; there is no process-wide identity cache. This prevents the duplicate permission lookups observed during preview testing from exhausting the native API rate limit.

## Sign-in workspaces

Every fresh sign-in opens an empty workspace and lands on the dashboard without reopening a prior mission URL. The **Current session** view shows no historical mission by default. Users explicitly select a saved mission in **Viewing**, Admin → Mission history, or the Reports selector.

The durable journal retains a separate `sessionWorkspaces` entry for each sign-in that saves work. Reads of a new session return the initial empty workspace without writing or resetting storage. The pre-session workspace remains intact for older records; all shared missions, evidence, reservations and configuration remain in the same CAS journal. A saved mission records its workspace session, and explicit history commands execute within that original workspace. Closing an older mission therefore cannot reset the current session’s draft. Each session keeps its own revision checks, and concurrent saves still use the shared journal’s CAS mechanism.

A random HTTP-only nonce rotates after each successful native or developer sign-in, even if token issuance happens within the same second. The workspace key binds that nonce to the authenticated token. Reloads within the same login retain the saved draft, while local recovery copies are keyed to that login and are not offered automatically after a new sign-in. See [fresh-session verification](verification/2026-09-26-session-workspaces.md).

## Native storage

The user authorized the following two tables in this app's base:

- **TraceGrid Users** (`tblPmw8lH6I0avPJ8uX`): unique required Email, Name, Role, and Enabled. Role `User` identifies a customer. Role `Administrator` applies only to an email the owner has chosen. One enabled Administrator exists for the exact authorized email.
- **TraceGrid Runtime** (`tblxoLPeQMQt0CYUwoF`): unique required Commit Key, Revision, Operation, State, Committed At, and Entity Key. Production commit keys are `runtime:<version>`.

`durable-store.ts` implements `RuntimeStore` using immutable versioned commits. Inserting the next unique version key provides database-enforced compare-and-swap across app instances. Conflicting mutations reload the latest state and reapply their configuration change; provider calls never run inside that retry loop. Failed writes cannot become successful process-local saves.

Snapshots that fit retain the legacy `gz:` cell representation. The compatible reader also supports `chunks-v1:` manifests: compressed parts of at most 240,000 characters are stored under `runtime-part:<commitId>:<revision>:<index>`, verified by length and SHA-256, and read back before publishing the `runtime:<version>` manifest. Parts and rollout metadata are excluded from head/completion queries. A manifest binds its commit ID, revision, ordered part digests and whole payload digest. Missing, duplicate, corrupted or mismatched parts fail closed. Decoded snapshots remain bounded to 12 MiB. Orphan parts never become a visible commit, and CAS retries use revision-specific keys.

**Rollout:** large writes stay disabled unless the unique key `journal-format:chunks-v1` exists with State exactly `reader-v1-enabled`. Publish the compatible reader to every app deployment sharing this journal before creating that marker. Do not enable the marker while an older published reader is active. Existing snapshots are not rewritten or deleted. Once large snapshots exist, rollback must retain this reader; reverting to a legacy-only release cannot read them.

**Change records:** with the change-record marker enabled, a commit saves only what changed. Its `runtime:<version>` row holds a `delta-v1:` record: the set, delete and array-splice edits from a verified base commit, the base's revision and commit ID, the chain depth, the commit's completion or rejection, and the SHA-256 of the resulting state JSON. Replay reproduces the saved JSON text exactly, key order included. The writer replays its own record before saving and saves a full snapshot whenever it cannot. A full snapshot follows at most 24 change records, and a change over 60,000 characters, or a chain over 240,000, is also saved as a snapshot, so a cold reader finds the whole chain in its normal 25-row head query plus one snapshot read. Missing, tampered or mismatched records fail closed. Evidence history reads completions directly from change records without replaying state. CAS is unchanged: every commit, snapshot or change record, still inserts the unique `runtime:<version>` key.

Each app instance keeps the newest commit it has verified. Rows are immutable, so a head read fetches only rows at or after that revision and opens no snapshot parts when nothing has changed. A fresh reader still verifies every part and record it loads.

**Change-record rollout:** change records stay disabled unless the unique key `journal-format:delta-v1` exists with State exactly `reader-v1-enabled`; writers re-check it at most once a minute. Publish this reader to every app deployment sharing this journal, including the Teable-hosted app, before creating that marker. Deleting the marker returns writers to full snapshots within a minute. Once change records exist, rollback must retain this reader; an older release cannot open them.

The latest snapshot contains connections and revisions, tools and schema digests, grants, the retained agent roster, missions, assignments, tasks, invocation metadata, approved origins, and workspace/configuration data. Optional conductor records also persist caller ownership, request/body idempotency, original intake, stage diagnostics, per-run definitions, reviewed results and interruption deadlines. TraceGrid owns this durable mission history. Completion commits atomically include the final task status, invocation result, evidence, and QA handoff. Later snapshots retain invocation metadata without repeatedly copying full results. Registry completion reads are bounded to the latest 100 records.

The committed reservation survives process restarts. Another instance returns a running-task conflict or reuses the completed record, without repeating its provider call. A crash or ambiguous outcome remains reserved for reconciliation; no automatic retry or deletion of the execution key occurs. Rejected attempts are audited separately, with blocked-requirement handoffs for tasks in the caller's authorized mission.

Drafts save explicitly through Save Draft. Generated plans and briefings await their storage commit. Saving a plan creates an authorized mission and assigns the retained agent roster. Agent RAG/context, specifications, prompts, documentation, skills, and bounded text attachments have explicit save controls. Unsaved form edits are temporary UI state; browser localStorage does not authorize or persist the workspace.

Storage access is server-side and uses the app's existing credentials. `native-data.ts` narrowly requests `Accept-Encoding: identity` because the managed transport can otherwise return compressed data without encoding metadata. The shipped request helper has no custom-header option, so this adapter uses its `getConfig()` credentials without modifying platform libraries. Production reads and writes pass through authenticated server actions. Display requests are shared by the runtime registry provider; authorization and dispatch checks remain fresh. Browser mutations, including credit-spending requests, require same-origin Fetch Metadata; sibling app origins on the same site are rejected.

## Connecting an external provider

1. For **MCP**, select Add connection and enter only **Server URL** and **Access token**, then **Save and connect**. The app derives the name from the hostname, approves the public HTTPS destination under the administrator's identity, encrypts the token, and checks initialization and tool discovery. The form accepts either the token alone or a `Bearer` prefix. A failed check leaves the settings saved and displays the actual error; it does not claim a connected state.
2. For **HTTPS APIs or managed providers**, retain the Teable app-grant flow and credential alias. Approve API destinations and register the API's exact paths, methods, input schemas, effects, and harmless probe. Managed providers require reviewed actual platform tools in the server catalog; arbitrary browser tool slugs are never accepted.
3. Review discovered MCP contracts, grant the exact tool/schema/revision to the assigned agent, and deliberately run the harmless test in an authorized mission. Saving and discovering a connection do not grant tools to agents or execute collection tasks.
4. To replace an MCP token, open Configure Connection, enter the new token and Save and connect. A blank token preserves a saved token only for the exact same URL. Changing the URL requires a new token. Connection changes invalidate earlier tool revisions and grants, so review and grant the current tools again.

Specifications and saved skills do not themselves grant access, dispatch collection, or count as execution. After assigned agents have executed, both learning tables are reviewed before validation and later Mission Conductor AI generation. Intake, including source recovery, mission launch, planning, plan review, specification and tool execution reference no learning; see `agent-learning.md`. Briefings require recorded mission evidence. The Mission Conductor generates and applies AxiomForge agent-mode system/doctrine/spec per selected agent without overwriting defaults. OPORD remains outside this change.

## Provider secrets

Key-backed providers read TraceGrid secrets granted to this app in Teable. Grant each secret under the alias listed in [supplied provider integrations](supplied-provider-integrations.md); a newly granted secret may require a managed Preview restart before its server environment receives it. Admin → Integrations → **Sync granted connections** reads only the names of the granted secrets and adds the supplied connections that use them. It never reads or returns a value. Testing a connection confirms the grant and the provider's own authentication.

## Execution behavior

The execution action accepts a stored task ID. Identity, mission, agent, connection, tool, schema, and arguments come from the verified server context and repository. Client argument changes for an existing task are rejected.

The executor validates scope and schema, atomically reserves the task, reloads permissions, and supplies a deadline-bound dispatch check to the transport. MCP repeats that check after discovery and immediately before `tools/call`. Revoking a grant during discovery prevents dispatch. An expired operation cannot start a late call.

Task authorization revisions hash the mission, assignment, task, connection, tool, and grant context. Unrelated saves do not invalidate a task, while relevant permission/configuration changes do. Grants bind connection ID, connection revision, tool ID, and schema digest; identical remote names on separate servers are separate identities.

Unknown or mutating effects require administrator approval bound to the exact task, arguments, schema, mission, agent, connection, and connection revision. The task/conductor workflow must supply that approval; no browser boolean creates it. Harmless tests require a reviewed read-only tool and its actual grant.

Only successful provider responses create collection evidence. Records carry mission/task/agent/connection/tool/invocation references, timings, sanitized errors/results, and provider request references when supplied. Missing references stay unavailable. Successful collection remains pending validation; failures and timeouts enter blocked-requirement QA handoffs.

Generation and tool execution do not retry automatically. Timeout outcomes are indeterminate. If result persistence fails after an external call, its reservation remains and the response forbids blind retry.

## Transports and credentials

- **MCP:** official SDK, remote Streamable HTTP initialization, protocol/capability negotiation, paginated `tools/list` (20 pages / 500 tools / 1 MiB per server catalog), reviewed input contracts, current-contract revalidation, then `tools/call`. HTTP 200 alone is not a handshake. `isError` remains a failure. Descriptions/annotations cannot authorize operations. Local stdio, legacy SSE, redirects, and interactive MCP OAuth are unsupported.
- **HTTPS JSON APIs:** registered fixed paths, methods, scalar query parameters, optional JSON bodies, and bounded object input schemas. Connection checks require a reviewed no-argument GET/HEAD probe. Other generic methods require write/unknown classification and exact-task approval. Provider-specific authentication belongs in its reviewed adapter.
- **Managed providers:** fresh app-grant verification and `callConnection`; tokenless connections never enter `getConnectionToken`. Only reviewed server catalog entries select operations.
- **MCP OAuth access tokens:** all MCP connections require the two-field setup. Tokens are sent only as an `Authorization: Bearer` header by the server-side transport. Tokens persist as AES-256-GCM ciphertext in the native journal, with a random nonce and authenticated binding to the connection ID and exact server URL. The app-bound `MCP_TOKEN_VAULT_KEY` secret stays outside the journal and is forbidden as a configurable provider alias. Keep this key available across deployments to read saved tokens. After a new grant, restart the managed Preview if its running environment has not received the binding; token saves fail closed while the key is unavailable. Registry and save responses omit ciphertext and plaintext; password fields never load saved tokens and clear after use. Historical journal commits retain encrypted previous versions; deleting a connection removes it from active runtime access.
- **OAuth lifecycle:** this is provider-issued access-token mode, with no authorization-code redirect, dynamic client registration, refresh-token exchange, or automatic refresh. On expiry or insufficient scopes, the connection reports Authentication required and asks for a replacement token. Legacy unauthenticated or alias-based MCP configurations must be updated before discovery or execution.
- **API token connections:** the shipped `getConnectionToken` helper exchanges the app's granted alias server-side.
- **API secrets:** aliases only in configuration; values come from this app's granted server environment after a fresh grant check. Teable system and MCP encryption-key aliases are forbidden.

The Conductor's aggregate capability inventory contains all registered tools across those bounded server catalogs. The 500-tool discovery limit does not truncate the combined inventory or block intake when another provider is connected. Readiness still checks enabled agents, healthy connections, current tool revisions and assignment permissions.

Public-page recovery checks the selected provider's approved HTTPS origin before task reservation and again at dispatch. The reviewed proxy-capable rtrvr schema uses exact single-page arguments with `settings.proxyConfig.mode: 'none'`; saved account proxy configuration, custom routes, credentials, authenticated sessions and additional URLs cannot enter that read. Source recovery is part of intake: it reads no learning and is not blocked by recorded failures, and its outcome waits until after agent execution. Its methodology still lists the reviewed specialist and Conductor failure keys it addresses.

The shared transport requires an approved HTTPS origin, verifies public addresses during the actual connection's DNS lookup, forbids redirects/cross-origin credential forwarding, removes incoming cookies/authorization, bounds responses to 2 MiB, and enforces deadlines. Credential echoes and errors are redacted before persistence and browser responses.

## Verification

- `pnpm test:tracegrid`: 130 passing controlled AI, runtime, MCP, persistence, skills, conductor, preview-authentication, and request-isolation tests. Conductor checks include scoped storage/learning, owned read-only status, replay conflicts, per-run definitions, actual provenance, QA gating and interruptions. OAuth checks cover authenticated initialize/discovery/calls, 401/403 failures, encrypted persistence, token replacement, URL changes, tamper rejection, protected key aliases, and omission of credentials from browser responses. These cover real protocol exchanges with an isolated MCP test server, permission changes, duplicate claims, exact-task approvals, cancellation, redaction, atomic completion, cross-instance persistence, concurrent changes, failed writes, destination checks, and credit-only model selection.
- `pnpm test:storage-live`: passed against the actual runtime table with isolated keys. Confirmed saves across independent instances, one controlled execution, zero duplicate calls, atomic evidence/handoff, and cleanup. No external provider requests occur.
- MCP browser checks confirmed exactly two input fields, required and masked access tokens, save/discovery sequencing, replacement and failure states, cleared password fields, and no mobile overflow. Browser-only fixture responses did not add sample connections or contact providers.
- Production build, ESLint, and whitespace checks passed. Browser checks confirmed the corrected readonly email, enabled native OTP button, animated globe, desktop/mobile layout, ten protected routes, four protected API reads, and two protected writes. No browser runtime errors occurred.
- Developer entry, authenticated workspace/registry reads, reload, and native logout passed in both standalone and embedded browser previews. Tests verify expiry, tamper rejection, account/app/base binding, fresh identity checks across requests, and production rejection. The production login artifact contains the corrected email and no bypass button. OTP delivery still requires the account owner's code; no email, external-provider execution, or billable generation was performed.
- The platform build skips type validation. Full-workspace TypeScript checking still reports generated-platform issues in `lib/credentials.ts`, `lib/auth.ts`, and the unused Google/Teable callback routes. These pre-existing generated type issues remain; the preview extension and request-scope implementation add no type errors.

Live mission execution still requires explicitly configured agent grants; connected providers alone do not satisfy that requirement.
