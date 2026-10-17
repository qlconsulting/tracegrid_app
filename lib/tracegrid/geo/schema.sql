-- Analytical copies. The D1 journal and Teable baselines stay the source of truth.
CREATE DATABASE IF NOT EXISTS geo_streams;

CREATE TABLE IF NOT EXISTS geo_streams.device_telemetry
(
    device_id String,
    timestamp DateTime,
    latitude Float64,
    longitude Float64,
    speed Float32
)
ENGINE = ReplacingMergeTree(timestamp)
PARTITION BY toYYYYMM(timestamp)
ORDER BY (device_id, timestamp);

CREATE TABLE IF NOT EXISTS geo_streams.evidence_points
(
    id String,
    mission_id String,
    lat Float64,
    lng Float64,
    source_group LowCardinality(String),
    label String,
    source String,
    source_url String,
    timestamp DateTime,
    volume UInt32
)
ENGINE = ReplacingMergeTree(timestamp)
PARTITION BY toYYYYMM(timestamp)
ORDER BY (mission_id, id);

CREATE TABLE IF NOT EXISTS geo_streams.task_events
(
    id String,
    mission_id String,
    kind LowCardinality(String),
    label String,
    agent String,
    source String,
    timestamp DateTime,
    status String,
    agent_id String
)
ENGINE = ReplacingMergeTree(timestamp)
PARTITION BY toYYYYMM(timestamp)
ORDER BY (mission_id, id);

CREATE TABLE IF NOT EXISTS geo_streams.performance_hours
(
    mission_id String,
    hour DateTime,
    value UInt32
)
ENGINE = ReplacingMergeTree(value)
PARTITION BY toYYYYMM(hour)
ORDER BY (mission_id, hour);

CREATE TABLE IF NOT EXISTS geo_streams.completions
(
    invocation_id String,
    mission_id String,
    collected_at DateTime,
    payload String
)
ENGINE = ReplacingMergeTree(collected_at)
PARTITION BY toYYYYMM(collected_at)
ORDER BY (invocation_id);
