-- report_fingerprints: SHA-256 of an issued PDF and its issuing-account digest.
-- No document bytes. Columns match lib/tracegrid/report-pdf.ts.

CREATE TABLE report_fingerprints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fingerprint TEXT NOT NULL CHECK (length(fingerprint) = 64 AND fingerprint NOT GLOB '*[^0-9a-f]*'),
  document_id TEXT NOT NULL CHECK (length(document_id) BETWEEN 1 AND 64),
  surface TEXT NOT NULL CHECK (surface IN (
    'mission-report',
    'workspace-briefing',
    'information-domain',
    'entity-search',
    'social-research',
    'intelligence-information-report',
    'grid-media-review',
    'writing-studio'
  )),
  signed INTEGER NOT NULL CHECK (signed IN (0, 1)),
  byte_length INTEGER NOT NULL CHECK (byte_length >= 0),
  issued_at TEXT NOT NULL CHECK (issued_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]'),
  issued_by TEXT NOT NULL CHECK (length(issued_by) = 64 AND issued_by NOT GLOB '*[^0-9a-f]*')
);

CREATE UNIQUE INDEX uq_report_fingerprints_fingerprint ON report_fingerprints (fingerprint);
CREATE INDEX ix_report_fingerprints_document ON report_fingerprints (document_id);
