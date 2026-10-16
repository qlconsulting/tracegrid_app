import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { TRACEGRID_APP_ID } from '@/lib/tracegrid/access-policy';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { createNocodebackendClient, nocodebackendConfiguration } from '@/lib/tracegrid/runtime/nocodebackend';
import { createStudioJournal, studioRecordOperation, StudioStorageConflict, type StudioEntry } from '@/lib/tracegrid/writing-studio/journal';
import { TERMINAL, type DeliveryStatus, type DeliveryView, type EmailOutcome } from './contract';

/*
 * The queue of reports TraceGrid runs on its servers and emails when complete, kept in the NoCodeBackend runtime journal
 * with the owner-scoped records the Writing Studio uses. Every delivery is filed under one queue key, so the minute
 * scheduler can find them all; each names the account it belongs to, and only that account may read it.
 *
 * Per delivery: a queue entry (written once, one head row, so a page of 200 rows lists 200 deliveries), its request
 * (written once), its state (each change a new revision: the unique head of a revision admits one writer) and, once it
 * is finished, a closing record. The scheduler lists queue entries less closing records, newest first, page by page,
 * and opens only the deliveries still open.
 */

const QUEUE = createHash('sha256').update(`${TRACEGRID_APP_ID}:report-deliveries`).digest('hex');
const ENTRIES = 'report-delivery-queue', SPECS = 'report-delivery-specs', STATES = 'report-deliveries', CLOSURES = 'report-delivery-closures', SENDS = 'report-delivery-sends';
/** Pages of 200 head rows the scheduler reads each minute, at most: the newest 1,000 deliveries. */
const PAGES = 5, PAGE = 200;
export const DELIVERY_ID = /^rd_[a-f0-9]{32}$/;

export type DeliveryOwner = { id: string; email: string };
/**
 * The slot a delivery holds under the owner-only daily cap (lib/tracegrid/governance/usage-limits.ts, the reservation
 * the runtime store returns), and when it was reserved. id null: the owner is exempt.
 */
export type UsageHold = { id: string | null; exempt: boolean; at: string };
/** What was asked for: the run to do, as whom, and where the report goes. */
export type DeliverySpec = { id: string; kind: DeliveryView['kind']; owner: DeliveryOwner; recipients: string[]; title: string; input: unknown; createdAt: string; ceilingMs: number };
/**
 * Where it stands. `leaseUntil` holds a claimed delivery for the server running it; past it, the scheduler may try
 * again. `claim` is that server's own token, so two servers claiming at the same moment never write the same state.
 */
export type DeliveryState = {
  id: string; kind: DeliveryView['kind']; owner: string; title: string; recipients: string[]; createdAt: string; ceilingMs: number;
  status: DeliveryStatus; attempts: number; updatedAt: string; leaseUntil?: string; claim?: string; startedAt?: string; finishedAt?: string; cancelRequested?: boolean;
  document?: DeliveryView['document']; email?: EmailOutcome; notice?: EmailOutcome; error?: string; notices?: string[];
  deck?: DeliveryView['deck']; deckEmail?: EmailOutcome;
  /** What a run that spans several scheduler slots keeps between them (its own shape), and when it is due again. */
  checkpoint?: unknown; resumeAt?: string;
  /** Its slot under the daily cap: reserved when it is queued, renewed when a run starts after ten minutes held, settled when it ends. */
  usage?: UsageHold;
  /** The token of the write that made this state (update). */
  write?: string;
};
export type DeliveryJournal = Pick<ReturnType<typeof createStudioJournal>, 'read' | 'write' | 'operations' | 'readOperation'>;
export { StudioStorageConflict as DeliveryConflict };

function unavailable(): never {
  throw new RuntimeFailure('storage_unavailable', 'TraceGrid could not reach its delivery queue, so nothing was queued or changed. Try again shortly.', 503);
}
/** Storage failures as one failure the caller can show; a lost race stays a DeliveryConflict. */
async function stored<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { if (error instanceof StudioStorageConflict || error instanceof RuntimeFailure) throw error; unavailable(); }
}
function defaultJournal(): DeliveryJournal {
  const config = nocodebackendConfiguration();
  if (!config) unavailable();
  return createStudioJournal(createNocodebackendClient(config), QUEUE);
}
/** The newest operations of a collection, page by page, up to PAGES pages. */
async function newest(journal: DeliveryJournal, collection: string): Promise<string[]> {
  const found: string[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const operations = await journal.operations(collection, PAGE, page);
    found.push(...operations);
    if (operations.length < PAGE) break;
  }
  return found;
}

