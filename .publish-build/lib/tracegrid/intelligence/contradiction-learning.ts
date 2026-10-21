import { pendingContradictions, type OperationalContradiction } from './contradictions';
import { TRACEGRID_TENANT_ID } from './tenant';

export type ContradictionLearningRow = Pick<OperationalContradiction, 'id' | 'missionId' | 'tenantId' | 'reviewStatus' | 'criteriaLabel' | 'fieldKey' | 'observedAt'>;

/** A staged row stays in memory after the minute drain copies it to Teable, so both copies share this key. */
const contradictionKey = (row: ContradictionLearningRow) => `${row.missionId}\0${row.fieldKey}\0${Date.parse(row.observedAt) || row.observedAt}`;

/**
 * One method note for a finished mission. It counts pending contradictions and names their criteria.
 * Baseline text and proposed values stay out of the note, and this function does not write Teable.
 */
export function contradictionMethodNote(rows: readonly ContradictionLearningRow[], missionId: string, tenantId = TRACEGRID_TENANT_ID): string {
  const matched = new Map<string, ContradictionLearningRow>();
  for (const row of rows) {
    if (row.missionId !== missionId || row.tenantId !== tenantId || row.reviewStatus !== 'Pending Review') continue;
    if (!matched.has(contradictionKey(row))) matched.set(contradictionKey(row), row);
  }
  const criteria = [...new Set([...matched.values()].map(row => row.criteriaLabel))].sort();
  const listed = criteria.length ? criteria.join('; ') : 'none';
  return `Post-mission method review recorded ${matched.size} pending baseline contradictions for this mission. Criteria: ${listed}. The cached tool map, country PMESII-PT index, combatant media, command sources, and doctrinal directory were not changed.`;
}

function remoteReadsAllowed() {
  if (process.env.NODE_TEST_CONTEXT) return false;
  if (process.argv.some(arg => arg === '--test')) return false;
  return Boolean(process.env.TEABLE_API_URL && process.env.TEABLE_APP_TOKEN);
}

/** Pending rows for one mission: the local queue, plus Teable rows already appended outside tests. */
export async function contradictionMethodNoteForMission(missionId: string, tenantId = TRACEGRID_TENANT_ID): Promise<string> {
  const rows: ContradictionLearningRow[] = pendingContradictions().map(row => ({
    id: row.id,
    missionId: row.missionId,
    tenantId: row.tenantId,
    reviewStatus: row.reviewStatus,
    criteriaLabel: row.criteriaLabel,
    fieldKey: row.fieldKey,
    observedAt: row.observedAt,
  }));
  if (remoteReadsAllowed()) rows.push(...await readStagedContradictions());
  return contradictionMethodNote(rows, missionId, tenantId);
}

async function readStagedContradictions(): Promise<ContradictionLearningRow[]> {
  try {
    const { request } = await import('@/lib/request');
    const { TRACEGRID_BASE_ID } = await import('../access-policy');
    const tables = await request<{ id: string; name: string }[]>(`/base/${TRACEGRID_BASE_ID}/table`);
    const contradictions = tables.find(table => table.name === 'Operational Contradictions');
    if (!contradictions) return [];
    const staged = await request<{ records?: { id: string; fields: Record<string, unknown> }[] }>(`/table/${contradictions.id}/record`, { params: { fieldKeyType: 'name', take: 100 } });
    return (staged.records ?? []).map(record => ({
      id: String(record.fields['Contradiction ID'] ?? record.id),
      missionId: String(record.fields['Mission/Run Identifier'] ?? ''),
      tenantId: String(record.fields['Tenant ID'] ?? TRACEGRID_TENANT_ID),
      reviewStatus: String(record.fields['Review Status'] ?? '') as OperationalContradiction['reviewStatus'],
      criteriaLabel: String(record.fields['Exception Criteria'] ?? ''),
      fieldKey: String(record.fields['Field/Key Contradicted'] ?? ''),
      observedAt: String(record.fields['Date and Time'] ?? ''),
    }));
  } catch {
    return [];
  }
}
