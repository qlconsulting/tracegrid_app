# TraceGrid API coordination database

Status: provisioning blocked on delivery of the existing app-granted secret to the runtime. No database has been created or migrated by this work.

## Authorized connection

- User-supplied MCP endpoint: `https://app.nocodebackend.com/api/mcp/sse`.
- Authentication: `Authorization: Bearer` using the existing `NOCODEBACKEND_API_KEY` app grant. Never put its value in a URL, source file, database record, browser response, or report.
- The grant exists and its metadata does not mark it missing. The running workspace has no environment value under this alias. Do not request another key or grant.
- The supplied SSE endpoint opens a stream; MCP initialization without the credential returns HTTP 401. No authenticated tool catalog or provisioning operation has been available yet.
- Official older help describes a different host and read-only tools. Use the user's supplied endpoint and its authenticated live tool schemas to establish current capabilities before provisioning.

## Intended database

Name: `TraceGrid`. First inspect the account for an existing database with this purpose; reuse it where compatible. Do not drop, replace, or migrate existing application data.

| Table | Purpose | Essential fields and guarantees |
| --- | --- | --- |
| `api_jobs` | Durable dispatch queue | ID, mission ID, task ID, owner ID, workspace-session ID, provider ID, connection revision, tool/schema digest, approval reference, unique idempotency key, state, priority, next eligible time, lease owner/expiry, created/updated times, opaque result reference |
| `api_attempts` | Reconciliation and diagnostics | Attempt ID, job ID, start/end times, outcome, HTTP status, provider request reference, sanitized failure code, retry-after time; no credentials or raw private responses |
| `provider_limits` | Account-specific execution controls | Provider/connection ID, verified maximum in flight, request budget/window when documented, cooldown, enabled flag, configuration revision |
| `dispatch_leases` | Atomic concurrency reservations | Lease ID, provider/connection ID, job ID, worker ID, expiry; unique reservation constraints |

Do not infer a universal concurrency limit. Populate provider limits from verified account/service contracts. Unverified providers remain disabled for parallel scheduling until a safe limit is configured.

## Dispatch requirements

1. Require the currently accepted mission task, current workspace ownership, exact arguments/schema, connection revision, grant, and any required approval before queue insertion.
2. Claim a job and reserve a provider slot atomically. A database must demonstrate transactions or equivalent conditional-write and uniqueness guarantees before it becomes the authoritative dispatch queue. Plain read-then-write REST requests are insufficient.
3. Independent eligible providers may run in parallel within global and provider-specific limits. Dependent tasks wait for their inputs. Account tools remain administrator-only and are never mission worker capabilities.
4. Recheck cancellation, revocation, containment, session/mission ownership and approval immediately before dispatch.
5. Record one attempt and release its reservation. Respect provider `Retry-After` responses. Do not automatically repeat paid or write operations whose outcome is uncertain; reconcile their provider request reference first.
6. Expired leases do not prove an external request failed. A worker crash after dispatch must produce an uncertain outcome, not another charge.
7. Store only necessary coordination metadata. Keep secrets in the existing server-side credential system and source evidence under existing access/provenance rules.

A database can reduce coordination contention and preserve queued work. It cannot remove network bandwidth limits, provider quotas, plan limits, or shared-host resource limits. Adding this database alone must not be presented as enabling unlimited simultaneous API calls.

## Verification required before activation

- Authenticated discovery and exact provisioning schema review.
- Database identity, region, plan limits and access boundaries verified.
- Isolated create/read/update verification using a clearly named test record; no customer-data migration.
- Concurrent claim tests proving one dispatcher per job and provider slot limits.
- Cancellation, revocation, duplicate submissions, crashed-worker and uncertain-outcome checks.
- Bounded load test against controlled operations, without paid provider collection.

References: `https://app.nocodebackend.com/help/en/mcp-api-token`, `https://docs.nocodebackend.com/`. These public pages do not establish current atomic-write support or reliable account-specific concurrency limits.
