import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { JournalDatabase } from '../lib/tracegrid/runtime/journal-db';

/** Applies the Trace Grid DB migrations to an in-memory database and speaks the Worker binding shape. */
export function openJournalSqlite() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const name of ['0001_runtime_journal.sql', '0002_api_jobs.sql', '0003_report_fingerprints.sql']) {
    db.exec(readFileSync(`migrations/${name}`, 'utf8'));
  }
  const adapter: JournalDatabase = {
    prepare(sql: string) {
      const statement = db.prepare(sql);
      let bound: (string | number | null)[] = [];
      const prepared = {
        bind(...values: (string | number | null)[]) { bound = [...values]; return prepared; },
        async all<T extends Record<string, unknown>>() { return { results: statement.all(...bound) as T[] }; },
        async run() {
          const info = statement.run(...bound);
          return { success: true, meta: { last_row_id: Number(info.lastInsertRowid), changes: Number(info.changes) } };
        },
      };
      return prepared;
    },
    async batch(statements) {
      db.exec('BEGIN');
      try {
        for (const statement of statements) await statement.run();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { db, adapter };
}
