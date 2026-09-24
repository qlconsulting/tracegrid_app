import { missionSchema, type Mission } from '../intelligence-types';
import { inputSchema, type ConductorInput } from './contracts';
import { RuntimeFailure } from '../runtime/contracts';
import { initialEvidenceGovernance } from '../source-governance';
import { missionRequestText } from '../intake/qualification';

export const defaultMissionFeatures = {evidence:true,validation:true,risk:true,recommendations:true};
/** Convert local calendar boundaries using the selected zone, including DST. */
export function missionDateBoundary(date:string,timeZone:string,end=false):string {
  if(!date)return '';
  const day=new Date(`${date}T00:00:00.000Z`);
  if(!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==date)throw new RuntimeFailure('invalid_arguments','Use a valid calendar date for the mission window.',400);
  if(end)day.setUTCDate(day.getUTCDate()+1);
  const target=day.getTime();let instant=target;
  const formatter=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  for(let attempt=0;attempt<4;attempt++) {
    const p=Object.fromEntries(formatter.formatToParts(instant).map(part=>[part.type,part.value]));
    const local=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute),Number(p.second));
    if(local===target)return new Date(instant-(end?1:0)).toISOString();
    instant+=target-local;
  }
  throw new RuntimeFailure('invalid_arguments','This calendar boundary does not exist in the selected time zone. Adjust the mission window.',400);
}
export function localMissionInput(raw:Mission):ConductorInput {
  const mission=missionSchema.parse(raw);const timeZone=mission.timeZone??'America/Los_Angeles';
  const supporting=mission.supportingMaterial?.trim();
  const source=mission.contentSource;
  return inputSchema.parse({
    missionRequest:{text:mission.intake?missionRequestText(mission):mission.description,objective:mission.name.length>=3?mission.name:mission.description.slice(0,2000),axiomEnabled:true,searchScope:{mode:mission.sourceScope?.mode??'all',sources:mission.sourceScope?.sources??[],keywords:mission.keywords?.length?mission.keywords:undefined,start:missionDateBoundary(mission.startDate,timeZone),end:missionDateBoundary(mission.endDate,timeZone,true),timeZone,output:mission.outputLanguage??{mode:'original',language:'en'}}},
    contentSource:source?{...source,governance:source.governance??initialEvidenceGovernance()}: {name:supporting?'Mission supporting material':mission.name,text:supporting||mission.description,kind:'text',inputPurpose:supporting?'source-material':'mission-request',extractionMethod:'direct-entry',governance:initialEvidenceGovernance()},
    features:mission.features??defaultMissionFeatures,
  });
}
