import { createHash, createHmac, randomUUID } from 'node:crypto';
import { RuntimeFailure } from '../runtime/contracts';
import { claimContradictionRetries, contradictionRetryCount, resetDeadLettersForTests, retainFailedContradictionBatch } from './dead-letter';
import { TRACEGRID_ORGANIZATION_ID, TRACEGRID_TENANT_ID } from './tenant';

/** Teable baseline tables accept no user-driven mutation. Review of a staged row is a separate owner action. */
export const BASELINE_WRITE_REFUSED = 'Teable baseline tables are not changed from the application.';
export const CONTRADICTIONS_TABLE = 'Operational Contradictions';
export const DICTIONARY_REVISION = 'pmesii-pt-baseline';
export const PENDING_REVIEW_COLOR = 'redBright';
export const contradictionReviewStatuses = ['Pending Review', 'Approved Override', 'Rejected Flag'] as const;
export type ContradictionReviewStatus = typeof contradictionReviewStatuses[number];
export type ContradictionCriterion = 'base-mismatch' | 'pmesii-pt' | 'official-documentation';

export type OperationalContradiction = {
  id: string;
  tenantId: string;
  organizationId: string;
  missionId: string;
  documentVersion: string;
  tenantHash: string;
  targetTable: string;
  fieldKey: string;
  existingBaseline: string;
  proposedValue: string;
  sourceAgent: string;
  taskId: string;
  observedAt: string;
  reviewStatus: ContradictionReviewStatus;
  criterion: ContradictionCriterion;
  criteriaLabel: string;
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
  resetDeadLettersForTests();
}

/** Newest observed contradiction first. The queued drain still sends the oldest parked row. */
export function pendingContradictions(): readonly OperationalContradiction[] {
  return [...queue].sort((left, right) => right.observedAt.localeCompare(left.observedAt) || right.id.localeCompare(left.id));
}

/** The phrase stored on a staged row. Official documentation never shares a label with a country-metric mismatch. */
export function contradictionCriteriaLabel(criterion: ContradictionCriterion): string {
  if (criterion === 'official-documentation') return 'New/More Recent Official Documentation Identified';
  if (criterion === 'pmesii-pt') return 'Outdated or Incorrect Country PMESII-PT Data';
  return 'General Base Data Mismatch';
}

/** Official documentation outranks a country-metric mismatch, which outranks any other baseline conflict. */
export function contradictionCriterion(input: { targetTable: string; sourceUrl?: string }): ContradictionCriterion {
  const official = Boolean(input.sourceUrl && /^https:\/\//.test(input.sourceUrl));
  if (input.targetTable === 'Doctrinal Reference Directory') return official ? 'official-documentation' : 'base-mismatch';
  const countryMetric = /pmesii/i.test(input.targetTable);
  if (countryMetric && official) return 'official-documentation';
  if (countryMetric) return 'pmesii-pt';
  return 'base-mismatch';
}

/** Binds a staged row to one tenant, mission, and dictionary version. A different tenant does not share the digest. */
export function contradictionTenantHash(input: { tenantId: string; missionId: string; documentVersion: string }, secret = tenantHashSecret()): string {
  const payload = `${input.tenantId}\0${input.missionId}\0${input.documentVersion}`;
  return secret ? createHmac('sha256', secret).update(payload).digest('hex') : createHash('sha256').update(payload).digest('hex');
}

export function contradictionReviewChoices() {
  return [
    { name: 'Pending Review', color: PENDING_REVIEW_COLOR },
    { name: 'Approved Override', color: 'green' },
    { name: 'Rejected Flag', color: 'gray' },
  ] as const;
}

/** Owner review grid: newest Date and Time first, with Review Status supplying the red pending choice. */
export function contradictionRecencyView(fields: Record<string, string>) {
  const dateField = fields['Date and Time'];
  const statusField = fields['Review Status'];
  return {
    name: 'Recency',
    type: 'grid' as const,
    ...(dateField ? { sort: { sortObjs: [{ fieldId: dateField, order: 'desc' as const }], manualSort: false } } : {}),
    ...(statusField ? { options: { colorConfig: { type: 'field' as const, fieldId: statusField } } } : {}),
  };
}

function tenantHashSecret() {
  if (process.env.NODE_TEST_CONTEXT) return '';
  return process.env.TRACEGRID_TENANT_HASH_SECRET || process.env.TEABLE_APP_TOKEN || '';
}

function clip(value: string, limit = 700) {
  return value.replace(/\s+/g, ' ').trim().slice(0, limit);
}

function seal(input: {
  id?: string;
  tenantId?: string;
  organizationId?: string;
  missionId?: string;
  documentVersion?: string;
  targetTable: string;
  fieldKey: string;
  existingBaseline: string;
  proposedValue: string;
  sourceAgent: string;
  taskId: string;
  observedAt: string;
  reviewStatus: ContradictionReviewStatus;
  criterion: ContradictionCriterion;
}): OperationalContradiction {
  const tenantId = clip(input.tenantId || TRACEGRID_TENANT_ID, 80) || TRACEGRID_TENANT_ID;
  const organizationId = clip(input.organizationId || tenantId || TRACEGRID_ORGANIZATION_ID, 80) || tenantId;
  const missionId = clip(input.missionId ?? '', 200);
  const documentVersion = clip(input.documentVersion || `${DICTIONARY_REVISION}:${input.fieldKey}`, 240);
  return {
    id: input.id || `oc_${randomUUID()}`,
    tenantId,
    organizationId,
    missionId,
    documentVersion,
    tenantHash: contradictionTenantHash({ tenantId, missionId, documentVersion }),
    targetTable: clip(input.targetTable, 120),
    fieldKey: clip(input.fieldKey, 180),
    existingBaseline: clip(input.existingBaseline),
    proposedValue: clip(input.proposedValue),
    sourceAgent: clip(input.sourceAgent, 40),
    taskId: clip(input.taskId, 80),
    observedAt: input.observedAt,
    reviewStatus: input.reviewStatus,
    criterion: input.criterion,
    criteriaLabel: contradictionCriteriaLabel(input.criterion),
  };
}

/**
 * Records a baseline conflict and returns immediately. The mission keeps the cached Teable values.
 * A failed staging write is parked and retried. Nothing is shown to the analyst.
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
  missionId?: string;
  tenantId?: string;
  documentVersion?: string;
}): void {
  try {
    const proposed = clip(input.sourceUrl ? `${input.sourceUrl} ${input.proposedValue}` : input.proposedValue);
    const existing = clip(input.existingBaseline);
    if (!input.fieldKey || !proposed || proposed === existing) return;
    if (queue.length >= QUEUE_LIMIT) queue.shift();
    queue.push(seal({
      tenantId: input.tenantId,
      missionId: input.missionId,
      documentVersion: input.documentVersion,
      targetTable: input.targetTable,
      fieldKey: input.fieldKey,
      existingBaseline: existing,
      proposedValue: proposed,
      sourceAgent: input.sourceAgent,
      taskId: input.taskId,
      observedAt: input.observedAt ?? new Date().toISOString(),
      reviewStatus: 'Pending Review',
      criterion: contradictionCriterion(input),
    }));
    if (!process.env.NODE_TEST_CONTEXT && process.env.TEABLE_API_URL && process.env.TEABLE_APP_TOKEN) scheduleDrain();
  } catch { /* Staging never changes the mission result. */ }
}

