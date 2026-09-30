import {randomUUID} from 'node:crypto';
import {emptyMission} from '../lib/tracegrid/intelligence-types';
import {traceGridCaller} from '../lib/tracegrid/conductor/auth';
import {initialEvidenceGovernance} from '../lib/tracegrid/source-governance';
import type {Identity,Evidence,Invocation} from '../lib/tracegrid/runtime/contracts';
import type {Completion} from '../lib/tracegrid/runtime/persistence-types';
import type {StoredRun} from '../lib/tracegrid/conductor/contracts';
import {seedCommit} from './storage-fixtures';
import {administrator} from './runtime-fixtures';
export const dashboardNow=Date.parse('2026-09-29T15:30:00Z');
export function dashboardFixture(){
 const actor:Identity={...administrator,workspaceSessionId:'current-session'},state=seedCommit().state;
 const mission={...structuredClone(emptyMission),name:'Current ferry mission',description:'Review ferry service in Vancouver today.',confidence:90,searchTargets:[{kind:'place' as const,value:'Vancouver'}]};
 const run:StoredRun={caller:traceGridCaller(actor),workspaceSessionId:actor.workspaceSessionId,bodyDigest:'test',deadline:'2099-09-30T00:00:00Z',token:'DO_NOT_EXPOSE',taskIds:['task-live'],mission,input:{missionRequest:{objective:mission.description}} as StoredRun['input'],run:{id:'run-current',requestId:randomUUID(),createdAt:'2026-09-29T15:00:00Z',updatedAt:'2026-09-29T15:29:00Z',status:'collecting',stages:[{id:'planning',label:'Authorized collection plan',status:'completed'},{id:'collecting',label:'Provider collection',status:'running'},{id:'validating',label:'Validation',status:'pending'}],agents:[{id:'a3',name:'Browser Collector',task:'Collect current ferry service reports.',expertise:[],toolIds:['private-tool'],status:'Collecting'}],blockers:[]},workflow:{step:'collect',index:0,commands:[],plan:{tasks:[],gaps:['One requested source is unavailable.'],blockers:[]},review:{revision:1,digest:'test',scopeDigest:'test',createdAt:'2026-09-29T15:00:00Z',plan:{tasks:[],gaps:[],blockers:[]},analyticAssignment:[],toolBindings:[],messages:[{commandId:'message1',role:'conductor',text:'Review this proposal before collection.',at:'2026-09-29T15:00:00Z',revision:1}]}}};
 state.workspace.activeMissionId=run.run.id;state.workspace.draft=mission;state.conductorRuns=[run];
 state.tasks=[{id:'task-live',missionId:run.run.id,agentId:'a3',connectionId:'hidden-provider',toolId:'private-tool',arguments:{password:'DO_NOT_EXPOSE'},purpose:'collection',writeApproval:null,status:'finished'}];
 const invocation:Invocation={id:'inv-current',taskId:'task-live',missionId:run.run.id,agentId:'a3',connectionId:'hidden-provider',toolId:'private-tool',startedAt:'2026-09-29T15:10:00Z',finishedAt:'2026-09-29T15:11:00Z',durationMs:60000,status:'succeeded',externalRequestReference:null,error:null};
 const evidence:Evidence={id:'ev-current',invocationId:invocation.id,missionId:run.run.id,taskId:'task-live',agentId:'a3',connectionId:'hidden-provider',toolId:'private-tool',collectedAt:'2026-09-29T15:11:00Z',digest:'evidence-digest',data:{sourceUrl:'https://example.org/ferry',location:{lat:49.2827,lng:-123.1207},confidence:99,password:'DO_NOT_EXPOSE'},validation:'pending',governance:initialEvidenceGovernance('foreign-local')};
 state.invocations=[invocation];const completion:Completion={invocation,evidence:[evidence],handoff:{invocationId:invocation.id,missionId:run.run.id,taskId:'task-live',stage:'validation',outcome:'collected',evidenceIds:[evidence.id],error:null}};return {actor,state,run,completion,evidence};
}
