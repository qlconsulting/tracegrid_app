import {randomUUID} from 'node:crypto';
import {createDurableStore} from '../lib/tracegrid/runtime/durable-store';
import type {Commit,Journal} from '../lib/tracegrid/runtime/persistence-types';
import type {ToolAdapter} from '../lib/tracegrid/runtime/contracts';
import {createInteractiveConductor} from '../lib/tracegrid/conductor/interactive';
import {createMissionHandlers} from '../lib/tracegrid/conductor/local-handler';
import {traceGridCaller} from '../lib/tracegrid/conductor/auth';
import {localMissionInput} from '../lib/tracegrid/conductor/local-input';
import type {ConductorClients,Phase,CognitiveContext} from '../lib/tracegrid/conductor/service';
import type {Mission} from '../lib/tracegrid/intelligence-types';
import {administrator} from './runtime-fixtures';
import {seedCommit} from './storage-fixtures';
import {controlledLearning} from './learning-fixtures';

export const owner=administrator;
export const ownerCaller=traceGridCaller(owner);
export const reviewMission:Mission={name:'Owner-reviewed mission',description:'Assess the public research report to inform the team decision.',priority:'High',focus:['Documents'],startDate:'',endDate:'',confidence:85,features:{evidence:true},timeZone:'America/Los_Angeles'};
const source={url:'https://evidence.example.org/report',text:'The public research program launched in September.'};
export function planEnvironment(override?:(phase:Phase,payload:any,context:CognitiveContext)=>unknown) {
  const rows:Commit[]=[seedCommit()],seed=rows[0].state;seed.tools[0].approvedForHarmlessTest=false;seed.grants=[];seed.toolAccess=[{scope:'connection:connection-1',agentId:'agent-1',enabled:true}];
  for(const id of ['a1','a2','a6','a8','a9','a10','a11','a12'])seed.agents.push({id,name:`Agent ${id}`,role:id==='a2'?'Planning':'Review',enabled:true,missionIds:[],configuration:{}});
  const learning=controlledLearning(seed.agents.map(agent=>agent.id));
  const journal:Journal={async head(){return structuredClone(rows.at(-1)!);},async append(commit){if(commit.version!==rows.at(-1)!.version+1)throw Error('CAS collision');rows.push(structuredClone(commit));},async completions(id){return structuredClone(rows.flatMap(row=>row.completion&&(!id||row.completion.invocation.id===id)?[row.completion]:[]));}};
  const store=createDurableStore(journal,learning);let calls=0;const generations:{phase:string;agentId:string;payload?:unknown}[]=[];
  const proposal={tasks:[{agentId:'agent-1',toolId:seed.tools[0].id,task:'Collect the selected public research report for assessment.',sources:['web']}],gaps:[],blockers:[]};
  const clients:ConductorClients={blockers:()=>[],async artifacts(context){generations.push({phase:'specify',agentId:context.agent.id});const now=new Date().toISOString();return {system:`System ${context.agent.id}`,doctrine:'Use assigned inputs only.',spec:'Use reviewed tools and preserve evidence.',model:'controlled',generatedAt:now,appliedAt:now};},async generate(phase,payload:any,context){generations.push({phase,agentId:context.agent.id,payload});const custom=await override?.(phase,payload,context);if(custom!==undefined)return custom;
    if(phase==='plan')return structuredClone(proposal);
    if(phase==='plan-review')return {action:'answer',scope:'within',message:'This proposal gathers the selected sources. Use the separate acceptance button when ready.',plan:null};
    if(phase==='arguments')return {arguments:{query:'public research program'}};
    if(phase==='validate')return {passed:true,findings:payload.evidence.map((item:any)=>({evidenceId:item.id,relevant:true,quote:source.text,sourceUrl:source.url,sourceCategory:'web',publishedAt:null,publishedAtQuote:null,governance:{claim:source.text,sourceWeight:'Moderate',weightingRationale:'Original source directly describes its own program.',evidenceStatus:'Validated',independenceStatus:'Unknown',validationStatus:'Validated',confidenceContribution:'Slightly Increases'}})),issues:[]};
    if(phase==='analyze')return {report:'Controlled original-source analysis.',extractionEvidenceIds:(payload.evidence??[payload.originalSource]).map((item:any)=>item.id),artifacts:[]};
    if(phase==='consolidate')return {summary:'Reviewed public research finding.',sections:Object.entries(context.input.features).filter(([key,on])=>on&&key!=='export').map(([feature])=>({feature,title:feature,content:source.text,evidenceIds:payload.evidence.map((item:any)=>item.id)})),gaps:[]};
    return {passed:true,issues:[],evidenceIds:payload.result.evidence.map((item:any)=>item.id)};
  }};
  const adapter:ToolAdapter={async check(){throw Error('No discovery');},async execute(_connection,_tool,_args,permit){await permit.beforeDispatch();calls++;return {data:source};}};
  const adapters={mcp:adapter,api:adapter,managed:adapter};const service=createInteractiveConductor({store,clients,adapters});
  return {rows,store,journal,learning,clients,adapters,service,proposal,generations,get state(){return rows.at(-1)!.state;},get calls(){return calls;},handlers:createMissionHandlers({authenticate:async()=>owner,store,service})};
}
export async function beginReview(env:ReturnType<typeof planEnvironment>,mission=reviewMission) {
  const input=localMissionInput(mission);input.missionRequest.searchScope={...input.missionRequest.searchScope!,mode:'selected',sources:['web']};
  const id=(await env.store.conductorBegin(ownerCaller,randomUUID(),randomUUID(),input,mission)).record.run.id;
  await env.store.conductorConfigure(ownerCaller,id,randomUUID(),0,{action:'choose-conductor',mode:'standard'},owner);
  return id;
}
export async function toReview(env:ReturnType<typeof planEnvironment>,id:string) {
  let view=await env.service.view(ownerCaller,id);
  if(view.execution==='conductor-configuration'&&view.specificationSetup?.mode==='choice'){
    await env.store.conductorConfigure(ownerCaller,id,randomUUID(),view.specificationSetup.revision,{action:'choose-conductor',mode:'standard'},owner);
    view=await env.service.view(ownerCaller,id);
  }
  for(let i=0;i<8&&view.execution==='ready';i++)view=await env.service.advance(ownerCaller,id,randomUUID());
  return view;
}
export function browserCommand(body:unknown){return new Request('https://tracegrid.example.org/api/missions',{method:'POST',headers:{'Content-Type':'application/json','sec-fetch-site':'same-origin'},body:JSON.stringify(body)});}
export async function acceptReview(env:ReturnType<typeof planEnvironment>,id:string) {
  const review=(await env.service.view(ownerCaller,id)).planReview!;
  await env.store.conductorAcceptPlan(ownerCaller,id,randomUUID(),review.revision,review.digest,owner);
}
