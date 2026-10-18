-- runtime_journal: workspace, registry, and dashboard commits, plus the owner-scoped
-- records already stored in this table (Writing Studio, report delivery, framework sessions).
-- Pieces match lib/tracegrid/runtime/journal-store.ts (state_part <= 240).

CREATE TABLE runtime_journal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_key TEXT NOT NULL CHECK (length(record_key) BETWEEN 1 AND 255),
  group_key TEXT NOT NULL CHECK (length(group_key) BETWEEN 1 AND 255),
  revision INTEGER NOT NULL CHECK (revision >= 0),
  operation TEXT NOT NULL CHECK (length(operation) BETWEEN 1 AND 200),
  entity_key TEXT NOT NULL CHECK (length(entity_key) BETWEEN 1 AND 220),
  part_index INTEGER NOT NULL CHECK (part_index >= 0),
  part_count INTEGER NOT NULL CHECK (part_count >= 1),
  state_part TEXT NOT NULL CHECK (length(state_part) <= 240),
  record_kind TEXT NOT NULL CHECK (length(record_kind) BETWEEN 1 AND 64)
);

CREATE UNIQUE INDEX uq_runtime_journal_record_key ON runtime_journal (record_key);
CREATE INDEX ix_runtime_journal_head ON runtime_journal (record_kind, revision DESC);
CREATE INDEX ix_runtime_journal_group ON runtime_journal (group_key, part_index);
CREATE INDEX ix_runtime_journal_completions ON runtime_journal (record_kind, operation, entity_key, revision DESC);
CREATE INDEX ix_runtime_journal_owner ON runtime_journal (entity_key, record_kind, id DESC);
