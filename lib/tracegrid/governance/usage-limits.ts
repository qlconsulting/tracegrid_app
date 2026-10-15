import { randomUUID } from 'node:crypto';
import { chosenAdministratorEmail } from '../access-policy';
import { RuntimeFailure, type Identity } from '../runtime/contracts';
import type { AtomicStore } from '../runtime/durable-store';
import type { Journal, RuntimeState } from '../runtime/persistence-types';

/**
 * Owner-only daily usage caps.
 *
 * Repository owner Quintin approved these caps in writing on 2026-10-15: Information Domain
 * Analysis is limited to 5 runs per account per day, mission executions to 3 per account per day,
 * and Entity Search to 5 runs per account per day in a pool of its own (separate from Information
 * Domain, owner approval 2026-10-15). TraceGrid administrators and non-production builds are exempt;
 * failed executions do not count. This module is governed by `tests/tracegrid-usage-limits-lock.test.ts`
 * and `docs/governance/usage-limits-lock.md`: only the owner may change these values, the exemptions,
 * what counts, or how the caps are enforced. Do not add a flag, environment variable, override, or
 * code path that routes around them.
 */
export const DAILY_USAGE_LIMITS = { informationDomain: 5, missionExecution: 3, entitySearch: 5 } as const;

/**
 * Mission run statuses that do not count against the daily cap. A mission that failed, was blocked
 * before it ran, was cancelled, timed out into an indeterminate state, or was escalated without a
 * delivered result is not a spent execution. Every other status — in-flight or successfully
 * concluded — counts, so starting then abandoning runs cannot defeat the cap.
 */
export const MISSION_NONCOUNTING_STATUSES = ['failed', 'blocked', 'cancelled', 'indeterminate', 'escalated'] as const;

/**
 * A reserved Information Domain run older than this is treated as abandoned (the process ended
 * before it could settle) and no longer counts or is retained. It is comfortably longer than the
 * analysis run ceiling plus report issuance, so a legitimately running analysis is never dropped.
 */
export const INFORMATION_DOMAIN_RESERVATION_TTL_MS = 30 * 60_000;

/** A mission run as this module counts it: whose account, when it started, and its current status. */
export type MissionRunUsage = { subject: string; createdAt: string; status: string };

/** A reserved Information Domain run held in the runtime journal. */
export type InformationDomainRunRecord = { id: string; subject: string; at: string; status: 'running' | 'succeeded' };

/** What the route holds after reserving a slot; passed back to settle the run. */
export type InformationDomainReservation = { id: string | null; exempt: boolean };

/** The UTC calendar day (YYYY-MM-DD) that a timestamp falls on. The caps reset at 00:00 UTC. */
export function utcUsageDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** A human label for the next 00:00 UTC reset, for messages shown when a cap is reached. */
export function nextUtcResetLabel(ms: number): string {
  const day = new Date(ms);
  const next = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + 1);
  return `${new Date(next).toISOString().slice(0, 10)} 00:00 UTC`;
}

/**
 * Whether this actor is exempt from the daily caps. Only two exemptions exist, both owner-approved:
 * a TraceGrid administrator (by role or by the chosen administrator email), and a non-production
 * build (local or preview, where `NODE_ENV` is not `production`). Everything else — every signed-in
 * user account in production — is capped.
 */
export function isDailyUsageExempt(actor: Pick<Identity, 'role' | 'email'>, env: { NODE_ENV?: string } = process.env): boolean {
  if (actor.role === 'administrator') return true;
  if (chosenAdministratorEmail(actor.email)) return true;
  return env.NODE_ENV !== 'production';
}

/** How many mission executions this account has spent today, failures excluded. */
export function missionExecutionsUsedToday(runs: readonly MissionRunUsage[], subject: string, now: number): number {
  const today = utcUsageDay(now);
  const noncounting = MISSION_NONCOUNTING_STATUSES as readonly string[];
  return runs.filter(run => run.subject === subject && utcUsageDay(Date.parse(run.createdAt)) === today && !noncounting.includes(run.status)).length;
}

/**
 * Enforce the mission execution cap for one account. Exempt actors pass through. Otherwise, when the
 * account has already spent its daily allowance, this throws a rate-limit failure the route returns
 * as HTTP 429; the run is never started, so it is not counted.
 */
export function assertMissionExecutionWithinDailyLimit(runs: readonly MissionRunUsage[], actor: Identity, subject: string, now: number = Date.now(), env: { NODE_ENV?: string } = process.env): void {
  if (isDailyUsageExempt(actor, env)) return;
  const used = missionExecutionsUsedToday(runs, subject, now);
  if (used >= DAILY_USAGE_LIMITS.missionExecution) {
    throw new RuntimeFailure('rate_limited', `Daily mission limit reached. Each account may start ${DAILY_USAGE_LIMITS.missionExecution} mission executions per day; failed missions do not count. Your allowance resets at the next ${nextUtcResetLabel(now)}.`, 429);
  }
}

