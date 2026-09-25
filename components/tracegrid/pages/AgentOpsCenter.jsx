'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import Badge from '@/components/tracegrid/components/ui/Badge';
import ProgressBar from '@/components/tracegrid/components/ui/ProgressBar';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import AgentFailureAlerts from '@/components/tracegrid/components/agents/AgentFailureAlerts';
import AgentPerformanceAnalytics from '@/components/tracegrid/components/agents/AgentPerformanceAnalytics';
import AgentRunHistory from '@/components/tracegrid/components/agents/AgentRunHistory';
import AgentRetryPolicy from '@/components/tracegrid/components/agents/AgentRetryPolicy';
import { RuntimeDependencyNotice, runtimeCommand, useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { AUTO_RECOVERY, agentPosture, formatConfidence, routeRegistry } from '@/lib/tracegrid/conductor-routing';
import { motion } from 'framer-motion';

const AgentOpsCenter = () => {
  const runtime = useRuntimeRegistry();
  const [openHistory, setOpenHistory] = useState([]);
  const [notice, setNotice] = useState('');
  const [executing, setExecuting] = useState(false);
  const agents = runtime.registry.agents;
  const routed = routeRegistry(runtime.registry);
  const executeAssignedTask = async (taskId) => {
    if (!taskId || executing) return;
    setExecuting(true);
    try {
      const result = await runtimeCommand({ action: 'execute', taskId });
      setNotice(`Task ${result.taskId}: ${result.status}${result.error ? ` — ${result.error.message}` : ''}`);
      await runtime.refresh();
    } catch (error) { setNotice(error.message); }
    finally { setExecuting(false); }
  };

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
      {notice && <div role="status" className="rounded-lg border border-slate-700 p-3 text-sm text-slate-300">{notice}</div>}
      <AgentPerformanceAnalytics invocations={runtime.registry.invocations} agents={agents} available={runtime.readiness?.ready} recovery={AUTO_RECOVERY} />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {agents.map((agent, i) => {
          const posture = agentPosture(routed, agent.id);
          const task = runtime.registry.tasks.find(item => item.agentId === agent.id && item.status !== 'finished');
          const runs = runtime.registry.invocations.filter(item => item.agentId === agent.id);
          const latest = runs[0];
          const isHistoryOpen = openHistory.includes(agent.id);
          const displayedStatus = !runtime.readiness?.ready ? 'Blocked' : posture.status || task?.status || latest?.status || 'Not configured';
          const taskLabel = posture.task || task?.id || 'No assigned task';

          return (
            <motion.div
              key={agent.id}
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
                      <h3 className="font-semibold text-white">{agent.name}</h3>
                      <p className="text-xs text-slate-400">{agent.role}</p>
                    </div>
                  </div>
                  <Badge variant={displayedStatus === 'Active' ? 'cyan' : displayedStatus === 'Processing' ? 'purple' : 'default'}>
                    {displayedStatus}
                  </Badge>
                </div>

                <div className="space-y-4 mb-4">
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-slate-400">Current Task</span>
                      <span className="text-slate-300 truncate max-w-[150px]" title={taskLabel}>{taskLabel}</span>
                    </div>
                    <ProgressBar progress={latest?.status === 'succeeded' ? 100 : 0} color="bg-cyan-500" />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 mb-4 border-t border-slate-800/50">
                  <span className="text-xs text-slate-500">Task Controls</span>
                  <button
                    type="button"
                    onClick={() => executeAssignedTask(task?.id)}
                    disabled={!runtime.readiness?.canExecute || !task || task.status !== 'queued' || executing}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md text-xs flex items-center gap-1.5 transition-colors"
                    aria-label={`Execute assigned task for ${agent.name}`}
                  >
                    <SafeIcon name="Play" size={12} />
                    {executing ? 'Executing…' : 'Run Task'}
                  </button>
                </div>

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

                <fieldset disabled><AgentRetryPolicy agent={agent} /></fieldset>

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
                    <AgentRunHistory runs={runs.map(run => ({ id: run.id, activity: `${run.taskId} · ${run.toolId}${run.error ? ` · ${run.error.message}` : ''}`, timestamp: run.finishedAt || run.startedAt, status: run.status }))} />
                  </div>
                )}
              </GlassPanel>
            </motion.div>
          );
        })}
      </div>

      <AgentFailureAlerts invocations={runtime.registry.invocations} available={runtime.readiness?.ready} />
    </div>
  );
};

export default AgentOpsCenter;
