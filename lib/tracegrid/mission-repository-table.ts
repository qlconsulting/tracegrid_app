import 'server-only';
import { createRecords, sqlQuery, updateRecords } from '@/lib/teable';
import { TRACEGRID_BASE_ID } from './access-policy';
import { type MissionRepositoryRecord } from './mission-repository';

export const MISSION_REPOSITORY_TABLE = 'tblGypZCq1UmEppkb7m';

const fields = {
  missionId: 'fldMHQ0L296QlaCvdVb',
  recordedAt: 'fldT5dBsQA7rEox0DBe',
  status: 'flde1Ef3w24DsLQcNtE',
  objective: 'fldeE5Le3QWJMEPcVIH',
  sources: 'fldAZs20jak4c9Y6LNv',
  features: 'flds6xPgSQ7v4Mo1gXf',
  gathered: 'fld11bKFwEeXPeceYP2',
  gaps: 'fldxFwBbmR0vGUCTfsq',
  outcome: 'fldcHaMJiJpCWGifMou',
} as const;

function recordFields(row: MissionRepositoryRecord) {
  return {
    [fields.missionId]: row.missionId,
    [fields.recordedAt]: row.recordedAt,
    [fields.status]: row.status,
    [fields.objective]: row.objective,
    [fields.sources]: row.sources,
    [fields.features]: row.features,
    [fields.gathered]: row.gathered,
    [fields.gaps]: row.gaps,
    [fields.outcome]: row.outcome,
  };
}

export async function publishMissionRepository(row: MissionRepositoryRecord) {
  if (process.env.NODE_TEST_CONTEXT) return;
  const existing = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "__id", "Mission_ID" FROM "${TRACEGRID_BASE_ID}"."${MISSION_REPOSITORY_TABLE}" WHERE "Mission_ID" = '${row.missionId.replace(/'/g, "''")}' LIMIT 1`);
  const id = existing.rows[0]?.__id ? String(existing.rows[0].__id) : '';
  if (id) await updateRecords(MISSION_REPOSITORY_TABLE, [{ id, fields: recordFields(row) }]);
  else await createRecords(MISSION_REPOSITORY_TABLE, [{ fields: recordFields(row) }]);
}

export async function readMissionRepository(): Promise<MissionRepositoryRecord[]> {
  try {
    const existing = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "Mission_ID", "Recorded_At", "Status", "Objective", "Sources", "Features", "Gathered_Data", "Gaps", "Outcome" FROM "${TRACEGRID_BASE_ID}"."${MISSION_REPOSITORY_TABLE}" ORDER BY "Recorded_At" DESC LIMIT 200`);
    return existing.rows.map(row => ({
      missionId: String(row.Mission_ID ?? ''),
      recordedAt: String(row.Recorded_At ?? ''),
      status: String(row.Status ?? ''),
      objective: String(row.Objective ?? ''),
      sources: String(row.Sources ?? ''),
      features: String(row.Features ?? ''),
      gathered: String(row.Gathered_Data ?? ''),
      gaps: String(row.Gaps ?? ''),
      outcome: String(row.Outcome ?? ''),
    })).filter(row => row.missionId);
  } catch {
    return [];
  }
}
