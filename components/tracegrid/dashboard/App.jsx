'use client';
import {memo,useMemo,useState} from 'react';
import dynamic from 'next/dynamic';
import { dashboardStyles } from './styles';
import { useDashboardAnimations } from './useDashboardAnimations';
import MissionProfileView from './components/MissionProfile';
import AgentGridView from './components/AgentGrid';
import TaskFiltersView from './components/TaskFilters';
import TelemetryAlertRulesView from './components/TelemetryAlertRules';
import LiveFeedView from './components/LiveFeed';
import MissionTimelineView from './components/MissionTimeline';
import { useDashboardStream } from './data/useDashboardStream';
import {RefreshCw,Radio} from 'lucide-react';
import {TraceGridMark} from '@/components/tracegrid/brand';
const MissionProfile=memo(MissionProfileView);
const AgentGrid=memo(AgentGridView);
const TaskFilters=memo(TaskFiltersView);
const TelemetryAlertRules=memo(TelemetryAlertRulesView);
const LiveFeed=memo(LiveFeedView);
const MissionTimeline=memo(MissionTimelineView);
const panelFallback=className=>function DashboardPanelFallback(){return <div className={className} aria-hidden="true"/>;};
const PerformanceAnalytics=dynamic(()=>import('./components/PerformanceAnalytics'),{ssr:false,loading:panelFallback('performance-panel')});
const IntelligenceMap=dynamic(()=>import('./components/IntelligenceMap'),{ssr:false,loading:panelFallback('map-panel')});
function App(){
 const dashboard=useDashboardStream(),animationRoot=useDashboardAnimations();
 const [filters,setFilters]=useState(['task','evidence','agent']);
 const feedEvents=useMemo(()=>dashboard.feedEvents.filter(event=>filters.includes(event.kind)),[dashboard.feedEvents,filters]);
 const state=dashboard.connection==='connected'?'LIVE MISSION DATA':dashboard.connection==='connecting'?'READING MISSION DATA':dashboard.connection==='error'?'DATA UNAVAILABLE':'AWAITING MISSION';
 return <div ref={animationRoot} className={`app-shell @container ${dashboardStyles}`} data-dashboard="live">
 <header className="app-header"><div className="flex items-center gap-3"><TraceGridMark size="lg" transparent priority/><div><b className="text-base font-bold tracking-wider text-white">TRACE<span className="text-cyan-400">GRID</span></b><small className="mt-0.5 block text-[8px] tracking-[.2em] text-slate-500">MISSION OPERATIONS</small></div></div><div className="system-state"><span><Radio size={12}/>{state}</span><button type="button" onClick={dashboard.refresh} className="icon-button" aria-label="Refresh dashboard"><RefreshCw size={16}/></button></div></header>
 <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-[11px] text-slate-400"><span>Current session only · Saved checks: 2s live, 5s idle, 15s hidden or delayed</span><span>{dashboard.observedAt?`Checked ${new Date(dashboard.observedAt).toLocaleTimeString()}`:'No mission data yet'}</span></div>
 {dashboard.error&&<p role="alert" className="rounded border border-amber-500/30 p-3 text-xs text-amber-200">{dashboard.error}</p>}
 <main className="dashboard">
 <MissionProfile mission={dashboard.mission} connection={dashboard.connection}/>
 <PerformanceAnalytics series={dashboard.performanceSeries} total={dashboard.collected24h} sourceCount={dashboard.sourceCount} sourceCategories={dashboard.sourceCategories} connection={dashboard.connection}/>
 <div className="left-stack"><AgentGrid key={`agents:${dashboard.mission?.id??'empty'}`} agents={dashboard.agentRows} connection={dashboard.connection}/><TaskFilters value={filters} onChange={setFilters}/><TelemetryAlertRules key={`alerts:${dashboard.mission?.id??'empty'}`} connection={dashboard.connection} alerts={dashboard.alerts}/></div>
 <IntelligenceMap key={`map:${dashboard.mission?.id??'empty'}`} signals={dashboard.mapSignals} arcs={dashboard.mapArcs} zones={dashboard.mapZones} devicePositions={dashboard.devicePositions} revision={dashboard.revision} chatLogs={dashboard.chatLogs} connection={dashboard.connection} region={dashboard.mission?.region} unmappedEvidence={dashboard.alerts.unmappedEvidence}/>
 <LiveFeed key={`feed:${dashboard.mission?.id??'empty'}`} events={feedEvents} connection={dashboard.connection}/>
 <MissionTimeline key={`timeline:${dashboard.mission?.id??'empty'}`} events={dashboard.timelineEvents} connection={dashboard.connection}/>
 </main></div>;
}
export default App;
