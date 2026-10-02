'use client';
import {useState} from 'react';
import dynamic from 'next/dynamic';
import { dashboardStyles } from './styles';
import { useDashboardAnimations } from './useDashboardAnimations';
import MissionProfile from './components/MissionProfile';
import AgentGrid from './components/AgentGrid';
import TaskFilters from './components/TaskFilters';
import TelemetryAlertRules from './components/TelemetryAlertRules';
import LiveFeed from './components/LiveFeed';
import MissionTimeline from './components/MissionTimeline';
import { useDashboardStream } from './data/useDashboardStream';
import {RefreshCw,Radio} from 'lucide-react';
import {TraceGridMark} from '@/components/tracegrid/brand';
const panelFallback=className=>function DashboardPanelFallback(){return <div className={className} aria-hidden="true"/>;};
const PerformanceAnalytics=dynamic(()=>import('./components/PerformanceAnalytics'),{ssr:false,loading:panelFallback('performance-panel')});
const IntelligenceMap=dynamic(()=>import('./components/IntelligenceMap'),{ssr:false,loading:panelFallback('map-panel')});
function App(){
 const dashboard=useDashboardStream(),animationRoot=useDashboardAnimations();
 const [filters,setFilters]=useState(['task','evidence','agent']);
 const state=dashboard.connection==='connected'?'LIVE MISSION DATA':dashboard.connection==='connecting'?'READING MISSION DATA':dashboard.connection==='error'?'DATA UNAVAILABLE':'AWAITING MISSION';
 return <div ref={animationRoot} className={`app-shell @container ${dashboardStyles}`} data-dashboard="live">
 <header className="app-header"><div className="flex items-center gap-3"><TraceGridMark size="lg" transparent priority/><div><b className="text-base font-bold tracking-wider text-white">TRACE<span className="text-cyan-400">GRID</span></b><small className="mt-0.5 block text-[8px] tracking-[.2em] text-slate-500">MISSION OPERATIONS</small></div></div><div className="system-state"><span><Radio size={12}/>{state}</span><button type="button" onClick={dashboard.refresh} className="icon-button" aria-label="Refresh dashboard"><RefreshCw size={16}/></button></div></header>
 <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-[11px] text-slate-400"><span>Current session only · Saved mission updates every 5 seconds</span><span>{dashboard.observedAt?`Checked ${new Date(dashboard.observedAt).toLocaleTimeString()}`:'No mission data yet'}</span></div>
 {dashboard.error&&<p role="alert" className="rounded border border-amber-500/30 p-3 text-xs text-amber-200">{dashboard.error}</p>}
 <main className="dashboard">
 <MissionProfile mission={dashboard.mission} connection={dashboard.connection}/>
 <PerformanceAnalytics series={dashboard.performanceSeries} total={dashboard.collected24h} sourceCount={dashboard.sourceCount} sourceCategories={dashboard.sourceCategories} connection={dashboard.connection}/>
 <div className="left-stack"><AgentGrid key={`agents:${dashboard.mission?.id??'empty'}`} agents={dashboard.agentRows} connection={dashboard.connection}/><TaskFilters value={filters} onChange={setFilters}/><TelemetryAlertRules key={`alerts:${dashboard.mission?.id??'empty'}`} connection={dashboard.connection} alerts={dashboard.alerts}/></div>
 <IntelligenceMap key={`map:${dashboard.mission?.id??'empty'}`} signals={dashboard.mapSignals} arcs={dashboard.mapArcs} chatLogs={dashboard.chatLogs} connection={dashboard.connection} region={dashboard.mission?.region} unmappedEvidence={dashboard.alerts.unmappedEvidence}/>
 <LiveFeed key={`feed:${dashboard.mission?.id??'empty'}`} events={dashboard.feedEvents.filter(event=>filters.includes(event.kind))} connection={dashboard.connection}/>
 <MissionTimeline key={`timeline:${dashboard.mission?.id??'empty'}`} events={dashboard.timelineEvents} connection={dashboard.connection}/>
 </main></div>;
}
export default App;
