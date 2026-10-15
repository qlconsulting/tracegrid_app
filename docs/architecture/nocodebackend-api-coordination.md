# TraceGrid API coordination database

Status: connected to the auth-enabled database `777726_tracegrid_1`. The previous database `777726_tracegrid` is no longer used. Every provider dispatch is coordinated through the new database. No provider limit is enabled yet, so calls are recorded but none are held back (see "Enabling a limit").

## Authorized connection

- Runtime: `Authorization: Bearer` from the granted `NOCODEBACKEND_API_KEY`. The auth-enabled database accepts that key; the previous database refuses it, which is what keeps the app disconnected from `777726_tracegrid`. `NCB_SECRET_KEY` is used only when the account key is absent. `TRACEGRID_NOCODEBACKEND_API_KEY` and `TRACEgrid_NCP_DATABASE_API_KEY` are not read. Never put a key in a URL, source file, database record, browser response, or report.
- Data API hosts: `https://data.tracegrid.ai` (default), `https://app.nocodebackend.com/api/data` and `https://openapi.nocodebackend.com` all resolve to the same server. `NCB_DATA_API_URL` may select one of them; any other host is refused so the secret cannot be sent elsewhere. `NCB_INSTANCE` defaults to `777726_tracegrid_1`.

## Provisioned database

`777726_tracegrid_1` is the owner's auth-enabled database (region `us`). It keeps NoCodeBackend's end-user tables (`ncba_user`, `ncba_account`, `ncba_session`, `ncba_verification`, `ncba_config`, `ncba_rls_config`). TraceGrid does not use those for sign-in. The same database now holds the coordination tables below, with the same unique keys as the previous database. The previous schema remains recorded in `docs/architecture/nocodebackend/777726_tracegrid-schema.json` and is not written to.

| Table | Purpose | Guarantees |
| --- | --- | --- |
| `api_jobs` | One row per provider dispatch | Unique `job_id` and `idempotency_key`; `state` limited to queued, leased, dispatched, succeeded, failed, uncertain, cancelled |
| `api_attempts` | Outcome of each dispatch | Unique `attempt_id`; `job_id` references `api_jobs.id` and is deleted with it; no credentials or provider responses |
| `provider_limits` | Account-specific execution controls | Unique `connection_id`; `enabled` defaults to 0 |
| `dispatch_leases` | Provider slot reservations | Unique `lease_id`, unique `job_id` (one holder per job), unique `(connection_id, slot)` (one holder per slot); `job_id` references `api_jobs.id` |

NoCodeBackend turned the two `job_id` columns into integer foreign keys to `api_jobs.id` on its own. The unique keys were added afterwards with `execute_sql`. Owner and workspace-session IDs are stored as SHA-256 digests.

## Document fingerprints

Every TraceGrid document is issued as a protected PDF, and its fingerprint is recorded here before the file is released (TraceGrid Report Standard, owner approval 2026-10-14; `lib/tracegrid/report-pdf.ts`). A document whose fingerprint cannot be recorded is not issued. The public `/verify` page reads the table by fingerprint. The table is created by the owner in the NoCodeBackend console, because the Data API cannot create tables; until it exists, no document is issued.

| Column | Type | Content |
| --- | --- | --- |
| `id` | integer, auto-increment | Row ID |
| `fingerprint` | string (64) | SHA-256 of the issued PDF, lowercase hex. Index it; make it unique if the console allows. |
| `document_id` | string | The document ID printed in the document (`TG-XXXX-XXXX-XXXX`) |
| `surface` | string | `mission-report`, `workspace-briefing`, `information-domain`, `intelligence-information-report`, `grid-media-review` or `writing-studio` |
| `signed` | integer | 1 when certified with the TraceGrid signing certificate, else 0 |
| `byte_length` | integer | Size of the issued PDF |
| `issued_at` | datetime | When it was issued (UTC) |
| `issued_by` | string (64) | SHA-256 digest of the issuing account, never the account itself |

No document content is stored. A `report_fingerprints` table created before `issued_by` was added needs that column added in the console; until it has every column above, TraceGrid issues nothing and says which columns it needs. When the registry cannot be reached, issuing fails with "Try again shortly" and a run retries once.

## Document issuing and delivery calls

Each of these is recorded in `api_jobs` before it is sent; a call that cannot be recorded is not sent, and the document or message it was for is not issued or sent.

