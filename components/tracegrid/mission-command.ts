import type { MissionView } from '@/lib/tracegrid/conductor/interactive';

export async function missionCommand(command:unknown):Promise<MissionView> {
  const response=await fetch('/api/missions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(125000)});
  const data=await response.json();if(!response.ok)throw new Error(data.error?.message??'The mission command could not be confirmed.');return data;
}
