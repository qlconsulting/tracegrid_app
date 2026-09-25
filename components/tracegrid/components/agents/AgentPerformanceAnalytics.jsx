'use client';

import React, { useMemo, useState } from 'react';
import Badge from '@/components/tracegrid/components/ui/Badge';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';

const periods = ['24h', '7d', '30d'];

const AgentPerformanceAnalytics = ({ invocations = [], agents = [], available = false, recovery = 'Disabled' }) => {
  const [period, setPeriod] = useState('24h');
  const [asOf] = useState(() => Date.now());
  const recorded = useMemo(() => invocations.filter(item => item.finishedAt && Date.parse(item.finishedAt) >= asOf - ({ '24h': 1, '7d': 7, '30d': 30 }[period] * 86400000)), [invocations, period, asOf]);
  const successes = recorded.filter(item => item.status === 'succeeded').length;
  const durations = recorded.map(item => item.durationMs).filter(value => typeof value === 'number').sort((a, b) => a - b);
  const windowMs = { '24h': 1, '7d': 7, '30d': 30 }[period] * 86400000;
  const buckets = Array.from({ length: 7 }, () => []);
  for (const run of recorded) buckets[Math.max(0, Math.min(6, Math.floor((Date.parse(run.finishedAt) - (asOf - windowMs)) / windowMs * 7)))].push(run);
  const metrics = {
    success: recorded.length ? `${(successes / recorded.length * 100).toFixed(1)}%` : '—',
    latency: durations.length ? `${durations[Math.floor(durations.length / 2)]}ms` : '—',
    throughput: available ? String(successes) : '—', recovery, trend: recorded.length ? buckets.map(runs => runs.length ? Math.round(runs.filter(run => run.status === 'succeeded').length / runs.length * 100) : 0) : [],
  };
  const peak = metrics.trend.length ? `${Math.max(...metrics.trend)}%` : '—';
  const agentMetrics = agents.map(agent => {
    const runs = recorded.filter(item => item.agentId === agent.id);
    return { name: agent.name, jobs: available ? runs.length : null, success: runs.length ? Math.round(runs.filter(item => item.status === 'succeeded').length / runs.length * 100) : null };
  });

  return (
    <GlassPanel className="p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between mb-5">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="BarChart2" size={18} className="text-cyan-400" />
            <h2 className="text-base font-medium text-white">Agent Performance Analytics</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">Execution health, recovery, and operational throughput.</p>
        </div>
        <div className="flex rounded-lg border border-slate-700 bg-slate-900/50 p-1">
          {periods.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setPeriod(item)}
              className={`px-3 py-1 text-xs rounded-md transition-colors ${
                period === item ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Metric label="Success rate" value={metrics.success} icon="CheckCircle" color="text-emerald-400" />
        <Metric label="Median latency" value={metrics.latency} icon="Clock" color="text-cyan-400" />
        <Metric label="Tasks completed" value={metrics.throughput} icon="Layers" color="text-purple-400" />
        <Metric label="Auto recovery" value={metrics.recovery} icon="RotateCw" color="text-amber-400" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        <div className="xl:col-span-2 rounded-lg border border-slate-800 bg-slate-950/30 p-4">
          <div className="flex justify-between text-xs mb-4">
            <span className="text-slate-400">Success-rate trend</span>
            <span className="text-cyan-400">Peak {peak}</span>
          </div>
          <div className="h-24 flex items-end gap-2">
            {!metrics.trend.length && <p className="self-center text-xs text-slate-500">No recorded trend is available.</p>}
            {metrics.trend.map((value, index) => (
              <div key={index} className="flex-1 group relative">
                <div className="w-full rounded-t bg-cyan-500/70 group-hover:bg-cyan-400 transition-colors" style={{ height: `${value}%` }} />
                <span className="absolute -top-5 left-1/2 -translate-x-1/2 hidden group-hover:block text-[10px] text-slate-300">{value}%</span>
              </div>
            ))}
          </div>
        </div>

        <div className="xl:col-span-3 space-y-3">
          {agentMetrics.map((agent) => (
            <div key={agent.name} className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-3 text-xs mb-1">
                  <span className="text-slate-300 truncate">{agent.name}</span>
                  <span className="text-slate-500">{agent.jobs === null ? '—' : agent.jobs.toLocaleString()} jobs</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div className={`h-full rounded-full ${agent.success >= 97 ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${agent.success || 0}%` }} />
                </div>
              </div>
              <Badge variant={agent.success >= 97 ? 'green' : 'warning'}>{agent.success === null ? '—' : `${agent.success}%`}</Badge>
              <SafeIcon name="Activity" size={14} className="text-slate-500" />
            </div>
          ))}
        </div>
      </div>
    </GlassPanel>
  );
};

const Metric = ({ label, value, icon, color }) => (
  <div className="rounded-lg border border-slate-800 bg-slate-950/30 p-3">
    <SafeIcon name={icon} size={15} className={color} />
    <p className="text-lg font-semibold text-white mt-2">{value}</p>
    <p className="text-[11px] text-slate-500 mt-0.5">{label}</p>
  </div>
);

export default AgentPerformanceAnalytics;
