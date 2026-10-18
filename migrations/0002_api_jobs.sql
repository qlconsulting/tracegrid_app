-- api_jobs: one row per provider, analyst, model, or credential call.
-- A call that cannot be recorded here is not sent.
-- Columns and unique keys match docs/architecture/nocodebackend/777726_tracegrid-schema.json
-- and the slices in lib/tracegrid/runtime/dispatch-coordination.ts.
-- No credentials and no provider response bodies.

CREATE TABLE api_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL CHECK (length(job_id) BETWEEN 1 AND 64),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 191),
  mission_id TEXT NOT NULL CHECK (length(mission_id) BETWEEN 1 AND 128),
  task_id TEXT NOT NULL CHECK (length(task_id) BETWEEN 1 AND 128),
  owner_id TEXT NOT NULL CHECK (length(owner_id) = 32 AND owner_id NOT GLOB '*[^0-9a-f]*'),
  workspace_session_id TEXT CHECK (workspace_session_id IS NULL OR (length(workspace_session_id) = 32 AND workspace_session_id NOT GLOB '*[^0-9a-f]*')),
  provider_id TEXT NOT NULL CHECK (length(provider_id) BETWEEN 1 AND 64),
  connection_id TEXT NOT NULL CHECK (length(connection_id) BETWEEN 1 AND 128),
  connection_revision TEXT CHECK (connection_revision IS NULL OR length(connection_revision) BETWEEN 1 AND 64),
  tool_digest TEXT NOT NULL CHECK (length(tool_digest) BETWEEN 1 AND 128),
  approval_ref TEXT CHECK (approval_ref IS NULL OR length(approval_ref) BETWEEN 1 AND 128),
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'leased', 'dispatched', 'succeeded', 'failed', 'uncertain', 'cancelled')),
  priority INTEGER NOT NULL DEFAULT 0,
  next_eligible_at TEXT CHECK (next_eligible_at IS NULL OR next_eligible_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]'),
  lease_owner TEXT CHECK (lease_owner IS NULL OR length(lease_owner) BETWEEN 1 AND 128),
  lease_expires_at TEXT CHECK (lease_expires_at IS NULL OR lease_expires_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]'),
  result_ref TEXT CHECK (result_ref IS NULL OR length(result_ref) BETWEEN 1 AND 255),
  enqueued_at TEXT NOT NULL CHECK (enqueued_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]'),
  changed_at TEXT NOT NULL CHECK (changed_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]')
);

CREATE UNIQUE INDEX uq_api_jobs_job_id ON api_jobs (job_id);
CREATE UNIQUE INDEX uq_api_jobs_idempotency ON api_jobs (idempotency_key);
CREATE INDEX ix_api_jobs_ready ON api_jobs (state, next_eligible_at, priority);
CREATE INDEX ix_api_jobs_connection ON api_jobs (connection_id, state);

-- Sibling coordination tables from the same NoCodeBackend schema. The dispatch
-- coordinator writes these in the same database as api_jobs.

CREATE TABLE api_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id TEXT NOT NULL CHECK (length(attempt_id) BETWEEN 1 AND 64),
  job_id INTEGER NOT NULL REFERENCES api_jobs (id) ON DELETE CASCADE,
  started_at TEXT NOT NULL CHECK (started_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]'),
  ended_at TEXT CHECK (ended_at IS NULL OR ended_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]'),
  outcome TEXT NOT NULL DEFAULT 'running' CHECK (outcome IN ('running', 'succeeded', 'failed', 'uncertain', 'cancelled', 'rate_limited')),
  http_status INTEGER CHECK (http_status IS NULL OR (http_status >= 100 AND http_status <= 599)),
  provider_request_ref TEXT CHECK (provider_request_ref IS NULL OR length(provider_request_ref) BETWEEN 1 AND 255),
  failure_code TEXT CHECK (failure_code IS NULL OR length(failure_code) BETWEEN 1 AND 64),
  retry_after_at TEXT CHECK (retry_after_at IS NULL OR retry_after_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]')
);

CREATE UNIQUE INDEX uq_api_attempts_attempt_id ON api_attempts (attempt_id);

CREATE TABLE provider_limits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  connection_id TEXT NOT NULL CHECK (length(connection_id) BETWEEN 1 AND 128),
  provider_id TEXT NOT NULL CHECK (length(provider_id) BETWEEN 1 AND 64),
  max_in_flight INTEGER NOT NULL DEFAULT 1 CHECK (max_in_flight >= 0 AND max_in_flight <= 64),
  request_budget INTEGER CHECK (request_budget IS NULL OR request_budget >= 0),
  budget_window_seconds INTEGER CHECK (budget_window_seconds IS NULL OR budget_window_seconds >= 0),
  cooldown_seconds INTEGER NOT NULL DEFAULT 0 CHECK (cooldown_seconds >= 0 AND cooldown_seconds <= 3600),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  config_revision INTEGER NOT NULL DEFAULT 1 CHECK (config_revision >= 1),
  limit_source TEXT CHECK (limit_source IS NULL OR length(limit_source) BETWEEN 1 AND 255)
);

CREATE UNIQUE INDEX uq_provider_limits_connection ON provider_limits (connection_id);

CREATE TABLE dispatch_leases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lease_id TEXT NOT NULL CHECK (length(lease_id) BETWEEN 1 AND 64),
  connection_id TEXT NOT NULL CHECK (length(connection_id) BETWEEN 1 AND 128),
  slot INTEGER NOT NULL CHECK (slot >= 0 AND slot <= 63),
  job_id INTEGER NOT NULL REFERENCES api_jobs (id) ON DELETE CASCADE,
  worker_id TEXT NOT NULL CHECK (length(worker_id) BETWEEN 1 AND 128),
  expires_at TEXT NOT NULL CHECK (expires_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]')
);

CREATE UNIQUE INDEX uq_dispatch_leases_lease_id ON dispatch_leases (lease_id);
CREATE UNIQUE INDEX uq_dispatch_leases_job ON dispatch_leases (job_id);
CREATE UNIQUE INDEX uq_dispatch_leases_slot ON dispatch_leases (connection_id, slot);
CREATE INDEX ix_dispatch_leases_expiry ON dispatch_leases (connection_id, expires_at);
