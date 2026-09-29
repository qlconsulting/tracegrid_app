import type { MissionView } from '@/lib/tracegrid/conductor/interactive';
import { ApiResponseError, readApiJson } from '@/lib/tracegrid/api-response';

function missionView(value: unknown): MissionView {
  const run=value&&typeof value==='object'&&'run' in value?value.run:undefined;
  if(!run||typeof run!=='object'||!('id' in run)||typeof run.id!=='string'||!run.id.length||run.id.length>160){
    throw new ApiResponseError('The response did not contain a saved mission. Your request is retained; check the original submission.',200,{code:'invalid_mission_response'});
  }
  return value as MissionView;
}
export async function missionCommand(command:unknown):Promise<MissionView> {
  const response=await fetch('/api/missions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(125000)});
  return missionView(await readApiJson(response,'The mission command could not be confirmed.'));
}
/** Recovery reads the original owner-bound ID. It never reserves or advances a run. */
export async function checkMissionSubmission(requestId:string):Promise<MissionView|null>{
  const response=await fetch(`/api/missions?requestId=${encodeURIComponent(requestId)}`,{cache:'no-store',signal:AbortSignal.timeout(30000)});
  const data=await readApiJson(response,'The saved submission could not be checked.');
  if(data.submission?.requestId===requestId){
    if(data.submission.status==='found')return missionView(data.mission);
    if(data.submission.status==='not-found')return null;
  }
  throw new ApiResponseError('The saved submission status could not be confirmed. Check again before retrying.',response.status);
}
export function submissionWasRejected(error:unknown,requestId:string):boolean{
  if(!(error instanceof ApiResponseError)||![400,403,409].includes(error.status))return false;
  const recovery=error.recovery as {submission?:{status?:string;requestId?:string}}|undefined;
  return recovery?.submission?.status==='not-started'&&recovery.submission.requestId===requestId;
}