/** The Information Domain runs that still count today: this account's succeeded runs and its fresh, still-running reservations. */
export function informationDomainRunsUsedToday(records: readonly InformationDomainRunRecord[], subject: string, now: number): number {
  const today = utcUsageDay(now);
  return records.filter(record => {
    if (record.subject !== subject || utcUsageDay(Date.parse(record.at)) !== today) return false;
    if (record.status === 'succeeded') return true;
    return record.status === 'running' && now - Date.parse(record.at) <= INFORMATION_DOMAIN_RESERVATION_TTL_MS;
  }).length;
}

/** Drop records that no longer count — earlier UTC days, and reservations abandoned past their TTL — so the journal does not grow without bound. */
export function prunedInformationDomainRuns(records: readonly InformationDomainRunRecord[], now: number): InformationDomainRunRecord[] {
  const today = utcUsageDay(now);
  return records.filter(record => {
    if (utcUsageDay(Date.parse(record.at)) !== today) return false;
    if (record.status === 'running' && now - Date.parse(record.at) > INFORMATION_DOMAIN_RESERVATION_TTL_MS) return false;
    return true;
  });
}

export type InformationDomainReservationDecision =
  | { status: 'allow'; record: InformationDomainRunRecord }
  | { status: 'blocked'; used: number; message: string };

/**
 * Decide whether an account may reserve another Information Domain run. Pure: the caller supplies the
 * current records, the account, the clock, and a fresh id. Exemptions are applied by the store before
 * this is reached, so this is only the count-and-cap decision.
 */
export function evaluateInformationDomainReservation(records: readonly InformationDomainRunRecord[], subject: string, now: number, id: string): InformationDomainReservationDecision {
  const used = informationDomainRunsUsedToday(records, subject, now);
  if (used >= DAILY_USAGE_LIMITS.informationDomain) {
    return { status: 'blocked', used, message: `Daily Information Domain Analysis limit reached. Each account may run ${DAILY_USAGE_LIMITS.informationDomain} analyses per day; failed runs do not count. Your allowance resets at the next ${nextUtcResetLabel(now)}.` };
  }
  return { status: 'allow', record: { id, subject, at: new Date(now).toISOString(), status: 'running' } };
}

/**
 * A reserved Entity Search run older than this is treated as abandoned (the process ended before it
 * could settle) and no longer counts or is retained. It matches the Information Domain TTL: longer
 * than the run ceiling plus report issuance, so a legitimately running search is never dropped.
 */
export const ENTITY_SEARCH_RESERVATION_TTL_MS = 30 * 60_000;

/** A reserved Entity Search run held in the runtime journal. */
export type EntitySearchRunRecord = { id: string; subject: string; at: string; status: 'running' | 'succeeded' };

/** What the route holds after reserving an Entity Search slot; passed back to settle the run. */
export type EntitySearchReservation = { id: string | null; exempt: boolean };

/** The Entity Search runs that still count today: this account's succeeded runs and its fresh, still-running reservations. */
export function entitySearchRunsUsedToday(records: readonly EntitySearchRunRecord[], subject: string, now: number): number {
  const today = utcUsageDay(now);
  return records.filter(record => {
    if (record.subject !== subject || utcUsageDay(Date.parse(record.at)) !== today) return false;
    if (record.status === 'succeeded') return true;
    return record.status === 'running' && now - Date.parse(record.at) <= ENTITY_SEARCH_RESERVATION_TTL_MS;
  }).length;
}

/** Drop Entity Search records that no longer count — earlier UTC days, and reservations abandoned past their TTL — so the journal does not grow without bound. */
export function prunedEntitySearchRuns(records: readonly EntitySearchRunRecord[], now: number): EntitySearchRunRecord[] {
  const today = utcUsageDay(now);
  return records.filter(record => {
    if (utcUsageDay(Date.parse(record.at)) !== today) return false;
    if (record.status === 'running' && now - Date.parse(record.at) > ENTITY_SEARCH_RESERVATION_TTL_MS) return false;
    return true;
  });
}

export type EntitySearchReservationDecision =
  | { status: 'allow'; record: EntitySearchRunRecord }
  | { status: 'blocked'; used: number; message: string };

/**
 * Decide whether an account may reserve another Entity Search run. Pure: the caller supplies the current
 * records, the account, the clock, and a fresh id. Exemptions are applied by the store before this is reached,
 * so this is only the count-and-cap decision. Entity Search has its own daily pool, separate from Information Domain.
 */
