'use client';

import { dashboardStyles } from './styles';
import { useDashboardAnimations } from './useDashboardAnimations';
import React from 'react';
import * as FiIcons from './common/icons';
import SafeIcon from './common/SafeIcon';
import MissionProfile from './components/MissionProfile';
import PerformanceAnalytics from './components/PerformanceAnalytics';
import AgentGrid from './components/AgentGrid';
import TaskFilters from './components/TaskFilters';
import TelemetryAlertRules from './components/TelemetryAlertRules';
import IntelligenceMap from './components/IntelligenceMap';
import LiveFeed from './components/LiveFeed';
import MissionTimeline from './components/MissionTimeline';
import { useDashboardStream } from './data/useDashboardStream';
const {
  FiGrid,
  FiBell,
  FiShield,
  FiWifi
} = FiIcons;
function AppHeader({
  connection
}) {
  const isConnected = connection === 'connected';
  const isLoading = connection === 'connecting';
  return <header className="app-header">
      <div className="brand">
        <span className="brand-mark"><SafeIcon icon={FiGrid} /></span>
        <div><b>TRACE<span>GRID</span></b><small>MISSION OPERATIONS</small></div>
      </div>
      <div className="system-state">
        <span><SafeIcon icon={FiShield} /> SECURE CHANNEL</span>
        <span className={isLoading ? 'connection-loading' : ''}>
          <SafeIcon icon={FiWifi} />
          {isConnected ? '12 NODES ONLINE' : isLoading ? 'CONNECTING TELEMETRY' : 'TELEMETRY DISCONNECTED'}
        </span>
        <button className="notification"><SafeIcon icon={FiBell} /><i /></button>
        <div className="operator">EV</div>
      </div>
    </header>;
}
function App() {
  const dashboard = useDashboardStream();
  const animationRoot = useDashboardAnimations();
  return <div ref={animationRoot} className={`app-shell @container ${dashboardStyles}`}>
      <AppHeader connection={dashboard.connection} />
      <main className="dashboard">
        <MissionProfile mission={dashboard.mission} connection={dashboard.connection} />
        <PerformanceAnalytics series={dashboard.performanceSeries} connection={dashboard.connection} />
        <div className="left-stack">
          <AgentGrid agents={dashboard.agentRows} connection={dashboard.connection} />
          <TaskFilters />
          <TelemetryAlertRules connection={dashboard.connection} signals={dashboard.mapSignals} feedEvents={dashboard.feedEvents} />
        </div>
        <IntelligenceMap signals={dashboard.mapSignals} arcs={dashboard.mapArcs} chatLogs={dashboard.chatLogs} onChatLogsChange={dashboard.setChatLogs} connection={dashboard.connection} combatantCommand={dashboard.mission?.combatantCommand} />
        <LiveFeed events={dashboard.feedEvents} connection={dashboard.connection} />
        <MissionTimeline events={dashboard.timelineEvents} connection={dashboard.connection} />
      </main>
    </div>;
}
export default App;