| Provider ID | Operation | When |
| --- | --- | --- |
| `cloudflare-browser-run` | `report-pdf` | Each print, where Cloudflare Browser Run is configured (US Letter) |
| `customjs-api` | `report-pdf` | Each print where Browser Run is not configured (CustomJS, A4) |
| `report-signing-service` | `sign-in`, `credentials/info`, `credentials/authorize`, `signatures/signHash` | Remote signing (CSC API v1), when the signing service is configured |
| `report-timestamp-authority` | `timestamp` | An RFC 3161 timestamp for each signature, when a time-stamping authority is configured |
| `cloudflare-email-sending` | `report-email` | Each report email, one per recipient (Cloudflare Email Service) |

## Report deliveries

Reports TraceGrid emails when complete (owner request, 2026-10-15) are queued in the runtime journal table (`runtime_journal`) with the owner-scoped records the Writing Studio uses, under one queue key, as `iir-report-delivery-queue` (one entry per delivery), `iir-report-delivery-specs` (the request: the run's input, its owner and recipients), `iir-report-deliveries` (its state, one revision per change, so a unique head row admits one writer per change; it names the slot it holds under the owner-only daily cap, whose reservation itself is kept in the runtime state's `informationDomainRuns` as for a run in the page) and `iir-report-delivery-closures` (written once it is finished). `iir-report-delivery-sends` keeps each account's hourly count of report emails, keyed by a digest of the account. No report or PDF is stored: the PDF goes from the run straight to its email. The minute scheduler reads the newest 1,000 queue entries and closings at most, page by page, and opens only the deliveries still open.

## How TraceGrid uses it

`lib/tracegrid/runtime/dispatch-coordination.ts` wraps the shared runtime adapters in `lib/tracegrid/runtime/bootstrap.ts`, so mission agents (through the Mission Conductor) and the runtime service's direct executions and administrator tests are covered. The conductor model client and the mission-question client also record their calls before sending them; that wiring is the 2026-10-02 entry in `docs/governance/mission-specification-lock.md`. Intake source retrieval uses the native scraper and makes no provider call. The wrapper acts inside `beforeDispatch`, after every existing permission, containment and approval check has passed. Shared HTTP transport also records each outbound request, including discovery and administrator checks; standalone analyst and Grid news reads use the same call gate. A missing coordinator refuses execution and connection tests. Platform-managed provider dispatch is disabled in the runtime.

1. The engine passes each invocation's mission, task, agent and owner with its deadline (`ExecutionPermit.dispatch`).
2. At dispatch, TraceGrid records an `api_jobs` row keyed by the invocation.
3. If the connection has an enabled `provider_limits` row, TraceGrid claims one of its `max_in_flight` slots with a single insert into `dispatch_leases`. The database's unique keys decide the claim, so two workers can never hold the same slot or the same job. When every slot is taken it retries with short backoff and sends no request if the wait would cut into the call's own time; the task fails with `task_busy` and a message saying nothing was sent.
4. After the call it records one `api_attempts` row, sets the job's final state and deletes the lease by row ID. A timeout is recorded as `uncertain`, never retried.
5. After an HTTP 429, the slot stays occupied until the connection's `cooldown_seconds` ends, and `retry_after_at` records when.
6. Leases expire after 120 seconds. An expired lease is removed by its row ID, which can only ever match that one lease. Expiry frees the slot; it never re-dispatches the job, because TraceGrid's durable store remains authoritative for task reservation, approvals and results.

If the database is unreachable or refuses the key, the provider request is not sent. Coordination pauses for 60 seconds on that server instance, and each later call is refused until the database records it.

Administrators can confirm the mapping in the runtime readiness response (`GET /api/runtime`). `dispatchCoordination.reachable: true` means the granted key opened the database, and `enabledLimits` counts the enabled `provider_limits` rows.

The Data API caches list reads per URL for one to three seconds and writes do not clear that cache. Correctness therefore never rests on a read: the unique keys arbitrate every claim, and the few reads TraceGrid makes add a no-op filter that makes the URL unique. Single-row creates only report a generic error, so claims use the bulk route, whose errors name the refusing key.

## Enabling a limit

Add a row to `provider_limits` in the NoCodeBackend dashboard: the TraceGrid connection ID, `max_in_flight`, optional `cooldown_seconds`, `enabled` = 1, and in `limit_source` the account or provider contract the limit came from. TraceGrid reads limits once a minute per server instance. Do not infer a universal concurrency limit. A connection without an enabled row is recorded but never held back.