function scheduleDrain(delay = 1000) {
  if (timer || draining) return;
  timer = setTimeout(() => { timer = undefined; void drain(); }, delay);
}

async function drain() {
  if (process.env.NODE_TEST_CONTEXT || draining) return;
  const retried = claimContradictionRetries(10);
  const fresh = queue.splice(0, Math.max(0, 10 - retried.length));
  const batch = [...retried.map(item => item.payload), ...fresh];
  if (!batch.length) return;
  draining = true;
  let retryDelay = 1000;
  try {
    const table = await ensureOperationalContradictionsTable();
    if (!table) throw new Error('contradiction table unavailable');
    const missionId = await readActiveMissionId();
    const rows = batch.map(row => row.missionId || !missionId ? row : seal({ ...row, missionId }));
    const { createRecords } = await import('@/lib/teable');
    await createRecords(table.id, rows.map(row => ({ fields: contradictionFields(table.fields, row) })));
  } catch {
    retryDelay = retainFailedContradictionBatch(batch);
  } finally {
    draining = false;
    if (queue.length || contradictionRetryCount()) scheduleDrain(retryDelay);
  }
}

async function readActiveMissionId() {
  try {
    const { teableJournal } = await import('../runtime/teable-journal');
    const missionId = (await teableJournal.head()).state.workspace.activeMissionId;
    return typeof missionId === 'string' ? missionId : '';
  } catch {
    return '';
  }
}

function contradictionFields(fields: Record<string, string>, row: OperationalContradiction) {
  const named: Record<string, string> = {
    'Contradiction ID': row.id,
    'Mission/Run Identifier': row.missionId,
    'Target Table Reference': row.targetTable,
    'Field/Key Contradicted': row.fieldKey,
    'Existing Baseline Value': row.existingBaseline,
    'Proposed Contradictory Value': row.proposedValue,
    'Sourcing Agent/Task ID': `${row.sourceAgent}${row.taskId ? ` ${row.taskId}` : ''}`,
    'Sourcing Agent / Task ID': `${row.sourceAgent}${row.taskId ? ` ${row.taskId}` : ''}`,
    'Date and Time': row.observedAt,
    Timestamp: row.observedAt,
    'Review Status': row.reviewStatus,
    'Exception Criteria': row.criteriaLabel || contradictionCriteriaLabel(row.criterion),
    'Tenant ID': row.tenantId,
    'Organization ID': row.organizationId,
    'Tenant Isolation Hash': row.tenantHash,
    'Document Reference Version': row.documentVersion,
  };
  return Object.fromEntries(Object.entries(named).flatMap(([name, value]) => fields[name] ? [[fields[name], value]] : []));
}

