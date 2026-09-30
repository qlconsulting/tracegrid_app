# TraceGrid API coordination database

Status: provisioned and mapped. The NoCodeBackend database `777726_tracegrid` exists, its constraints passed live verification, and every provider dispatch in TraceGrid is coordinated through it. No provider limit is enabled yet, so calls are recorded but none are held back (see "Enabling a limit").

## Authorized connection

- Provisioning: the user-supplied MCP endpoint `https://app.nocodebackend.com/api/mcp/sse`, authenticated with `Authorization: Bearer` from the `NOCODEBACKEND_API_KEY` grant. That account key manages databases; the Data API refuses it (`Invalid secret_key`), so the runtime never uses it.
- Runtime: the database's own secret key, sent only as `Authorization: Bearer` to the Data API. TraceGrid reads it from the Teable grant `TRACEGRID_NOCODEBACKEND_API_KEY`, then `NCB_SECRET_KEY`, then the Cursor workspace secret `TRACEgrid_NCP_DATABASE_API_KEY`. Never put either value in a URL, source file, database record, browser response, or report.
- Data API hosts: `https://data.tracegrid.ai` (default), `https://app.nocodebackend.com/api/data` and `https://openapi.nocodebackend.com` all resolve to the same server. `NCB_DATA_API_URL` may select one of them; any other host is refused so the secret cannot be sent elsewhere. `NCB_INSTANCE` defaults to `777726_tracegrid`.

## Provisioned database

`777726_tracegrid` was created with the MCP `create_database` tool: region `us`, end-user authentication disabled (server-to-server only), MariaDB 10.6 in strict mode on UTC. The full schema with every key is in `docs/architecture/nocodebackend/777726_tracegrid-schema.json`.

| Table | Purpose | Guarantees |
| --- | --- | --- |
| `api_jobs` | One row per provider dispatch | Unique `job_id` and `idempotency_key`; `state` limited to queued, leased, dispatched, succeeded, failed, uncertain, cancelled |
| `api_attempts` | Outcome of each dispatch | Unique `attempt_id`; `job_id` references `api_jobs.id` and is deleted with it; no credentials or provider responses |
| `provider_limits` | Account-specific execution controls | Unique `connection_id`; `enabled` defaults to 0 |
| `dispatch_leases` | Provider slot reservations | Unique `lease_id`, unique `job_id` (one holder per job), unique `(connection_id, slot)` (one holder per slot); `job_id` references `api_jobs.id` |

NoCodeBackend turned the two `job_id` columns into integer foreign keys to `api_jobs.id` on its own. The unique keys were added afterwards with `execute_sql`. Owner and workspace-session IDs are stored as SHA-256 digests.

## How TraceGrid uses it

`lib/tracegrid/runtime/dispatch-coordination.ts` wraps the shared runtime adapters in `lib/tracegrid/runtime/bootstrap.ts`, so mission agents (through the Mission Conductor) and the runtime service's direct executions and administrator tests are all covered without changing a locked file. Intake source retrieval uses the native scraper and makes no provider call. The wrapper acts inside `beforeDispatch`, after every existing permission, containment and approval check has passed.

1. The engine passes each invocation's mission, task, agent and owner with its deadline (`ExecutionPermit.dispatch`).
2. At dispatch, TraceGrid records an `api_jobs` row keyed by the invocation.
3. If the connection has an enabled `provider_limits` row, TraceGrid claims one of its `max_in_flight` slots with a single insert into `dispatch_leases`. The database's unique keys decide the claim, so two workers can never hold the same slot or the same job. When every slot is taken it retries with short backoff and sends no request if the wait would cut into the call's own time; the task fails with `task_busy` and a message saying nothing was sent.
4. After the call it records one `api_attempts` row, sets the job's final state and deletes the lease by row ID. A timeout is recorded as `uncertain`, never retried.
5. After an HTTP 429, the slot stays occupied until the connection's `cooldown_seconds` ends, and `retry_after_at` records when.
6. Leases expire after 120 seconds. An expired lease is removed by its row ID, which can only ever match that one lease. Expiry frees the slot; it never re-dispatches the job, because TraceGrid's durable store remains authoritative for task reservation, approvals and results.

If the database is unreachable or refuses the key, the call proceeds exactly as it did before coordination existed, and coordination pauses for 60 seconds on that server instance.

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

`pnpm ncb:verify` runs the real client and coordinator against the live database on throwaway connection IDs, sends no provider request, and deletes everything it created. Run on 2026-09-30 through `data.tracegrid.ai`:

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

## Open items

- Populate `provider_limits` from verified account or provider contracts, connection by connection.
- Retry-After values are not yet read from provider responses; the configured cooldown applies instead.
- The runtime journal, which every mission step writes to Teable, stays in Teable. Moving it would change `lib/tracegrid/runtime/durable-store.ts`, which is under the intake-ingestion lock and needs Quintin's written approval.

References: `https://app.nocodebackend.com/help/en/mcp-api-token`, `https://docs.nocodebackend.com/`.
