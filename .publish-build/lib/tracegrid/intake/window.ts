import type { Mission } from '../intelligence-types';
import { RuntimeFailure } from '../runtime/contracts';
import { isChatField } from './chat-prefill';
import { isAutoField } from './prefill';
/** Local calendar boundaries retain legacy whole-day behavior unless a time is supplied. */
export function missionDateBoundary(date:string,timeZone:string,end=false,time?:string):string {
 if(!date)return '';
 const day=new Date(`${date}T00:00:00.000Z`);
 if(!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==date)throw new RuntimeFailure('invalid_arguments','Use a valid calendar date for the mission window.',400);
 if(time&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))throw new RuntimeFailure('invalid_arguments','Use a valid local time for the mission window.',400);
 if(time){const [hour,minute]=time.split(':').map(Number);day.setUTCHours(hour,minute);}else if(end)day.setUTCDate(day.getUTCDate()+1);
 const target=day.getTime();let instant=target;
 const formatter=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 for(let attempt=0;attempt<4;attempt++){
  const p=Object.fromEntries(formatter.formatToParts(instant).map(part=>[part.type,part.value]));
  const local=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute),Number(p.second));
  if(local===target)return new Date(instant-(end&&!time?1:0)).toISOString();
  instant+=target-local;
 }
 throw new RuntimeFailure('invalid_arguments','This local time does not exist in the selected time zone. Adjust the mission window.',400);
}
/** A suggested date enters the window only as an explicit pair. A single suggested date stays out. */
function activeBoundary(mission:Mission,field:'startDate'|'endDate'){
 const value=mission[field]??'';
 if(!value)return '';
 const suggested=isAutoField(mission,field)||isChatField(mission,field);
 if(suggested&&!(mission.startDate&&mission.endDate))return '';
 return value;
}
export function missionWindow(mission:Mission){
 const timeZone=mission.timeZone??'America/Los_Angeles';
 const start=missionDateBoundary(activeBoundary(mission,'startDate'),timeZone,false,mission.intake?.windowTimes?.start);
 const end=missionDateBoundary(activeBoundary(mission,'endDate'),timeZone,true,mission.intake?.windowTimes?.end);
 if(start&&end&&end<start)throw new RuntimeFailure('invalid_arguments','The end of the search window must be on or after its start.',400);
 return {start,end,timeZone};
}