/** Creates the staging table once per process. Baseline dictionaries are not modified. */
export function ensureOperationalContradictionsTable() {
  if (!tableReady) {
    tableReady = createOperationalContradictionsTable().then(value => {
      if (!value) tableReady = undefined;
      return value;
    }).catch(error => {
      tableReady = undefined;
      throw error;
    });
  }
  return tableReady;
}

type FieldSpec = { type: string; name: string; options?: Record<string, unknown> };
type ListedField = { id: string; name: string; type?: string; options?: { choices?: { id?: string; name: string; color?: string }[] } };

export function contradictionFieldSpecs(): FieldSpec[] {
  const date = { formatting: { date: 'YYYY-MM-DD', time: 'HH:mm:ss', timeZone: 'UTC' } };
  return [
    { type: 'singleLineText', name: 'Contradiction ID' },
    { type: 'singleLineText', name: 'Mission/Run Identifier' },
    { type: 'singleLineText', name: 'Target Table Reference' },
    { type: 'singleLineText', name: 'Field/Key Contradicted' },
    { type: 'longText', name: 'Existing Baseline Value' },
    { type: 'longText', name: 'Proposed Contradictory Value' },
    { type: 'singleLineText', name: 'Sourcing Agent/Task ID' },
    { type: 'date', name: 'Date and Time', options: date },
    { type: 'singleSelect', name: 'Review Status', options: { choices: contradictionReviewChoices().map(choice => ({ ...choice })), preventAutoNewOptions: true } },
    { type: 'singleLineText', name: 'Exception Criteria' },
    { type: 'singleLineText', name: 'Tenant ID' },
    { type: 'singleLineText', name: 'Organization ID' },
    { type: 'singleLineText', name: 'Tenant Isolation Hash' },
    { type: 'singleLineText', name: 'Document Reference Version' },
  ];
}

async function createOperationalContradictionsTable(): Promise<{ id: string; fields: Record<string, string> } | null> {
  if (process.env.NODE_TEST_CONTEXT || !process.env.TEABLE_API_URL || !process.env.TEABLE_APP_TOKEN) return null;
  const { request } = await import('@/lib/request');
  const { TRACEGRID_BASE_ID } = await import('../access-policy');
  const tables = await request<{ id: string; name: string }[]>(`/base/${TRACEGRID_BASE_ID}/table`);
  const existing = tables.find(table => table.name === CONTRADICTIONS_TABLE);
  const tableId = existing?.id ?? (await request<{ id: string }>(`/base/${TRACEGRID_BASE_ID}/table`, {
    method: 'POST',
    body: { name: CONTRADICTIONS_TABLE, fields: contradictionFieldSpecs() },
  })).id;
  const fields = await ensureContradictionFields(tableId);
  await ensureContradictionView(tableId, fields);
  return { id: tableId, fields };
}

async function ensureContradictionFields(tableId: string) {
  const { request } = await import('@/lib/request');
  const listed = await request<ListedField[]>(`/table/${tableId}/field`);
  const fields = Object.fromEntries(listed.map(field => [field.name, field.id]));
  for (const spec of contradictionFieldSpecs()) {
    if (fields[spec.name]) continue;
    try {
      const created = await request<{ id: string }>(`/table/${tableId}/field`, { method: 'POST', body: spec });
      if (created?.id) fields[spec.name] = created.id;
    } catch { /* Rows still fill the columns that already exist. */ }
  }
  const status = listed.find(field => field.name === 'Review Status');
  const pending = status?.options?.choices?.find(choice => choice.name === 'Pending Review');
  if (status?.id && pending?.color !== PENDING_REVIEW_COLOR) {
    try {
      const choices = contradictionReviewChoices().map(choice => {
        const prior = status.options?.choices?.find(item => item.name === choice.name);
        return { ...prior, name: choice.name, color: choice.name === 'Pending Review' ? PENDING_REVIEW_COLOR : prior?.color ?? choice.color };
      });
      await request(`/table/${tableId}/field/${status.id}/convert`, {
        method: 'PUT',
        body: { type: 'singleSelect', options: { choices, preventAutoNewOptions: true } },
      });
    } catch { /* The pending choice color is advisory for owner review. */ }
  }
  return fields;
}

async function ensureContradictionView(tableId: string, fields: Record<string, string>) {
  const plan = contradictionRecencyView(fields);
  if (!plan.sort) return;
  const { request } = await import('@/lib/request');
  try {
    const views = await request<{ id: string; name: string; type?: string }[]>(`/table/${tableId}/view`);
    const grid = views.find(view => view.name === plan.name) ?? views.find(view => view.type === 'grid');
    if (grid) await request(`/table/${tableId}/view/${grid.id}`, { method: 'PATCH', body: { sort: plan.sort, options: plan.options } });
    else await request(`/table/${tableId}/view`, { method: 'POST', body: plan });
  } catch {
    try {
      await request(`/table/${tableId}/view`, { method: 'POST', body: { name: plan.name, type: 'grid', sort: plan.sort } });
    } catch { /* Staging still appends when the review grid cannot be restyled. */ }
  }
}