## Dispatch requirements

1. Require the currently accepted mission task, current workspace ownership, exact arguments/schema, connection revision, grant, and any required approval before queue insertion.
2. Claim a job and reserve a provider slot atomically. A database must demonstrate transactions or equivalent conditional-write and uniqueness guarantees before it becomes the authoritative dispatch queue. Plain read-then-write REST requests are insufficient.
3. Independent eligible providers may run in parallel within global and provider-specific limits. Dependent tasks wait for their inputs. Account tools remain administrator-only and are never mission worker capabilities.
4. Recheck cancellation, revocation, containment, session/mission ownership and approval immediately before dispatch.
5. Record one attempt and release its reservation. Respect provider `Retry-After` responses. Do not automatically repeat paid or write operations whose outcome is uncertain; reconcile their provider request reference first.
6. Expired leases do not prove an external request failed. A worker crash after dispatch must produce an uncertain outcome, not another charge.
7. Store only necessary coordination metadata. Keep secrets in the existing server-side credential system and source evidence under existing access/provenance rules.

A database can reduce coordination contention and preserve queued work. It cannot remove network bandwidth limits, provider quotas, plan limits, or shared-host resource limits. Adding this database alone must not be presented as enabling unlimited simultaneous API calls.

## Verification

`pnpm ncb:verify` runs the real client and coordinator against the live database on throwaway connection IDs, sends no provider request, and deletes everything it created. Run on 2026-10-01 against `777726_tracegrid_1` through `data.tracegrid.ai`: 12 calls from 3 workers stayed at 2 in flight, 30 claims on one job admitted 1, a single unreleased slot refused 11 calls without sending them, an expired lease was reclaimed, a cooldown held the next call, 12 ungated calls were recorded, and cleanup left 0 rows. The same checks on 2026-09-30 used the previous database:

| Check | Result |
| --- | --- |
| 12 calls from 3 workers on a connection limited to 2 | Peak in flight exactly 2; all 12 succeeded |
| 30 simultaneous claims on one job | 1 admitted, 29 refused by `uq_dispatch_leases_job` |
| 12 tasks on one slot that is never released | 1 held it; 11 failed with `task_busy` and sent nothing |
| Expired lease left by a crashed worker | Reclaimed |
| Call during a 20-second rate-limit cooldown | Held back |
| 12 calls on a connection with no limit | All recorded; median 134 ms added before the call and 205 ms after |
| Cleanup | 0 verification rows left |

Earlier probes confirmed: duplicate idempotency keys, invalid states, unknown jobs and a second lease for the same job are refused; a second slot on the same connection is accepted, so the slot key is composite; requests without the key get 401.

## Standing storage and API-call rule

Quintin's instruction of 2026-10-02 applies to every change. NoCodeBackend instance `777726_tracegrid_1` at `https://data.tracegrid.ai` records every outbound provider, analyst, intelligence-model and credential API call in `api_jobs` before dispatch. A call that cannot be recorded is not sent. Do not dispatch those calls through Teable or log them in Teable tables.

Workspace, registry and dashboard journal traffic belongs to NoCodeBackend `runtime_journal`. There is no Teable journal override or fallback, including on missing configuration, a missing table, or Teable HTTP 429. The one-time legacy journal copy is the only permitted Teable journal read path.

Live interface polling queries the NoCodeBackend `runtime_journal` only. Tool maps, Country PMESII-PT, and learning outcomes are not on that live path. The tool map and Country PMESII-PT are paced baseline reads: the session dictionary loads them once, and later journal checks join them from memory. Learning outcomes are post-mission logs. They wait in NoCodeBackend, and the minute drain, which the Cloudflare Worker's trigger sends to `/api/teable-budget`, writes them under the shared budget. `lib/request.ts` and the native storage reader share one bucket of 8 Teable calls per second. A rejected Teable write must not be retried. Live telemetry is not appended with `createRuntimeRecord`; that function accepts only `verification-` rows. Teable still holds Users sign-in, command sources, combatant media, doctrinal publication references, and agent contracts as cached context. The mission repository is not written from a finished run. A mission does not read other missions' repository rows: planning and GRIDLOCK routing use only the mission at hand.

