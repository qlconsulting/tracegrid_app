import { RUN_PUBLICATION_HELD } from '../governance/run-publication';
import { countryCodeFor } from './country-codes';
import { GENC_CODES } from './genc-codes';
import { informationDomainLearning, observationBatches, OBSERVATION_KINDS, OBSERVATION_REVIEWS, type StixObservation } from '../analyst/information-domain/stix';
import type { InformationDomainRequest, InformationDomainResult } from '../analyst/information-domain/contract';
import type { RecordFields } from '@/lib/teable.types';

/*
 * The learning boundary for Information Domain Analysis (owner approval, 2026-10-15: "Agreed on the learning aspect. We
 * can have it on for all Information Domain Analysis run."). Once a run has issued its report, the STIX 2.1 observations
 * it built (lib/tracegrid/analyst/information-domain/stix.ts) wait in the deferred queue, and the minute drain appends
 * them, a batch at a time under the shared Teable budget, to one table: IDA STIX Observations. Every row arrives staged.
 * Teable reviews the rows into IDA STIX Knowledge; no run reads either table, and a later run is offered only what that
 * review promotes, as leads it re-reads and cites at their sources (docs/integrations/ida-stix-learning.md).
 *
 * The owner's development hold closes this boundary twice: nothing is built or queued while it is on, and a queued batch
 * is dropped before it touches Teable. TraceGrid never creates these tables; Teable builds them from the owner's prompt.
 * This module writes no catalog, baseline or contradiction table.
 */
export const STIX_OBSERVATIONS_TABLE = 'IDA STIX Observations';
export const STIX_KNOWLEDGE_TABLE = 'IDA STIX Knowledge';
/** The observations table's columns, as the owner's Teable prompt names them (docs/integrations/ida-stix-learning-teable-prompt.md). */
export const STIX_OBSERVATION_FIELDS = [
  'Observation Key', 'STIX ID', 'STIX Type', 'Kind', 'Name', 'Environment', 'Country Code', 'Observed At', 'Claim Status', 'Confidence', 'STIX Confidence',
  'Support', 'Verification', 'Independent Sources', 'Source Hosts', 'Source URLs', 'Social Mentions', 'Mentions', 'First Seen', 'Last Seen', 'Context',
  'Review', 'Owner Review', 'Owner Review Reason', 'STIX Object', 'Run Key', 'Encoder',
] as const;
/** The columns a batch needs. A table without them gets nothing, and the batch is dropped rather than block the queue. */
export const STIX_REQUIRED_FIELDS = ['Observation Key', 'STIX ID', 'STIX Type', 'Kind', 'Review', 'STIX Object'] as const;
const BATCH = 20;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const STIX_ID = new RegExp(`^[a-z][a-z0-9-]{1,248}--${UUID}$`);
const OBSERVATION_KEY = new RegExp(`^${UUID}:[a-z][a-z0-9-]{1,248}--${UUID}$`);

/** Hands a finished run's observations to the queue and returns at once. Learning never changes the run's result. */
export function queueInformationDomainLearning(result: InformationDomainResult, request: InformationDomainRequest): void {
  // The owner's development hold: nothing is built or queued.
  if (RUN_PUBLICATION_HELD) return;
  try {
    if (process.env.NODE_TEST_CONTEXT || !process.env.TEABLE_API_URL || !process.env.TEABLE_APP_TOKEN) return;
    const countryCode = countryCodeFor(request.country ?? '');
    const countryAlpha2 = GENC_CODES.find(([code]) => code === countryCode)?.[1] ?? '';
    // An Information Domain intake carries no marking today; the day it does, a CUI run still contributes nothing.
    const marking = (request as { marking?: unknown }).marking === 'cui' ? 'cui' : 'none';
    const { observations } = informationDomainLearning(result, request, { countryCode, countryAlpha2, marking });
    if (!observations.length) return;
    const queued = queueObservations(observations).catch(() => undefined);
    void import('../runtime/keep-alive').then(({ keepAlive }) => keepAlive(queued), () => undefined);
  } catch { /* Learning never changes the analysis result. */ }
}

async function queueObservations(observations: readonly StixObservation[]) {
  const { enqueueDeferredTeable } = await import('./deferred-teable');
  for (const [index, rows] of observationBatches(observations, BATCH).entries()) {
    await enqueueDeferredTeable({ id: `stix:${rows[0].runKey}:${index}`, kind: 'stix', payload: JSON.stringify({ table: STIX_OBSERVATIONS_TABLE, rows }) });
  }
}

