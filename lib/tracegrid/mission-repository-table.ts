import 'server-only';
import { cachedMissionRepository, scheduleRepositoryRefresh } from './intelligence/deferred-teable';
import { type MissionRepositoryRecord } from './mission-repository';

export const MISSION_REPOSITORY_TABLE = 'tblGypZCq1UmEppkb7m';

/** Mission outcomes stay in the NoCodeBackend journal. A finished run does not write the Teable mission repository. */
export async function publishMissionRepository(_row: MissionRepositoryRecord) {
  return;
}

/** The mission reads the last snapshot. A refresh is queued for the minute drain and does not call Teable here. */
export async function readMissionRepository(): Promise<MissionRepositoryRecord[]> {
  try { await scheduleRepositoryRefresh(); } catch { /* The cached page, possibly empty, stays in force. */ }
  return cachedMissionRepository<MissionRepositoryRecord>();
}
