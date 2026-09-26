import type { MissionView } from '@/lib/tracegrid/conductor/interactive';
import { readApiJson } from '@/lib/tracegrid/api-response';

export async function missionCommand(command:unknown):Promise<MissionView> {
  const response=await fetch('/api/missions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(125000)});
  return readApiJson<MissionView>(response,'The mission command could not be confirmed.');
}