export function deliveryStore(journal: DeliveryJournal | (() => DeliveryJournal) = defaultJournal) {
  let opened: DeliveryJournal | null = typeof journal === 'function' ? null : journal;
  const queue = () => opened ??= (journal as () => DeliveryJournal)();
  return {
    /** Files a new delivery: its request, its first state, then its queue entry, which is what makes it visible. */
    async create(spec: DeliverySpec, state: DeliveryState): Promise<StudioEntry<DeliveryState>> {
      return stored(async () => {
        await queue().write<DeliverySpec>(SPECS, spec.id, spec, 0);
        const entry = await queue().write<DeliveryState>(STATES, spec.id, state, 0);
        await queue().write(ENTRIES, spec.id, { at: spec.createdAt }, 0);
        return entry;
      });
    },
    async spec(id: string): Promise<DeliverySpec | null> {
      return stored(async () => (await queue().read<DeliverySpec>(SPECS, id))?.value ?? null);
    },
    async state(id: string): Promise<StudioEntry<DeliveryState> | null> {
      return stored(() => queue().read<DeliveryState>(STATES, id));
    },
    /**
     * The next state, only if `revision` is still the latest: a DeliveryConflict means another server changed it first.
     * Each write carries its own token: the journal counts a write of an identical value as already made, so two servers
     * deciding the same change at the same moment would otherwise both succeed.
     */
    async update(id: string, revision: number, next: DeliveryState): Promise<StudioEntry<DeliveryState>> {
      return stored(() => queue().write<DeliveryState>(STATES, id, { ...next, write: randomUUID() }, revision));
    },
    /** Marks a finished delivery closed, so the scheduler stops opening it. Closing twice is harmless. */
    async close(id: string, status: DeliveryStatus, at: string): Promise<void> {
      await stored(async () => { try { await queue().write(CLOSURES, id, { status, at }, 0); } catch (error) { if (!(error instanceof StudioStorageConflict)) throw error; } });
    },
    /** Deliveries not yet closed, among the newest 1,000, oldest first. A finished one still listed was not closed yet. */
    async open(): Promise<DeliveryState[]> {
      return stored(async () => {
        const closed = new Set(await newest(queue(), CLOSURES));
        const waiting = (await newest(queue(), ENTRIES)).filter(operation => !closed.has(operation));
        const states: DeliveryState[] = [];
        for (let index = 0; index < waiting.length; index += 6) {
          const read = await Promise.all(waiting.slice(index, index + 6).map(operation => queue().readOperation<DeliveryState>(STATES, operation)));
          for (const entry of read) if (entry && !closed.has(studioRecordOperation(entry.value.id))) states.push(entry.value);
        }
        return states.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      });
    },
    /**
     * Counts `messages` against the account's hourly allowance and says whether they fit: a count kept in storage, so
     * every server instance shares it.
     */
    async reserveMessages(owner: string, messages: number, limit: number, now: number): Promise<boolean> {
      const key = `${createHash('sha256').update(owner).digest('hex')}:${Math.floor(now / 3_600_000)}`;
      return stored(async () => {
        for (let attempt = 0; attempt < 4; attempt++) {
          const current = await queue().read<{ count: number }>(SENDS, key);
          const count = current?.value.count ?? 0;
          if (count + messages > limit) return false;
          try { await queue().write(SENDS, key, { count: count + messages, write: randomUUID() }, current?.revision ?? 0); return true; }
          catch (error) { if (!(error instanceof StudioStorageConflict)) throw error; }
        }
        return false;
      });
    },
  };
}
export type DeliveryStore = ReturnType<typeof deliveryStore>;
export const isOpen = (state: DeliveryState) => !TERMINAL.includes(state.status);

/** What the owner's page shows of a delivery: no request input, and the email outcome without other accounts' data. */
export function deliveryView(state: DeliveryState): DeliveryView {
  const { id, kind, title, status, recipients, createdAt, startedAt, finishedAt, ceilingMs, attempts, cancelRequested, document, email, error, notices, deck, deckEmail, resumeAt } = state;
  return { id, kind, title, status, recipients, createdAt, ceilingMs, attempts, ...(startedAt ? { startedAt } : {}), ...(finishedAt ? { finishedAt } : {}), ...(cancelRequested ? { cancelRequested } : {}), ...(document ? { document } : {}), ...(email ? { email } : {}), ...(error ? { error } : {}), ...(notices?.length ? { notices } : {}), ...(deck ? { deck } : {}), ...(deckEmail ? { deckEmail } : {}), ...(status === 'queued' && resumeAt ? { resumeAt } : {}) };
}
