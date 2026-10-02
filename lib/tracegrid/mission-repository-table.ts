import 'server-only';
import { sqlQuery } from '@/lib/teable';
import { TRACEGRID_BASE_ID } from './access-policy';
import { type MissionRepositoryRecord } from './mission-repository';

export const MISSION_REPOSITORY_TABLE = 'tblGypZCq1UmEppkb7m';

/** Mission outcomes stay in the NoCodeBackend journal. A finished run does not write the Teable mission repository. */
export async function publishMissionRepository(_row: MissionRepositoryRecord) {
  return;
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