export function evaluateEntitySearchReservation(records: readonly EntitySearchRunRecord[], subject: string, now: number, id: string): EntitySearchReservationDecision {
  const used = entitySearchRunsUsedToday(records, subject, now);
  if (used >= DAILY_USAGE_LIMITS.entitySearch) {
    return { status: 'blocked', used, message: `Daily Entity Search limit reached. Each account may run ${DAILY_USAGE_LIMITS.entitySearch} searches per day; failed runs do not count. Your allowance resets at the next ${nextUtcResetLabel(now)}.` };
  }
  return { status: 'allow', record: { id, subject, at: new Date(now).toISOString(), status: 'running' } };
}

type UsageJournal = Pick<Journal, 'head'>;

/**
 * The journal-backed store that enforces the Information Domain and Entity Search caps (separate daily
 * pools). Reserving a slot checks the account's count under an atomic compare-and-set and records a
 * `running` reservation; a successful run is committed (`succeeded`, which keeps counting today); a
 * failed run is released (removed, so it never counts). Exempt actors reserve a no-op and settle to
 * nothing. Mission executions are capped separately at the route from existing conductor runs; they
 * need no new storage here.
 */
export function createUsageLimitStore(journal: UsageJournal, atomic: AtomicStore, env: { NODE_ENV?: string } = process.env) {
  return {
    async reserveInformationDomainRun(actor: Identity): Promise<InformationDomainReservation> {
      if (isDailyUsageExempt(actor, env)) return { id: null, exempt: true };
      const id = randomUUID();
      await atomic('reserve-information-domain-run', (state: RuntimeState) => {
        const now = Date.now();
        const pruned = prunedInformationDomainRuns(state.informationDomainRuns ?? [], now);
        const decision = evaluateInformationDomainReservation(pruned, actor.subject, now, id);
        if (decision.status === 'blocked') throw new RuntimeFailure('rate_limited', decision.message, 429);
        state.informationDomainRuns = [...pruned, decision.record];
        return { value: undefined };
      });
      return { id, exempt: false };
    },
    async settleInformationDomainRun(reservation: InformationDomainReservation, outcome: 'succeeded' | 'failed'): Promise<void> {
      if (!reservation || reservation.exempt || !reservation.id) return;
      await atomic('settle-information-domain-run', (state: RuntimeState) => {
        const records = state.informationDomainRuns ?? [];
        const index = records.findIndex(record => record.id === reservation.id);
        if (index < 0) return { value: undefined, changed: false };
        const next = records.slice();
        if (outcome === 'succeeded') next[index] = { ...next[index], status: 'succeeded' };
        else next.splice(index, 1);
        state.informationDomainRuns = next;
        return { value: undefined };
      });
    },
    async informationDomainDailyUsage(actor: Identity): Promise<{ used: number; limit: number; exempt: boolean }> {
      const exempt = isDailyUsageExempt(actor, env);
      const now = Date.now();
      const records = (await journal.head()).state.informationDomainRuns ?? [];
      return { used: informationDomainRunsUsedToday(records, actor.subject, now), limit: DAILY_USAGE_LIMITS.informationDomain, exempt };
    },
    async reserveEntitySearchRun(actor: Identity): Promise<EntitySearchReservation> {
      if (isDailyUsageExempt(actor, env)) return { id: null, exempt: true };
      const id = randomUUID();
      await atomic('reserve-entity-search-run', (state: RuntimeState) => {
        const now = Date.now();
        const pruned = prunedEntitySearchRuns(state.entitySearchRuns ?? [], now);
        const decision = evaluateEntitySearchReservation(pruned, actor.subject, now, id);
        if (decision.status === 'blocked') throw new RuntimeFailure('rate_limited', decision.message, 429);
        state.entitySearchRuns = [...pruned, decision.record];
        return { value: undefined };
      });
      return { id, exempt: false };
    },
    async settleEntitySearchRun(reservation: EntitySearchReservation, outcome: 'succeeded' | 'failed'): Promise<void> {
      if (!reservation || reservation.exempt || !reservation.id) return;
      await atomic('settle-entity-search-run', (state: RuntimeState) => {
        const records = state.entitySearchRuns ?? [];
        const index = records.findIndex(record => record.id === reservation.id);
        if (index < 0) return { value: undefined, changed: false };
        const next = records.slice();
        if (outcome === 'succeeded') next[index] = { ...next[index], status: 'succeeded' };
        else next.splice(index, 1);
        state.entitySearchRuns = next;
        return { value: undefined };
      });
    },
    async entitySearchDailyUsage(actor: Identity): Promise<{ used: number; limit: number; exempt: boolean }> {
      const exempt = isDailyUsageExempt(actor, env);
      const now = Date.now();
      const records = (await journal.head()).state.entitySearchRuns ?? [];
      return { used: entitySearchRunsUsedToday(records, actor.subject, now), limit: DAILY_USAGE_LIMITS.entitySearch, exempt };
    },
  };
}
