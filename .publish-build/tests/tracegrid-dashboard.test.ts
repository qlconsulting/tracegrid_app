import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dashboardSnapshot,currentDashboardRun} from '../lib/tracegrid/dashboard/projection';
import {createDashboardHandler} from '../lib/tracegrid/dashboard/handler';
import {dashboardPollArrival,dashboardPollDelay,dashboardPollResume} from '../lib/tracegrid/dashboard/poll';
import {holdGlobePlot} from '../lib/tracegrid/dashboard/globe-plot';
import {dashboardStyles} from '../components/tracegrid/dashboard/styles';
import type {Identity} from '../lib/tracegrid/runtime/contracts';
import type {RuntimeState} from '../lib/tracegrid/runtime/persistence-types';
import {dashboardFixture as fixture,dashboardNow as now} from './dashboard-fixtures';
import {agentHandoff} from '../lib/tracegrid/runtime/agent-handoff';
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
 assert.deepEqual(r.mission?.metrics.map(m=>m.value),['—','1','1','1']);assert.equal(r.collected24h,1);assert.equal(r.performanceSeries.reduce((sum,i)=>sum+i.value,0),1);assert.equal(r.sourceCount,1);assert.equal(r.sourceCategories,1);assert.equal(r.agentRows[0].jobs,0);assert.equal(r.agentRows[0].completed,1);assert.equal(r.feedEvents.length,2);assert.equal(r.mapSignals.length,1);assert.equal(r.mapSignals[0].lat,49.2827);assert.equal(r.mapSignals[0].sourceGroup,'media');assert.equal(r.mapZones.length,1);assert.equal(r.mapZones[0].count,1);assert.equal(r.mapZones[0].lat,49.2827);assert.deepEqual(r.mapArcs,[]);assert.equal(r.chatLogs[0].text,'Review this proposal before collection.');assert.equal(r.timelineEvents[1].progress,null);assert.equal(r.timelineEvents[1].status,'active');assert.equal(r.alerts.gaps,1);assert.equal(r.alerts.pendingValidation,1);assert.deepEqual(state,before);
 for(const value of ['DO_NOT_EXPOSE','private-tool','hidden-provider'])assert(!JSON.stringify(r).includes(value));
});
test('other runs, intake retrieval, failed calls and mismatched evidence provenance never become signals',()=>{
 const {actor,state,completion}=fixture(),old=structuredClone(completion);old.invocation.id='old';old.invocation.missionId='run-old';old.evidence[0].id='old-evidence';old.evidence[0].missionId='run-old';
 const failed=structuredClone(completion);failed.invocation.id='failed';failed.invocation.status='failed';failed.evidence[0].id='invalid-evidence';failed.evidence[0].invocationId='failed';
 const r=dashboardSnapshot(state,actor,[completion,old,failed],now);assert.equal(r.mission?.metrics[1].value,'1');assert.equal(r.alerts.failures,1);assert.equal(r.mission?.metrics[3].value,'2');assert(r.feedEvents.every(i=>!i.id.includes('old')));
 completion.evidence[0].agentId='different-agent';assert.equal(dashboardSnapshot(state,actor,[completion],now).mapSignals.length,0);
 state.tasks[0].purpose='source-retrieval';assert.equal(dashboardSnapshot(state,actor,[completion],now).mission?.metrics[3].value,'0');
});
test('unlocated evidence remains counted; malformed and out-of-range locations are not plotted',()=>{
 for(const data of [{location:{lat:'49.2',lng:'-123.1'},url:'https://example.org'},{location:{lat:91,lng:0},url:'https://example.org'},{location:{lat:0,lng:Infinity},url:'https://example.org'},{location:{lat:null,lng:null},url:'https://example.org'},{location:{lat:49,lng:-123},url:'javascript:alert(1)'},{location:{lat:49,lng:-123},url:'https://user:password@example.org'},{location:{lat:49,lng:-123}},{query:{country:'us'},web:{results:[{title:'Market roundup',url:'https://example.org/markets'}]}}]){const {actor,state,completion}=fixture();completion.evidence[0].data=data;const r=dashboardSnapshot(state,actor,[completion],now);assert.equal(r.mapSignals.length,0);assert.equal(r.alerts.unmappedEvidence,1);assert.equal(r.mission?.metrics[1].value,'1');}
});
test('a place named in the source\'s own text is plotted, and the feed names that source',()=>{
 const {actor,state,completion}=fixture();
 completion.evidence[0].data={region:'Vancouver',url:'https://example.org/ferry'};
 let r=dashboardSnapshot(state,actor,[completion],now);
 assert.equal(r.mapSignals.length,1);assert.equal(r.mapSignals[0].lat,49.28);assert.equal(r.alerts.unmappedEvidence,0);
 assert.match(r.feedEvents.find(item=>item.kind==='evidence')?.label??'',/example\.org/);
 completion.evidence[0].data={query:{country:'us'},web:{results:[{title:'The Kyiv Independent — News from Ukraine',url:'https://kyivindependent.com/story',profile:{name:'The Kyiv Independent'}}]}};
 r=dashboardSnapshot(state,actor,[completion],now);
 // Kyiv appears only inside the outlet's name, which is removed before places are read; the title itself names Ukraine.
 assert.equal(r.mapSignals.length,1);assert.equal(r.mapSignals[0].lat,48.38);assert.match(r.mapSignals[0].label,/Kyiv Independent/);
 assert.match(r.feedEvents.find(item=>item.kind==='evidence')?.label??'',/Kyiv Independent/);
 assert.equal(r.mission?.metrics[3].trend,'0 in this step');
});
test('an outlet name or catalog country alone does not place a point',()=>{
 for(const data of [{url:'https://www.washingtonpost.com/story',publisher:'The Washington Post',title:'Budget talks stall again - The Washington Post'},{url:'https://kyivindependent.com/story',title:'The Kyiv Independent',profile:{name:'The Kyiv Independent'}},{url:'https://kyivindependent.com/story',title:'Grain exports resume',profile:{name:'The Kyiv Independent'}}]){
  const {actor,state,completion}=fixture();completion.evidence[0].data=data;const r=dashboardSnapshot(state,actor,[completion],now);
  assert.equal(r.mapSignals.length,0);assert.equal(r.alerts.unmappedEvidence,1);
 }
});
test('running means the current step, and earlier unfinished records stay separate',()=>{
 const {actor,state,completion}=fixture();
 state.invocations[0].status='running';state.invocations[0].startedAt='2026-09-29T15:00:00Z';state.invocations[0].finishedAt=null;
 state.conductorRuns![0].workflow!.activeCommand={id:'command-live',until:'2099-09-30T00:00:00Z',startedAt:'2026-09-29T15:20:00Z'};
 const trend=dashboardSnapshot(state,actor,[completion],now).mission?.metrics[3].trend;
 assert.equal(trend,'0 in this step · 1 unfinished earlier');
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
test('an unchanged journal revision does not reread the mission projection or its completion history',async()=>{
 const {actor,state,completion}=fixture();let snapshots=0,reads=0,revisions=0;
 const handler=createDashboardHandler({authenticate:async()=>actor,snapshot:async()=>{snapshots++;return state;},completions:async()=>{reads++;return [completion];},revision:async()=>{revisions++;return 4;}});
 const same=await handler(new Request('https://tracegrid.test/api/dashboard',{headers:{'If-None-Match':'"4"'}}));
 assert.equal(same.status,304);assert.equal(same.headers.get('etag'),'"4"');assert.equal(snapshots,0);assert.equal(reads,0);assert.equal(revisions,1);
 const changed=await handler(new Request('https://tracegrid.test/api/dashboard',{headers:{'If-None-Match':'"3"'}}));
 assert.equal(changed.status,200);assert.equal(changed.headers.get('etag'),'"4"');const changedBody=await changed.json();assert.equal(changedBody.mission.id,'run-current');assert.equal(changedBody.revision,4);assert.equal(changedBody.mapZones.length,1);for(const key of ['invocations','tasks','completions','tools'])assert.equal(key in changedBody,false);assert.equal(snapshots,1);assert.equal(reads,1);assert.equal(revisions,2);
});
test('completion history waits until the current run has collection tasks',async()=>{
 const {actor,state}=fixture();state.tasks[0].purpose='source-retrieval';let reads=0;
 const handler=createDashboardHandler({authenticate:async()=>actor,snapshot:async()=>state,completions:async()=>{reads++;return [];}});
 const body=await (await handler(new Request('https://tracegrid.test/api/dashboard'))).json();
 assert.equal(body.mission.id,'run-current');assert.equal(body.mission.metrics[3].value,'0');assert.equal(body.mission.metrics[1].value,'0');assert.equal(reads,0);
});
test('dashboard polling follows mission activity without stacking storage failures',()=>{
 for(const status of ['collecting','validating','consolidating','specifying'])assert.equal(dashboardPollDelay(status,false),2000);
 for(const status of ['accepted','planning','completed','blocked','failed',undefined])assert.equal(dashboardPollDelay(status,false),5000);
 assert.equal(dashboardPollDelay('collecting',true),15000);assert.equal(dashboardPollDelay('collecting',false,503),15000);assert.equal(dashboardPollDelay('collecting',false,429),15000);
 assert.deepEqual(dashboardPollArrival(false,false),{action:'check'});
 assert.deepEqual(dashboardPollArrival(true,false),{action:'wait',delay:15000});
 assert.deepEqual(dashboardPollArrival(false,true),{action:'queue'});
 assert.deepEqual(dashboardPollArrival(true,true),{action:'queue'});
 assert.equal(dashboardPollResume('collecting',false,0,false),2000);
 assert.equal(dashboardPollResume('planning',false,0,false),5000);
 assert.equal(dashboardPollResume('collecting',false,304,false),2000);
 assert.equal(dashboardPollResume('collecting',true,0,true),15000);
 assert.equal(dashboardPollResume('collecting',false,503,true),15000);
 assert.equal(dashboardPollResume('collecting',false,429,true),15000);
 assert.equal(dashboardPollResume('collecting',false,0,true),0);
 assert.equal(dashboardPollDelay('collecting',false,0,7999),2000);
 assert.equal(dashboardPollDelay('collecting',false,0,8000),5000);
 assert.equal(dashboardPollDelay('collecting',true,0,8000),15000);
 assert.equal(dashboardPollDelay('planning',false,0,8000),5000);
 assert.equal(dashboardPollResume('collecting',false,0,true,8000),5000);
 assert.equal(dashboardPollResume('collecting',false,429,true,8000),15000);
});
test('the globe keeps one coordinate array until the server confirms a new revision',()=>{
 const first=[{id:'a',lat:1,lng:2,type:'web',sourceGroup:'media',volume:1}],zones=[{lat:1,lng:2,volume:1,count:1,type:'web',intensity:1}],arcs:{sourceGroup?:string}[]=[];
 const held=holdGlobePlot(4,'',first,zones,arcs,null);
 const again=holdGlobePlot(4,'',[{id:'b',lat:9,lng:9,type:'web',sourceGroup:'social',volume:1}],zones,arcs,held);
 assert.equal(again,held);assert.equal(again.points,first);
 const next=holdGlobePlot(5,'',[{id:'b',lat:9,lng:9,type:'web',sourceGroup:'social',volume:1}],zones,arcs,held);
 assert.notEqual(next,held);assert.equal(next.points[0].id,'b');assert.equal(next.zones,zones);
 const filtered=holdGlobePlot(5,'social',next.points,zones,arcs,next);
 assert.equal(filtered.points.length,1);assert.equal(filtered.points[0].id,'b');
 const filteredAgain=holdGlobePlot(5,'social',[{id:'c',lat:3,lng:4,type:'web',sourceGroup:'social',volume:1}],zones,arcs,filtered);
 assert.equal(filteredAgain,filtered);
});
test('the live feed shows a handed signal before the rest of the wave, and a later agent move',()=>{
 const {actor,state}=fixture();
 const early=agentHandoff({id:'handoff-a3',missionId:'run-current',taskId:'task-live',agentId:'a3',phase:'collection',status:'succeeded'});
 const later=agentHandoff({id:'handoff-a6',missionId:'run-current',taskId:'task-live',agentId:'a6',phase:'validation',status:'succeeded'});
 later.at=new Date(Date.parse(early.at)+1000).toISOString();
 const other=agentHandoff({id:'handoff-other',missionId:'run-old',taskId:'task-old',agentId:'a11',phase:'qa',status:'succeeded'});
 state.agentHandoffs=[early,later,other];
 state.conductorRuns![0].run.status='collecting';
 const feed=dashboardSnapshot(state,actor,[],now).feedEvents.filter(item=>item.id.startsWith('handoff:'));
 assert.deepEqual(feed.map(item=>item.label),['Signal with Validation','Signal with Browser Collector']);
 assert.equal(feed.every(item=>item.status==='Handed on'),true);
 assert.equal(feed.some(item=>item.id.includes('other')),false);
 assert.equal(dashboardSnapshot(state,actor,[],now).mission?.status,'collecting');
});
test('the live feed container uses a fixed table layout',()=>{
 assert.match(dashboardStyles,/table-layout:fixed/);
 assert.match(dashboardStyles,/\[&_\.alert-rule\]:[^\"]*contain:layout/);
});
