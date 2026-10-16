'use client';

import React, { useState } from 'react';
import { AgentSpecificationPanel } from '@/components/tracegrid/AgentSpecificationPanel';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import Badge from '@/components/tracegrid/components/ui/Badge';
import ProgressBar from '@/components/tracegrid/components/ui/ProgressBar';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import AgentFailureAlerts from '@/components/tracegrid/components/agents/AgentFailureAlerts';
import AgentPerformanceAnalytics from '@/components/tracegrid/components/agents/AgentPerformanceAnalytics';
import AgentRunHistory from '@/components/tracegrid/components/agents/AgentRunHistory';
import { customerText } from '@/lib/tracegrid/runtime/customer-view';
import { RuntimeDependencyNotice, useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { AUTO_RECOVERY, agentPosture, formatConfidence, routeRegistry } from '@/lib/tracegrid/conductor-routing';
import { motion } from 'framer-motion';

const AgentOpsCenter = ({ agentDirectory = [] }) => {
  const runtime = useRuntimeRegistry();
  const [openHistory, setOpenHistory] = useState([]);
  const [selectedAgentId,setSelectedAgentId]=useState(null);
  const [historyMissionId,setHistoryMissionId]=useState('');
  // The server supplies display-only metadata to verified administrators.
  // Runtime identities take precedence; a directory card never creates an assignment.
  const agents = [...new Map([...agentDirectory, ...runtime.registry.agents].map(agent => [agent.id, agent])).values()];
  const activityAvailable = Boolean(runtime.readiness?.ready) && !runtime.error;
  const selectedAgent = agents.find(agent => agent.id === selectedAgentId) ?? null;
  const allHistory = runtime.viewScope === 'history';
  const historical = Boolean(runtime.viewScope && runtime.viewScope !== 'active');
  const missionId = allHistory ? runtime.registry.missions.find(mission => mission.id === historyMissionId)?.id ?? null : runtime.registry.activeMissionId ?? null;
  const matchesMission = item => item.missionId === missionId;
  const registry = { ...runtime.registry, activeMissionId: missionId, missions: runtime.registry.missions.filter(item => item.id === missionId), tasks: runtime.registry.tasks.filter(matchesMission), invocations: runtime.registry.invocations.filter(matchesMission), evidence: runtime.registry.evidence.filter(matchesMission), handoffs: runtime.registry.handoffs.filter(matchesMission), cognitiveRuns: runtime.registry.cognitiveRuns?.filter(matchesMission), conductorRuns: runtime.registry.conductorRuns?.filter(item => item.id === missionId) };
  const routed = routeRegistry(registry);

  const toggleRunHistory = (agentId) => {
    setOpenHistory((current) =>
      current.includes(agentId)
        ? current.filter((id) => id !== agentId)
        : [...current, agentId]
    );
  };

  return (
    <div className="space-y-6">
      <header className="flex justify-between items-end mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">Agent Operations Center</h1>
          <p className="text-slate-400 text-sm">Monitoring autonomous collection and processing agents.</p>
        </div>
        <button onClick={runtime.refresh} disabled={runtime.loading} className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-sm flex items-center gap-2 transition-colors">
          <SafeIcon name="RefreshCw" size={14} /> Sync Status
        </button>
      </header>

      <RuntimeDependencyNotice readiness={runtime.readiness} error={runtime.error} />
      {agentDirectory.length > 0 && <p className="text-sm text-slate-400">Agent directory. Mission assignments and activity appear only when recorded for the selected mission.</p>}
      {agents.length === 0 && <p role="status" className="text-sm text-slate-400">{activityAvailable ? 'No agents are available in this workspace view.' : 'Agent records are currently unavailable.'}</p>}
      {allHistory && <GlassPanel className="p-4"><label className="block text-xs text-slate-400">Agent mission history<select value={missionId ?? ''} onChange={event => setHistoryMissionId(event.target.value)} className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"><option value="">Choose a saved mission</option>{runtime.registry.missions.map(mission => <option key={mission.id} value={mission.id}>{mission.name}</option>)}</select></label></GlassPanel>}
      <AgentPerformanceAnalytics invocations={registry.invocations} evidence={registry.evidence} handoffs={registry.handoffs ?? []} cognitiveRuns={registry.cognitiveRuns ?? []} agents={agents} available={activityAvailable} recovery={AUTO_RECOVERY} />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {agents.map((agent, i) => {
          const posture = agentPosture(routed, agent.id);
          const task = registry.tasks.find(item => item.agentId === agent.id && !['finished','cancelled'].includes(item.status));
          const runs = registry.invocations.filter(item => item.agentId === agent.id);
          const latest = runs[0];
          const isHistoryOpen = openHistory.includes(agent.id);
          const displayedStatus = !activityAvailable ? (runtime.loading && !runtime.error ? 'Loading' : 'Unavailable') : !missionId ? 'Idle' : posture.status || task?.status || latest?.status || 'Not assigned';
          const taskLabel = !activityAvailable ? 'Activity unavailable' : posture.task || task?.id || 'No assigned task';

          return (
            <motion.div
              key={agent.id}
              data-agent-id={agent.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
            >
              <GlassPanel className="p-5 hover:border-slate-600 transition-colors cursor-default">
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-lg ${displayedStatus === 'Active' ? 'bg-cyan-500/20 text-cyan-400' : 'bg-slate-700/50 text-slate-400'}`}>
                      <SafeIcon name={agent.role === 'Orchestration' ? 'Cpu' : agent.role === 'Collection' ? 'Globe' : 'Activity'} size={20} />
                    </div>
                    <div>
                      <h3 className="font-semibold text-white"><button type="button" onClick={()=>setSelectedAgentId(agent.id)} className="text-left hover:text-violet-300 focus-visible:outline-2 focus-visible:outline-violet-400" aria-label={`View ${agent.name} details`}>{agent.name}</button></h3>
                      <p className="text-xs text-slate-400">{agent.role}</p>
                    </div>
                  </div>
                  <Badge variant={displayedStatus === 'Active' ? 'cyan' : displayedStatus === 'Processing' ? 'purple' : 'default'}>
                    {displayedStatus}
                  </Badge>
                </div>

                {agent.summary && <p className="mb-4 text-xs leading-relaxed text-slate-400">{agent.summary}</p>}
                <div className="space-y-4 mb-4">
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-slate-400">Current Task</span>
                      <span className="text-slate-300 truncate max-w-[150px]" title={taskLabel}>{taskLabel}</span>
                    </div>
                    <ProgressBar progress={latest?.status === 'succeeded' ? 100 : 0} color="bg-cyan-500" />
                  </div>
                </div>

                <button type="button" onClick={()=>setSelectedAgentId(agent.id)} aria-label={`Open ${agent.name} mission details`} className="mb-4 flex w-full items-center justify-between gap-2 border-t border-slate-800/50 pt-3 text-left text-xs text-violet-300 hover:text-violet-200"><span>Configuration & mission tasks</span><SafeIcon name="ChevronRight" size={14} /></button>

                <div className="grid grid-cols-3 gap-2 pt-4 border-t border-slate-800/50">
                  <div className="text-center">
                    <div className="text-xs text-slate-500 mb-1">Confidence</div>
                    <div className="text-sm font-medium text-white">{posture.confidence == null ? '—' : formatConfidence(posture.confidence)}</div>
                  </div>
                  <div className="text-center border-x border-slate-800/50">
                    <div className="text-xs text-slate-500 mb-1">Runtime</div>
                    <div className="text-sm font-medium text-white">{latest?.durationMs == null ? '—' : `${latest.durationMs}ms`}</div>
                  </div>
                  <div className="text-center">
                    <div className="text-xs text-slate-500 mb-1">Activity</div>
                    <div className="text-sm font-medium text-white">{latest?.finishedAt ? new Date(latest.finishedAt).toLocaleTimeString() : '—'}</div>
                  </div>
                </div>


                <button
                  type="button"
                  onClick={() => toggleRunHistory(agent.id)}
                  className="w-full mt-4 pt-4 border-t border-slate-800/50 text-xs text-slate-400 hover:text-cyan-400 flex items-center justify-between transition-colors"
                  aria-expanded={isHistoryOpen}
                  aria-controls={`run-history-${agent.id}`}
                >
                  <span className="flex items-center gap-2">
                    <SafeIcon name="List" size={13} />
                    Agent Run History
                  </span>
                  <SafeIcon name={isHistoryOpen ? 'ChevronUp' : 'ChevronDown'} size={14} />
                </button>

                {isHistoryOpen && (
                  <div id={`run-history-${agent.id}`}>
                    <AgentRunHistory runs={runs.map(run => ({ id: run.id, activity: `${agent.name} · ${run.status}${run.error ? ` · ${customerText(run.error.message)}` : ''}`, timestamp: run.finishedAt || run.startedAt, status: run.status }))} />
                  </div>
                )}
              </GlassPanel>
            </motion.div>
          );
        })}
      </div>

      <AgentSpecificationPanel key={`${missionId??'empty'}:${selectedAgentId??''}:${historical}`} missionId={missionId} historical={historical} agent={selectedAgent} onClose={()=>setSelectedAgentId(null)}/>
      <AgentFailureAlerts invocations={registry.invocations} available={activityAvailable} />
    </div>
  );
};

export default AgentOpsCenter;
