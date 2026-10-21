import { createJournalRecords } from '../lib/tracegrid/runtime/journal-records';
import { createJournalClient, setJournalDatabaseForTests, type JournalDatabase, type JournalRow } from '../lib/tracegrid/runtime/journal-db';
import { createRuntimeJournal } from '../lib/tracegrid/runtime/journal-store';
import type { Commit } from '../lib/tracegrid/runtime/persistence-types';
import { openJournalSqlite } from './journal-sqlite';

/** An in-memory Trace Grid DB. `bind` installs it as the process journal. */
export function journalDatabase(options: { bind?: boolean } = {}) {
  const { db, adapter } = openJournalSqlite();
  const requests: string[] = [];
  let missing = false;
  let ignorePage = false;
  const wrapped: JournalDatabase = {
    prepare(sql: string) {
      if (missing && sql.includes('runtime_journal')) {
        requests.push(sql);
        throw new Error("Table 'runtime_journal' doesn't exist");
      }
      const statement = adapter.prepare(sql);
      return {
        bind(...values: (string | number | null)[]) {
          const params = ignorePage && sql.includes('OFFSET') ? [...values.slice(0, -1), 0] : values;
          const bound = statement.bind(...params);
          return {
            async all<T extends Record<string, unknown>>() {
              requests.push(sql);
              return bound.all<T>();
            },
            async run() {
              requests.push(sql);
              return bound.run();
            },
          };
        },
      };
    },
    batch: statements => adapter.batch!(statements),
  };
  if (options.bind !== false) setJournalDatabaseForTests(wrapped);
  const client = createJournalClient(wrapped);
  return {
    client,
    adapter: wrapped,
    requests,
    get rows(): JournalRow[] { return db.prepare('SELECT * FROM runtime_journal').all() as JournalRow[]; },
    setMissing(value: boolean) { missing = value; },
    setIgnorePage(value: boolean) { ignorePage = value; },
    close() { setJournalDatabaseForTests(undefined); db.close(); },
  };
}

export function openedJournal(database: ReturnType<typeof journalDatabase>) {
  const journal = createRuntimeJournal(database.client);
  const records = () => createJournalRecords({ query: sql => journal.query(sql), create: fields => journal.create(fields) });
  return { client: database.client, journal, records };
}

/** Saves `commit` as the journal head, the way the app writes one. */
export async function seedJournal(database: ReturnType<typeof journalDatabase>, commit: Commit) {
  await openedJournal(database).records().append(commit.version, 'initialize', JSON.stringify(commit), commit.commitId);
}
