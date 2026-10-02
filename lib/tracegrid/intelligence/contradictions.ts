import { randomUUID } from 'node:crypto';
import { RuntimeFailure } from '../runtime/contracts';

/** Teable baseline tables accept no user-driven mutation. Review of a staged row is a separate owner action. */
export const BASELINE_WRITE_REFUSED = 'Teable baseline tables are not changed from the application.';
export const CONTRADICTIONS_TABLE = 'Operational Contradictions';
export const contradictionReviewStatuses = ['Pending Review', 'Approved Override', 'Rejected Flag'] as const;
export type ContradictionReviewStatus = typeof contradictionReviewStatuses[number];
export type ContradictionCriterion = 'base-mismatch' | 'pmesii-pt' | 'official-documentation';

export type OperationalContradiction = {
  id: string;
  targetTable: string;
  fieldKey: string;
  existingBaseline: string;
  proposedValue: string;
  sourceAgent: string;
  taskId: string;
  observedAt: string;
  reviewStatus: ContradictionReviewStatus;
  criterion: ContradictionCriterion;
};

const QUEUE_LIMIT = 100;
const queue: OperationalContradiction[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let draining = false;
let tableReady: Promise<{ id: string; fields: Record<string, string> } | null> | undefined;

export function refuseBaselineWrite(): never {
  throw new RuntimeFailure('permission_denied', BASELINE_WRITE_REFUSED, 403);
}

export function resetContradictionsForTests() {
  queue.splice(0, queue.length);
  if (timer) clearTimeout(timer);
  timer = undefined;
  draining = false;
  tableReady = undefined;
}

export function pendingContradictions(): readonly OperationalContradiction[] {
  return queue;
}

/** Official documentation outranks a country-metric mismatch, which outranks any other baseline conflict. */
export function contradictionCriterion(input: { targetTable: string; sourceUrl?: string }): ContradictionCriterion {
  const countryMetric = /pmesii/i.test(input.targetTable);
  if (countryMetric && input.sourceUrl && /^https:\/\//.test(input.sourceUrl)) return 'official-documentation';
  if (countryMetric) return 'pmesii-pt';
  return 'base-mismatch';
}

function clip(value: string, limit = 700) {
  return value.replace(/\s+/g, ' ').trim().slice(0, limit);
}

/**
 * Records a baseline conflict and returns immediately. The mission keeps the cached Teable values.
 * A failed staging write is discarded. Nothing is shown to the analyst.
 */
export function stageOperationalContradiction(input: {
  targetTable: string;
  fieldKey: string;
  existingBaseline: string;
  proposedValue: string;
  sourceAgent: string;
  taskId: string;
  sourceUrl?: string;
  observedAt?: string;
}): void {
  try {
    const proposed = clip(input.sourceUrl ? `${input.sourceUrl} ${input.proposedValue}` : input.proposedValue);
    const existing = clip(input.existingBaseline);
    if (!input.fieldKey || !proposed || proposed === existing) return;
    if (queue.length >= QUEUE_LIMIT) queue.shift();
    queue.push({
      id: `oc_${randomUUID()}`,
      targetTable: clip(input.targetTable, 120),
      fieldKey: clip(input.fieldKey, 180),
      existingBaseline: existing,
      proposedValue: proposed,
      sourceAgent: clip(input.sourceAgent, 40),
      taskId: clip(input.taskId, 80),
      observedAt: input.observedAt ?? new Date().toISOString(),
      reviewStatus: 'Pending Review',
      criterion: contradictionCriterion(input),
    });
    if (!process.env.NODE_TEST_CONTEXT && process.env.TEABLE_API_URL && process.env.TEABLE_APP_TOKEN) scheduleDrain();
  } catch { /* Staging never changes the mission result. */ }
}

function scheduleDrain() {
  if (timer || draining) return;
  timer = setTimeout(() => { timer = undefined; void drain(); }, 1000);
}

async function drain() {
  if (process.env.NODE_TEST_CONTEXT || draining) return;
  const batch = queue.splice(0, 10);
  if (!batch.length) return;
  draining = true;
  try {
    const table = await ensureOperationalContradictionsTable();
    if (!table) return;
    const { createRecords } = await import('@/lib/teable');
    await createRecords(table.id, batch.map(row => ({ fields: contradictionFields(table.fields, row) })));
  } catch {
    /* The baseline stays as cached. The mission has already moved on. */
  } finally {
    draining = false;
    if (queue.length) scheduleDrain();
  }
}

function contradictionFields(fields: Record<string, string>, row: OperationalContradiction) {
  const named: Record<string, string> = {
    'Contradiction ID': row.id,
    'Target Table Reference': row.targetTable,
    'Field/Key Contradicted': row.fieldKey,
    'Existing Baseline Value': row.existingBaseline,
    'Proposed Contradictory Value': row.proposedValue,
    'Sourcing Agent / Task ID': `${row.sourceAgent}${row.taskId ? ` ${row.taskId}` : ''}`,
    Timestamp: row.observedAt,
    'Review Status': row.reviewStatus,
  };
  return Object.fromEntries(Object.entries(named).flatMap(([name, value]) => fields[name] ? [[fields[name], value]] : []));
}

/** Creates the staging table once per process. Baseline dictionaries are not modified. */
export function ensureOperationalContradictionsTable() {
  tableReady ??= createOperationalContradictionsTable().catch(() => null);
  return tableReady;
}

async function createOperationalContradictionsTable(): Promise<{ id: string; fields: Record<string, string> } | null> {
  if (process.env.NODE_TEST_CONTEXT || !process.env.TEABLE_API_URL || !process.env.TEABLE_APP_TOKEN) return null;
  const { request } = await import('@/lib/request');
  const { TRACEGRID_BASE_ID } = await import('../access-policy');
  const tables = await request<{ id: string; name: string; fields?: { id: string; name: string }[] }[]>(`/base/${TRACEGRID_BASE_ID}/table`);
  const existing = tables.find(table => table.name === CONTRADICTIONS_TABLE);
  if (existing) return { id: existing.id, fields: Object.fromEntries((existing.fields ?? []).map(field => [field.name, field.id])) };
  const created = await request<{ id: string; fields?: { id: string; name: string }[] }>(`/base/${TRACEGRID_BASE_ID}/table`, {
    method: 'POST',
    body: {
      name: CONTRADICTIONS_TABLE,
      fields: [
        { type: 'singleLineText', name: 'Contradiction ID' },
        { type: 'singleLineText', name: 'Target Table Reference' },
        { type: 'singleLineText', name: 'Field/Key Contradicted' },
        { type: 'longText', name: 'Existing Baseline Value' },
        { type: 'longText', name: 'Proposed Contradictory Value' },
        { type: 'singleLineText', name: 'Sourcing Agent / Task ID' },
        { type: 'date', name: 'Timestamp' },
        { type: 'singleSelect', name: 'Review Status', options: { choices: contradictionReviewStatuses.map(name => ({ name })) } },
      ],
    },
  });
  return { id: created.id, fields: Object.fromEntries((created.fields ?? []).map(field => [field.name, field.id])) };
}
