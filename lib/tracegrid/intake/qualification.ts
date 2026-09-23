import { descriptorKeys, qualificationModelSchema, type Qualification } from './contracts';
import type { Mission } from '../intelligence-types';
const unknown=/^(?:unknown|unsure|not sure|not provided|not specified|none|n\/?a|tbd|anywhere|no preference|unspecified)[.!?]?$/i;
const clean=(value:string)=>value.replace(/\s+/g,' ').trim();
const hasQuote=(haystack:string,quote:string)=>clean(quote).length>=3&&clean(haystack).toLowerCase().includes(clean(quote).toLowerCase());
export function missionRequestText(mission:Mission){
 return [mission.description,mission.keywords?.length?`Keywords: ${mission.keywords.join(', ')}`:'',...descriptorKeys.flatMap(key=>mission.intake?.details?.[key]?.trim()?[`${key[0].toUpperCase()+key.slice(1)}: ${mission.intake.details[key].trim()}`]:[]),...(mission.intake?.messages??[]).filter(message=>message.role==='user').map(message=>message.content)].filter(Boolean).join('\n\n');
}
export function sourceText(mission:Mission){return mission.contentSource?.inputPurpose==='mission-request'?'':mission.contentSource?.text??mission.supportingMaterial??'';}
export function scopeText(mission:Mission){return mission.startDate||mission.endDate?`${mission.startDate||'open start'} to ${mission.endDate||'open end'} (${mission.timeZone??'America/Los_Angeles'})`:'';}
/** The server verifies every quoted cue. Unknowns, retrieval timestamps and model guesses never count. */
export function groundQualification(value:unknown,mission:Mission):Qualification{
 const parsed=qualificationModelSchema.parse(value);const request=missionRequestText(mission);const source=sourceText(mission);const scope=scopeText(mission);const descriptors={...parsed.descriptors};
 for(const key of descriptorKeys){
  const explicit=mission.intake?.details?.[key]?.trim();
  if(explicit){descriptors[key]=unknown.test(explicit)?null:{value:explicit.slice(0,600),quote:explicit,origin:'request'};continue;}
  const item=descriptors[key];if(!item)continue;
  const corpus=item.origin==='request'?request:item.origin==='source'?source:key==='when'?scope:'';
  if(unknown.test(item.value.trim())||!hasQuote(corpus,item.quote))descriptors[key]=null;
 }
 if(!mission.intake?.details?.when?.trim()&&scope&&!descriptors.when)descriptors.when={value:scope,quote:scope,origin:'scope'};
 const objective=parsed.objective&&parsed.objectiveQuote&&hasQuote(request,parsed.objectiveQuote)&&!unknown.test(parsed.objective)?parsed.objective:null;
 const count=descriptorKeys.filter(key=>descriptors[key]).length;const missing=descriptorKeys.filter(key=>!descriptors[key]);const ready=Boolean(objective)&&count>=3;
 const questions:Record<typeof descriptorKeys[number],string>={who:'Who should this mission examine?',what:'What activity, issue or change should be examined?',when:'What time period matters?',where:'Which location or market should the mission cover?',why:'Which decision or outcome should this inform?'};
 const clarifications=[...(!objective?['What should TraceGrid investigate or produce for you?']:[]),...missing.slice(0,Math.max(0,3-count)).map(key=>questions[key])];
 return {...parsed,descriptors,objective,objectiveQuote:objective?parsed.objectiveQuote:null,count,missing,ready,clarifications,answer:ready?`The objective is clear and ${count} of 5 details are grounded. You can refine the mission further or continue.`:clarifications.join(' ')};
}
/** Changes to intent, sources, scope, requested outputs or skills invalidate prior qualification/prompt receipts. */
export function intakeSnapshot(mission:Mission){return {...mission,intake:{axiomEnabled:mission.intake?.axiomEnabled??false,details:mission.intake?.details??{},messages:(mission.intake?.messages??[]).filter(message=>message.role==='user')},contentSource:mission.contentSource??null,supportingMaterial:mission.supportingMaterial??''};}
