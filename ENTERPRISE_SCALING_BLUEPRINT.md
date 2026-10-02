# Enterprise scaling blueprint

This file records the production migration for TraceGrid. It does not provision Cloudflare, PostgreSQL, TimescaleDB, Redis, or any other external service. The proof of concept remains Netlify + NoCodeBackend + Teable until that infrastructure is approved and deployed separately.

The routing hierarchy is a hard system rule. Raw telemetry, exceptions, and evidence stay on the information store. Contextual baselines stay on Teable and are read into an immutable session dictionary. A mission never writes those baselines. Disagreements are appended to `Operational Contradictions` for manual review. Nothing in this blueprint authorizes an automatic override of that split.

## Current proof-of-concept boundaries

- Netlify serves the analyst application and its functions. Signed-in dashboard responses stay `private, no-store`.
- NoCodeBackend instance `777726_tracegrid_1` stores the runtime journal and high-volume call records. The dashboard polls journal revisions at 2 seconds while a mission is collecting, 5 seconds otherwise, and 15 seconds when the tab is hidden or the store returns 429 or 503. A live check that takes 8 seconds or longer steps back to 5 seconds.
- Teable holds the contextual dictionaries: tool map, country PMESII-PT, command sources, combatant media, the Doctrinal Reference Directory, doctrinal publication references, and agent contracts. Hosted Teable is capped at 10 API calls per second. The browser fetches that dictionary once per tenant and session, then joins later journal references locally. Official country documents are read from `doctrinalMap[countryCode]` in that session cache.
- Each contradiction row stores the clear mission or run identifier and an HMAC-SHA256 (or SHA-256 when no server secret is configured) of `tenant_id`, that identifier, and the document reference version. One tenant's staged row does not change another tenant's cached baseline.
- A timed-out contradiction append or journal insert is parked in the process-local dead-letter buffer at `tracegrid-dead-letter.json` under the system temp directory and retried with backoff. That buffer is the stand-in for a durable queue. It is not a multi-instance queue.

## 1. Netlify Functions to Cloudflare Pages and V8 isolates

Move request handling that must meet webhook and poll volume off Lambda-style function instances and onto Cloudflare Pages with V8 isolate workers.

- Keep the analyst UI on a static or edge-rendered shell. Authenticated dashboard and journal routes run in workers so a cold start does not sit on the revision poll.
- Preserve the revision protocol: `If-None-Match` with the journal version, `304` with no body, and `Cache-Control: private, no-store`. Do not put authenticated projections on a shared CDN cache.
- Terminate provider webhooks at a worker that only enqueues. The worker does not call Teable and does not project a mission snapshot.
- Bound worker CPU and subrequest budgets the same way the current functions bound a single in-flight dashboard read. A worker that cannot record the job does not dispatch it.
- Secrets stay in the platform secret store. Workers read them at request time. The build continues to strip provider keys from the client bundle.

## 2. NoCodeBackend to PostgreSQL and TimescaleDB

Replace the Data API journal with an enterprise-managed PostgreSQL database. Use TimescaleDB for the append-only revision log so a dashboard read is a materialized replay rather than a page walk.

- One hypertable for journal parts, keyed by `organization_id`, `record_key`, and `revision`. Every snapshot query includes `organization_id`. Unique `(organization_id, record_key)` keeps a replay idempotent.
- A continuous aggregate maintains the latest revision per organization and session. The dashboard handler reads that aggregate and returns 304 when the client etag still matches. Target the replay under a millisecond once the aggregate is warm.
- Telemetry volume (task rows, attempt rows, evidence rows) lives in hypertables with a retention policy. It is not written to Teable.
- The dead-letter buffer moves into a `dead_letter` table in the same database, with `organization_id`, kind (`telemetry` or `contradiction`), attempt count, and `next_attempt_at`. Workers claim rows with `FOR UPDATE SKIP LOCKED`. A successful contradiction insert or an idempotent telemetry conflict deletes the letter. This replaces the temp-file buffer, which cannot be shared across instances.
- Transactions cover "record the job, then dispatch." A call that cannot be recorded is not sent. This preserves the current NoCodeBackend coordination rule.

## 3. Teable reads behind distributed Redis

Teable remains the system of record for contextual dictionaries. Production reads do not hit Teable on the mission path.

- A replication worker is the only process that reads Teable dictionaries, and it stays under the 10-call-per-second cap. It writes immutable blobs to Redis keyed by `organization_id`, dictionary name, and revision.
- Analysts and mission workers read Redis. Lookup of a tool id or country code is a direct key read, with a target under 1 millisecond from the worker's region. The browser still receives one dictionary per session and builds local hash maps; Redis removes the repeated origin read.
- The Doctrinal Reference Directory is one Redis hash per organization, fielded by ISO country code: `doctrine:{organization_id}` with field `AF` and the official document as the value. A mission lookup is `HGET`, under 1 millisecond, and does not call Teable. The replication worker refreshes that hash only from the directory table. It does not read `Operational Contradictions` into the hash.
- Baseline tables are not updated from mission output. The replication worker publishes a new revision only after an owner sets Review Status to `Approved Override` and the decoupled promotion worker has copied that document link into the Doctrinal Reference Directory. Until that acceptance, every tenant keeps the revision it already cached. A pending official document never replaces the Redis field for that country code.
- Redis keys for one organization are not readable with another organization's id. The contradiction hash continues to bind tenant, mission or run, and document version so a staged proposal cannot be applied to the wrong revision.

## What stays manual

Cursor, Teable automations, and webhooks do not rewrite this hierarchy. Approving an override, provisioning Cloudflare, PostgreSQL, TimescaleDB, or Redis, and pointing production traffic at them are separate owner actions.
