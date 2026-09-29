import { useEffect, useState } from 'react';
import { agents as seedAgents, feedItems as seedFeedItems } from './dashboardData';
const signalSeed = [{
  id: 'SIG-SEA',
  lat: 47.6062,
  lng: -122.3321,
  type: 'intercept',
  label: 'Seattle / Signal intercept'
}, {
  id: 'WEB-MEX',
  lat: 19.4326,
  lng: -99.1332,
  type: 'web',
  label: 'Mexico City / Web acquisition'
}, {
  id: 'AST-LON',
  lat: 51.5072,
  lng: -0.1276,
  type: 'asset',
  label: 'London / Intelligence asset'
}, {
  id: 'SIG-CAI',
  lat: 30.0444,
  lng: 31.2357,
  type: 'intercept',
  label: 'Cairo / Signal intercept'
}, {
  id: 'WEB-DEL',
  lat: 28.6139,
  lng: 77.209,
  type: 'web',
  label: 'Delhi / Web acquisition'
}, {
  id: 'SIG-TYO',
  lat: 35.6762,
  lng: 139.6503,
  type: 'intercept',
  label: 'Tokyo / Signal intercept'
}, {
  id: 'AST-SYD',
  lat: -33.8688,
  lng: 151.2093,
  type: 'asset',
  label: 'Sydney / Intelligence asset'
}, {
  id: 'WEB-SAO',
  lat: -23.5505,
  lng: -46.6333,
  type: 'web',
  label: 'São Paulo / Web acquisition'
}];
const signalAdditions = [{
  id: 'SIG-HEL',
  lat: 60.1699,
  lng: 24.9384,
  type: 'intercept',
  label: 'Helsinki / Signal intercept'
}, {
  id: 'WEB-SIN',
  lat: 1.3521,
  lng: 103.8198,
  type: 'web',
  label: 'Singapore / Web acquisition'
}, {
  id: 'AST-CPT',
  lat: -33.9249,
  lng: 18.4241,
  type: 'asset',
  label: 'Cape Town / Intelligence asset'
}];
const performanceSeed = [38, 54, 46, 92, 125, 116, 172, 158, 218, 192, 246, 281].map((value, index) => ({
  time: `${String(index * 2).padStart(2, '0')}:00`,
  value
}));
const initialChatLogs = [{
  id: 'briefing-1',
  role: 'conductor',
  text: 'Mission Conductor online.\n• 8 active collection drops\n• 3 coverage gaps detected\n• Intelligence stream nominal'
}];
const timelineSeed = [{
  id: 'phase-briefing',
  phase: 'Phase 01',
  title: 'Mission Briefing',
  description: 'Objectives and collection parameters established',
  time: '06:00 UTC',
  progress: 100,
  status: 'complete'
}, {
  id: 'phase-planning',
  phase: 'Phase 02',
  title: 'Source Planning',
  description: 'Agent assignments and source coverage mapped',
  time: '08:30 UTC',
  progress: 100,
  status: 'complete'
}, {
  id: 'phase-collection',
  phase: 'Phase 03',
  title: 'Active Collection',
  description: 'Streaming intelligence gathered across live sources',
  time: 'NOW',
  progress: 68,
  status: 'active'
}, {
  id: 'phase-validation',
  phase: 'Phase 04',
  title: 'Validation',
  description: 'Evidence confidence scoring and cross-checks',
  time: 'NEXT',
  progress: 24,
  status: 'queued'
}, {
  id: 'phase-delivery',
  phase: 'Phase 05',
  title: 'Mission Delivery',
  description: 'Final intelligence brief prepared for review',
  time: 'PENDING',
  progress: 0,
  status: 'queued'
}];
const normalizeAgents = () => seedAgents.map(([name, jobs, active]) => ({
  name,
  jobs,
  active
}));
const nextFeedEvent = index => ({
  id: `LIVE-${String(8800 + index).slice(-4)}`,
  time: new Date().toLocaleTimeString('en-GB', {
    hour12: false
  }),
  date: 'Live',
  status: index % 5 === 0 ? 'Failed' : 'Succeeded',
  action: index % 2 === 0 ? 'Source Link' : 'Task Report'
});
export function useDashboardStream() {
  const streamActive = false;
  const [connection, setConnection] = useState('connecting');
  const [performanceSeries, setPerformanceSeries] = useState(performanceSeed);
  const [agentRows, setAgentRows] = useState(normalizeAgents);
  const [feedEvents, setFeedEvents] = useState(seedFeedItems);
  const [mapSignals, setMapSignals] = useState(signalSeed);
  const [chatLogs, setChatLogs] = useState(initialChatLogs);
  const [timelineEvents, setTimelineEvents] = useState(timelineSeed);
  useEffect(() => {
    const connectionTimer = window.setTimeout(() => {
      setConnection(streamActive ? 'connected' : 'disconnected');
    }, 900);
    return () => window.clearTimeout(connectionTimer);
  }, [streamActive]);
  useEffect(() => {
    if (!streamActive) return undefined;
    let tick = performanceSeed.length;
    const timer = window.setInterval(() => {
      const value = Math.max(30, Math.round(150 + Math.sin(tick / 2) * 80 + Math.random() * 55));
      setPerformanceSeries(current => [...current.slice(-17), {
        time: new Date().toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit'
        }),
        value
      }]);
      tick += 1;
    }, 2800);
    return () => window.clearInterval(timer);
  }, [streamActive]);
  useEffect(() => {
    if (!streamActive) return undefined;
    let tick = 0;
    const timer = window.setInterval(() => {
      setAgentRows(current => current.map((agent, index) => ({
        ...agent,
        jobs: Math.max(0, agent.jobs + (index % 3 === tick % 3 ? 1 : 0) - (index % 5 === tick % 5 ? 1 : 0))
      })));
      tick += 1;
    }, 4200);
    return () => window.clearInterval(timer);
  }, [streamActive]);
  useEffect(() => {
    if (!streamActive) return undefined;
    let tick = 0;
    const timer = window.setInterval(() => {
      setFeedEvents(current => [nextFeedEvent(tick), ...current].slice(0, 30));
      tick += 1;
    }, 6000);
    return () => window.clearInterval(timer);
  }, [streamActive]);
  useEffect(() => {
    if (!streamActive) return undefined;
    let tick = 0;
    const timer = window.setInterval(() => {
      const signal = signalAdditions[tick % signalAdditions.length];
      setMapSignals(current => [...current, {
        ...signal,
        id: `${signal.id}-${tick}`
      }].slice(-12));
      tick += 1;
    }, 7000);
    return () => window.clearInterval(timer);
  }, [streamActive]);
  useEffect(() => {
    if (!streamActive) return undefined;
    let tick = 0;
    const timer = window.setInterval(() => {
      setTimelineEvents(current => current.map(event => {
        if (event.status !== 'active') return event;
        return {
          ...event,
          progress: Math.min(96, event.progress + (tick % 2 === 0 ? 1 : 0))
        };
      }));
      tick += 1;
    }, 5000);
    return () => window.clearInterval(timer);
  }, [streamActive]);
  const mapArcs = mapSignals.slice(0, -1).map((signal, index) => {
    const destination = mapSignals[index + 1];
    return {
      id: `${signal.id}-${destination.id}`,
      startLat: signal.lat,
      startLng: signal.lng,
      endLat: destination.lat,
      endLng: destination.lng,
      type: signal.type
    };
  });
  return {
    connection,
    mission: {
      code: 'TG-047-A',
      name: 'Nightglass',
      description: 'Cross-domain evidence acquisition and validation',
      conductor: 'Elena Voss',
      phase: 'Collection',
      timeRange: '28 May, 06:00 — 29 May, 18:00 UTC',
      combatantCommand: 'U.S. Indo-Pacific Command',
      metrics: [{
        label: 'Average Confidence',
        value: '87.4',
        suffix: '%',
        trend: '+2.8%'
      }, {
        label: 'Evidence Count',
        value: '12,840',
        suffix: '',
        trend: '+328'
      }, {
        label: 'Active Missions',
        value: '07',
        suffix: '',
        trend: '2 critical'
      }, {
        label: 'Recorded Executions',
        value: '1,284',
        suffix: '',
        trend: '+74 today'
      }]
    },
    performanceSeries: connection === 'connected' ? performanceSeries : [],
    agentRows: connection === 'connected' ? agentRows : [],
    feedEvents: connection === 'connected' ? feedEvents : [],
    mapSignals: connection === 'connected' ? mapSignals : [],
    mapArcs: connection === 'connected' ? mapArcs : [],
    chatLogs,
    setChatLogs,
    timelineEvents: connection === 'connected' ? timelineEvents : [],
    seedData: {
      agents: normalizeAgents(),
      feedItems: seedFeedItems,
      signals: signalSeed,
      performance: performanceSeed,
      chat: initialChatLogs,
      timeline: timelineSeed
    }
  };
}
