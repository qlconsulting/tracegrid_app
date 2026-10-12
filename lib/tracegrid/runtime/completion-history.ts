import type { Completion, CompletionScope } from './persistence-types';

/** A saved completion and the journal revision of the commit that saved it. */
export type CompletionRow = { revision: number; completion: Completion };

/** How long one full read of the history is kept and topped up before it is read in full again. */
export const COMPLETION_HISTORY_REUSE_MS = 300_000;

/**
 * Evidence history for one server instance. A saved completion never changes, and a later one is always saved above the
 * journal head that existed when it was written. So after one full read, each read fetches only the rows saved after
 * the head it last saw, and a completion already read is never fetched again. Rows keep the journal's order, newest
 * first, as a full read returns them. `scope` returns one mission's completions without copying the rest.
 *
 * The history is read in full again when the head moves backwards (a restored journal), when its reuse window ends,
 * and when a completion the caller knows was saved is missing from it.
 */
export function createCompletionHistory(input: {
  /** The journal head's revision. */
  headVersion: () => Promise<number>;
  /** Completion rows newest first: every row when `after` is undefined, otherwise only rows saved above it. */
  rows: (after?: number) => Promise<CompletionRow[]>;
  /** One invocation's completion, read from storage. */
  one: (invocationId: string) => Promise<Completion[]>;
  now?: () => number;
  reuseMs?: number;
}) {
  const now = input.now ?? Date.now;
  const reuseMs = input.reuseMs ?? COMPLETION_HISTORY_REUSE_MS;
  type History = { through: number; readAt: number; rows: CompletionRow[]; revisions: Set<number>; byInvocation: Map<string, Completion>; absent: Set<string> };
  let history: History | undefined;
  let updating: Promise<unknown> = Promise.resolve();
  // Rows arrive newest first. Each invocation keeps its newest row, as a read of that invocation from storage returns it.
  const index = (target: Map<string, Completion>, rows: readonly CompletionRow[]) => { for (const row of [...rows].reverse()) target.set(row.completion.invocation.id, row.completion); return target; };

  async function readAll(): Promise<History> {
    // The head is read first: every completion at or below it is already saved, so the read below includes it.
    const through = await input.headVersion();
    const rows = await input.rows();
    return { through, readAt: now(), rows, revisions: new Set(rows.map(row => row.revision)), byInvocation: index(new Map(), rows), absent: new Set() };
  }
  async function update(expected: readonly string[]) {
    const through = await input.headVersion();
    let full = false;
    if (!history || now() - history.readAt >= reuseMs || through < history.through) { history = await readAll(); full = true; }
    else if (through > history.through) {
      const current = history;
      const fresh = (await input.rows(current.through)).filter(row => !current.revisions.has(row.revision));
      if (fresh.length) {
        current.rows = [...fresh, ...current.rows].sort((left, right) => right.revision - left.revision);
        for (const row of fresh) current.revisions.add(row.revision);
        index(current.byInvocation, fresh);
      }
      current.through = through;
    }
    // A completion the caller saw saved but this history lacks means a row was missed: read everything once more. One still
    // missing after that read is remembered, so it does not force a full read every time.
    const missing = expected.filter(id => !history!.byInvocation.has(id) && !history!.absent.has(id));
    if (missing.length && !full) history = await readAll();
    for (const id of missing) if (!history!.byInvocation.has(id)) history!.absent.add(id);
  }

  return {
    async completions(invocationId?: string, scope?: CompletionScope): Promise<Completion[]> {
      if (invocationId) {
        const known = history?.byInvocation.get(invocationId);
        return known ? [structuredClone(known)] : input.one(invocationId);
      }
      // Reads run one at a time, so two callers never fetch the same new rows twice.
      const expected = scope?.invocationIds ?? [];
      const run = updating.then(() => update(expected), () => update(expected));
      updating = run.then(() => undefined, () => undefined);
      await run;
      const rows = scope ? history!.rows.filter(row => row.completion.invocation.missionId === scope.missionId) : history!.rows;
      return structuredClone(rows.map(row => row.completion));
    },
    /** Drops the kept history, so the next read is a full one. */
    clear() { history = undefined; },
  };
}