/** A row the boundary would have built: a staged STIX observation, never a promoted one, within its sizes. */
export function acceptedObservation(row: unknown): row is StixObservation {
  if (!row || typeof row !== 'object') return false;
  const value = row as Partial<StixObservation>;
  return typeof value.key === 'string' && OBSERVATION_KEY.test(value.key) && typeof value.stixId === 'string' && STIX_ID.test(value.stixId) && value.key.endsWith(`:${value.stixId}`)
    && typeof value.stixType === 'string' && value.stixId.startsWith(`${value.stixType}--`)
    && (OBSERVATION_KINDS as readonly string[]).includes(String(value.kind)) && (OBSERVATION_REVIEWS as readonly string[]).includes(String(value.review))
    && typeof value.name === 'string' && value.name.length <= 500 && typeof value.stix === 'string' && value.stix.length <= 60_000;
}

/** The row as Teable field values, by the table's own field ids. Fields the table does not have are left out. */
export function stixObservationFields(fields: Record<string, string>, row: StixObservation): RecordFields {
  const values: Record<typeof STIX_OBSERVATION_FIELDS[number], string | number | boolean | null | undefined> = {
    'Observation Key': row.key, 'STIX ID': row.stixId, 'STIX Type': row.stixType, Kind: row.kind, Name: row.name,
    Environment: row.environment, 'Country Code': row.countryCode, 'Observed At': row.observedAt,
    'Claim Status': row.claimStatus, Confidence: row.confidence, 'STIX Confidence': row.stixConfidence, Support: row.support, Verification: row.verification,
    'Independent Sources': row.independentSources, 'Source Hosts': row.sourceHosts?.join('\n'), 'Source URLs': row.sourceUrls?.join('\n'), 'Social Mentions': row.socialMentions,
    Mentions: row.mentions, 'First Seen': row.firstSeen, 'Last Seen': row.lastSeen, Context: row.context,
    Review: row.review, 'Owner Review': row.ownerReview || undefined, 'Owner Review Reason': row.reason, 'STIX Object': row.stix, 'Run Key': row.runKey, Encoder: row.encoder,
  };
  return Object.fromEntries(Object.entries(values).flatMap(([name, value]) => fields[name] && value !== undefined && value !== null && value !== '' ? [[fields[name], value]] : []));
}

/**
 * The minute drain appends one queued batch. While the owner's development hold is on, every batch is dropped here.
 * Only the observations table is written, and a row is only ever staged.
 */
export async function writeStixObservations(body: { table?: string; rows?: unknown[] }) {
  if (RUN_PUBLICATION_HELD) return;
  if (body?.table !== STIX_OBSERVATIONS_TABLE || !Array.isArray(body.rows)) return;
  const rows = body.rows.filter(acceptedObservation).slice(0, BATCH);
  if (!rows.length) return;
  const table = await observationsTable();
  // TraceGrid never creates the table. Until Teable has built it with its columns, a batch is dropped rather than block the queue.
  if (!table) return;
  const { createRecords } = await import('@/lib/teable');
  await createRecords(table.id, rows.map(row => ({ fields: stixObservationFields(table.fields, row) })));
}

let located: Promise<{ id: string; fields: Record<string, string> } | null> | undefined;
export function resetStixLearningForTests() { located = undefined; }

/** Finds the table Teable built, by its exact name, and its fields by name. A missing table is looked for again next time. */
function observationsTable() {
  if (!located) {
    located = locateObservationsTable().then(found => { if (!found) located = undefined; return found; }, error => { located = undefined; throw error; });
  }
  return located;
}

async function locateObservationsTable(): Promise<{ id: string; fields: Record<string, string> } | null> {
  if (process.env.NODE_TEST_CONTEXT || !process.env.TEABLE_API_URL || !process.env.TEABLE_APP_TOKEN) return null;
  const { request } = await import('@/lib/request');
  const { TRACEGRID_BASE_ID } = await import('../access-policy');
  const tables = await request<{ id: string; name: string }[]>(`/base/${TRACEGRID_BASE_ID}/table`);
  const table = tables.find(entry => entry.name === STIX_OBSERVATIONS_TABLE);
  if (!table || !/^tbl[a-zA-Z0-9]+$/.test(table.id)) return null;
  const listed = await request<{ id: string; name: string }[]>(`/table/${table.id}/field`);
  const fields = Object.fromEntries(listed.map(field => [field.name, field.id]));
  return STIX_REQUIRED_FIELDS.every(name => fields[name]) ? { id: table.id, fields } : null;
}
