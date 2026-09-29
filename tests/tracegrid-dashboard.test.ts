import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dashboardSnapshot,currentDashboardRun} from '../lib/tracegrid/dashboard/projection';
import {createDashboardHandler} from '../lib/tracegrid/dashboard/handler';
import type {Identity} from '../lib/tracegrid/runtime/contracts';
import type {RuntimeState} from '../lib/tracegrid/runtime/persistence-types';
import {dashboardFixture as fixture,dashboardNow as now} from './dashboard-fixtures';
test('blank sessions stay empty despite historical missions, evidence and filled drafts',()=>{
 const {actor,state,completion}=fixture();state.workspace.activeMissionId=null;
 const result=dashboardSnapshot(state,actor,[completion],now);assert.equal(result.mission,null);for(const key of ['performanceSeries','agentRows','feedEvents','mapSignals','chatLogs','timelineEvents'] as const)assert.deepEqual(result[key],[]);assert.equal(result.collected24h,0);
});
test('exact owner, app, base, active mission and session must match; ended runs are excluded',()=>{
 for(const mutate of [(s:RuntimeState)=>{s.conductorRuns![0].workspaceSessionId='old';},(s:RuntimeState)=>{s.conductorRuns![0].caller.subject='foreign';},(s:RuntimeState)=>{s.conductorRuns![0].caller.appId='other-app';},(s:RuntimeState)=>{s.conductorRuns![0].caller.baseId='other-base';},(s:RuntimeState)=>{s.workspace.activeMissionId='saved-reference';},(s:RuntimeState)=>{s.conductorRuns![0].lifecycle={status:'Complete',ended:true,persistedAt:'2026-09-29T15:00:00Z',completedAt:null,workspaceResetAt:null};}]){const {actor,state,completion}=fixture();mutate(state);assert.equal(currentDashboardRun(state,actor),null);assert.equal(dashboardSnapshot(state,actor,[completion],now).mission,null);}
 const {actor,state}=fixture();delete actor.workspaceSessionId;assert.equal(currentDashboardRun(state,actor),null);
});
test('live records map to deduplicated counts, sources, tasks, phases, conversation and explicit coordinates without mutation',()=>{
 const {actor,state,run,completion,evidence}=fixture();run.collection=[evidence];const before=structuredClone(state),r=dashboardSnapshot(state,actor,[completion],now);
 assert.deepEqual(r.mission?.metrics.map(m=>m.value),['—','1','1','1']);assert.equal(r.collected24h,1);assert.equal(r.performanceSeries.reduce((sum,i)=>sum+i.value,0),1);assert.equal(r.sourceCount,1);assert.equal(r.sourceCategories,1);assert.equal(r.agentRows[0].jobs,0);assert.equal(r.agentRows[0].completed,1);assert.equal(r.feedEvents.length,2);assert.equal(r.mapSignals.length,1);assert.equal(r.mapSignals[0].lat,49.2827);assert.equal(r.mapSignals[0].sourceGroup,'media');assert.deepEqual(r.mapArcs,[]);assert.equal(r.chatLogs[0].text,'Review this proposal before collection.');assert.equal(r.timelineEvents[1].progress,null);assert.equal(r.timelineEvents[1].status,'active');assert.equal(r.alerts.gaps,1);assert.equal(r.alerts.pendingValidation,1);assert.deepEqual(state,before);
 for(const value of ['DO_NOT_EXPOSE','private-tool','hidden-provider'])assert(!JSON.stringify(r).includes(value));
});
test('other runs, intake retrieval, failed calls and mismatched evidence provenance never become signals',()=>{
 const {actor,state,completion}=fixture(),old=structuredClone(completion);old.invocation.id='old';old.invocation.missionId='run-old';old.evidence[0].id='old-evidence';old.evidence[0].missionId='run-old';
 const failed=structuredClone(completion);failed.invocation.id='failed';failed.invocation.status='failed';failed.evidence[0].id='invalid-evidence';failed.evidence[0].invocationId='failed';
 const r=dashboardSnapshot(state,actor,[completion,old,failed],now);assert.equal(r.mission?.metrics[1].value,'1');assert.equal(r.alerts.failures,1);assert.equal(r.mission?.metrics[3].value,'2');assert(r.feedEvents.every(i=>!i.id.includes('old')));
 completion.evidence[0].agentId='different-agent';assert.equal(dashboardSnapshot(state,actor,[completion],now).mapSignals.length,0);
 state.tasks[0].purpose='source-retrieval';assert.equal(dashboardSnapshot(state,actor,[completion],now).mission?.metrics[3].value,'0');
});
test('unlocated evidence remains counted; malformed, inferred and out-of-range locations are not plotted',()=>{
 for(const data of [{location:{lat:'49.2',lng:'-123.1'},url:'https://example.org'},{location:{lat:91,lng:0},url:'https://example.org'},{location:{lat:0,lng:Infinity},url:'https://example.org'},{location:{lat:null,lng:null},url:'https://example.org'},{location:{lat:49,lng:-123},url:'javascript:alert(1)'},{location:{lat:49,lng:-123},url:'https://user:password@example.org'},{region:'Vancouver',url:'https://example.org'},{location:{lat:49,lng:-123}}]){const {actor,state,completion}=fixture();completion.evidence[0].data=data;const r=dashboardSnapshot(state,actor,[completion],now);assert.equal(r.mapSignals.length,0);assert.equal(r.alerts.unmappedEvidence,1);assert.equal(r.mission?.metrics[1].value,'1');}
});
test('chart only counts timestamped evidence within its UTC window',()=>{
 const {actor,state,completion}=fixture();for(const timestamp of ['2026-09-20T01:00:00Z','2026-10-01T01:00:00Z','invalid']){completion.evidence[0].collectedAt=timestamp;assert.equal(dashboardSnapshot(state,actor,[completion],now).collected24h,0);}
});
test('read-only endpoint authenticates, skips completion reads for blank sessions and suppresses internal errors',async()=>{
 const {actor,state,completion}=fixture();let heads=0,reads=0;const deps={authenticate:async()=>actor as Identity|null,snapshot:async()=>{heads++;return state;},completions:async()=>{reads++;return [completion];}};
 const handler=createDashboardHandler(deps),request=new Request('https://tracegrid.test/api/dashboard');let response=await handler(request);assert.equal(response.status,200);assert.match(response.headers.get('Cache-Control')!,/private, no-store/);assert.match(response.headers.get('Vary')!,/Cookie/);assert.equal((await response.json()).mission.id,'run-current');assert.equal(reads,1);
 state.workspace.activeMissionId=null;response=await handler(request);assert.equal((await response.json()).mission,null);assert.equal(reads,1);
 deps.authenticate=async()=>null;assert.equal((await handler(request)).status,401);assert.equal(heads,2);
 deps.authenticate=async()=>actor;deps.snapshot=async()=>{throw Error('DO_NOT_EXPOSE');};response=await handler(request);assert.equal(response.status,503);assert(!JSON.stringify(await response.json()).includes('DO_NOT_EXPOSE'));
});