The Doctrinal Reference Directory is a cached static baseline, one official document per country code. The session dictionary loads it once, with the tool map and Country PMESII-PT, and the browser keeps it in `doctrinalMap[countryCode]`. The two-second journal check reads that map from memory. It does not call Teable, and it does not read `Operational Contradictions`. Official documentation is isolated from active runtime information: journal rows, task state, and evidence stay in NoCodeBackend.

No signed-in action, form, or mission output writes a Teable baseline table. Agent findings that disagree with the cached Country PMESII-PT baseline, a general dictionary value, or a newer official document are staged for the Teable table `Operational Contradictions` with review status `Pending Review`. Staging is silent and returns at once: the row waits in the NoCodeBackend queue, and the minute drain appends it, usually within a minute. A row the drain cannot write stays queued for the next minute. A newer official document names `Doctrinal Reference Directory` as the target. The live mission keeps using the cached baseline, including the document already stored for that country code. The staging table records the mission or run identifier and an ISO 8601 `Date and Time`. The exception criterion, the tenant and organization ids, and the hash of the tenant, that identifier and the document reference version stay on the app's in-memory staging record; the live table has no columns for them. The owner review grid sorts `Date and Time` descending and colors `Pending Review` red. A runtime journal write that NoCodeBackend rejects as unavailable is replayed in memory for up to 20 seconds after its response and then dropped; nothing is kept on disk, because a Cloudflare Worker's `/tmp` lasts only for one request. When post-mission learning runs, it reads `Pending Review` rows for that tenant and mission and stores one method note. The note counts those rows and names their criteria. It omits baseline text and proposed values. That review does not update the tool map, Country PMESII-PT, combatant media, command sources, or the Doctrinal Reference Directory. Learning rows store the method outcome and omit the user-supplied result text. The production migration for this split is described in `ENTERPRISE_SCALING_BLUEPRINT.md` and is not deployed by this rule.

Leave the Axiom Forge optimize formula, locked governance files and `lib/tracegrid/runtime/durable-store.ts` unchanged.

**Existing protected conflict:** the intake-ingestion lock still requires Teable's native scraper. This standing instruction does not authorize editing that protected implementation. It was left unchanged; full compliance must not be claimed until the native-scraper conflict has a separately authorized resolution. Current learning already defers mission outcomes until the mission ends; that protected behavior is preserved.

## Runtime journal

`lib/tracegrid/runtime/durable-store.ts` is unchanged. Sign-in still reads the Teable Users table. The operational intelligence and learning stores listed above stay on Teable. `TRACEGRID_JOURNAL_STORE=teable` no longer selects a different journal backend.

The Data API cannot create tables. Until `runtime_journal` exists in `777726_tracegrid_1`, workspace, registry, and dashboard journal requests fail closed with "NoCodeBackend journal storage is not available. Previously saved data was not read or deleted." They do not fall through into Teable.

Create `runtime_journal` in the NoCodeBackend UI with these columns. String columns are 255 characters. `record_key` is unique.

| Column | Type | Notes |
| --- | --- | --- |
| `record_key` | string | Part 0 uses the commit key. Later parts use `commitKey#index`. |
| `group_key` | string | The commit key on every part. |
| `revision` | integer | Journal revision. |
| `operation` | string | Commit operation. |
| `entity_key` | string | Entity or invocation key. |
| `part_index` | integer | Zero-based piece index. |
| `part_count` | integer | Number of pieces in the commit. |
| `state_part` | string | At most 240 characters of the stored cell. |
| `record_kind` | string | `runtime` for `runtime:` keys, `record` for other part-0 keys, `part` for later pieces. |

The first empty journal head copies intact Teable runtime rows once, including the verified parts of a chunked snapshot before publishing its head. Durable start/completion receipts in NoCodeBackend let an interrupted copy resume and prevent an empty completed copy from running again after a restart. Workspace, registry and dashboard journal traffic then stays on NoCodeBackend.

Outbound provider, analyst, intelligence-model, and credential API calls are recorded in `api_jobs` before they are sent. A call that NoCodeBackend does not record is not sent.

## Open items

- Populate `provider_limits` from verified account or provider contracts, connection by connection.
- Retry-After values are not yet read from provider responses; the configured cooldown applies instead.
- Create `runtime_journal` in the NoCodeBackend UI. The live dashboard keeps the unavailable message until that table exists.

References: `https://app.nocodebackend.com/help/en/mcp-api-token`, `https://docs.nocodebackend.com/`.
