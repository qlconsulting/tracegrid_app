'use client';

import React, { useMemo, useState } from 'react';
import Badge from '@/components/tracegrid/components/ui/Badge';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';

const periods = ['24h', '7d', '30d'];
const days = { '24h': 1, '7d': 7, '30d': 30 };

/** Why a finished call did not count as a success. Labels describe the saved status; nothing is relabelled. */
function outcomeLabel(item, hasEvidence) {
  if (item.status === 'succeeded') return hasEvidence ? null : 'Succeeded, but no evidence was recorded';
  if (item.status === 'indeterminate') return 'Uncertain outcome after dispatch (not repeated)';
  if (item.status === 'blocked') return `Blocked: ${(item.error?.code ?? 'blocked').replaceAll('_', ' ')}`;
  if (item.dispatched === false) return 'Not sent: stopped before dispatch';
  const code = item.error?.code;
  if (code === 'invalid_arguments') return 'Arguments rejected';
  if (code === 'provider_error' || code === 'mcp_error') return 'Provider returned a failure';
  if (code === 'timeout') return 'Timed out';
  return `Failed: ${(code ?? 'unknown').replaceAll('_', ' ')}`;
}

/**
 * Success rate: finished calls in the window whose status is succeeded and whose result is recorded, divided by all
 * finished calls in the window. A collection call's result is recorded as evidence. An intake source retrieval and an
 * administrator-only result keep their saved result outside mission evidence by design, so their saved result counts.
 * Calls include tool invocations and base reads. Model generations are counted beside them, not inside the rate.
 */
const AgentPerformanceAnalytics = ({ invocations = [], evidence = [], handoffs = [], cognitiveRuns = [], agents = [], available = false, recovery = 'Disabled' }) => {
  const [period, setPeriod] = useState('24h');
  const [asOf] = useState(() => Date.now());
  const windowMs = days[period] * 86400000;
  const inWindow = item => item.finishedAt && Date.parse(item.finishedAt) >= asOf - windowMs;
  const evidenced = useMemo(() => new Set(evidence.map(item => item.invocationId)), [evidence]);
  const intake = useMemo(() => new Set(handoffs.filter(item => item.stage === 'source-intake').map(item => item.invocationId)), [handoffs]);
  const recordedResult = item => evidenced.has(item.id) || Boolean(item.administratorOnly) || intake.has(item.id);
  const succeeded = item => item.status === 'succeeded' && recordedResult(item);
  const recorded = useMemo(() => invocations.filter(inWindow), [invocations, period, asOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const generations = useMemo(() => cognitiveRuns.filter(inWindow), [cognitiveRuns, period, asOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const successes = recorded.filter(succeeded).length;
  const baseReads = recorded.filter(item => item.kind === 'base').length;
  const runningCalls = invocations.filter(item => item.status === 'running').length;
  const runningGenerations = cognitiveRuns.filter(item => item.status === 'running').length;
  const durations = recorded.map(item => item.durationMs).filter(value => typeof value === 'number').sort((a, b) => a - b);
  const buckets = Array.from({ length: 7 }, () => []);
  for (const run of recorded) buckets[Math.max(0, Math.min(6, Math.floor((Date.parse(run.finishedAt) - (asOf - windowMs)) / windowMs * 7)))].push(run);
  const metrics = {
    success: recorded.length ? `${(successes / recorded.length * 100).toFixed(1)}%` : '—',
    latency: durations.length ? `${durations[Math.floor(durations.length / 2)]}ms` : '—',
    throughput: available ? String(successes) : '—',
    running: available ? `${runningCalls} · ${runningGenerations}` : '—',
    recovery,
    trend: recorded.length ? buckets.map(runs => runs.length ? Math.round(runs.filter(succeeded).length / runs.length * 100) : 0) : [],
  };
  const peak = metrics.trend.length ? `${Math.max(...metrics.trend)}%` : '—';
  const reasons = useMemo(() => {
    const counts = new Map();
    for (const item of recorded) {
      const label = outcomeLabel(item, recordedResult(item));
      if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [recorded, evidenced, intake]); // eslint-disable-line react-hooks/exhaustive-deps
  const agentMetrics = agents.map(agent => {
    const runs = recorded.filter(item => item.agentId === agent.id);
    const thinking = generations.filter(item => item.agentId === agent.id);
    const running = invocations.filter(item => item.agentId === agent.id && item.status === 'running').length + cognitiveRuns.filter(item => item.agentId === agent.id && item.status === 'running').length;
    return { name: agent.name, jobs: available ? runs.length : null, generations: available ? thinking.length : null, running, success: runs.length ? Math.round(runs.filter(succeeded).length / runs.length * 100) : null };
  });

  return (
    <GlassPanel className="p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between mb-5">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="BarChart2" size={18} className="text-cyan-400" />
            <h2 className="text-base font-medium text-white">Agent Performance Analytics</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">Execution health, recovery, and operational throughput. Success counts a confirmed result with its evidence recorded.</p>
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

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-3">
        <Metric label="Success rate" value={metrics.success} icon="CheckCircle" color="text-emerald-400" />
        <Metric label="Median latency" value={metrics.latency} icon="Clock" color="text-cyan-400" />
        <Metric label="Tasks completed" value={metrics.throughput} icon="Layers" color="text-purple-400" />
        <Metric label="Running now · calls · generations" value={metrics.running} icon="Activity" color="text-sky-400" />
        <Metric label="Auto recovery" value={metrics.recovery} icon="RotateCw" color="text-amber-400" />
      </div>
      <p className="mb-5 text-[11px] text-slate-500">
        {recorded.length ? `${recorded.length} finished ${recorded.length === 1 ? 'call' : 'calls'} in this window${baseReads ? `, ${baseReads} of them base reads` : ''}. ${generations.length} model ${generations.length === 1 ? 'generation' : 'generations'} finished beside them.` : 'No finished calls in this window.'}
      </p>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        <div className="xl:col-span-2 space-y-4">
          <div className="rounded-lg border border-slate-800 bg-slate-950/30 p-4">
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
          <div className="rounded-lg border border-slate-800 bg-slate-950/30 p-4">
            <p className="text-xs text-slate-400 mb-3">Why calls did not succeed</p>
            {!reasons.length && <p className="text-xs text-slate-500">{recorded.length ? 'Every finished call succeeded with evidence.' : 'No finished calls in this window.'}</p>}
            <ul className="space-y-1.5">
              {reasons.map(([label, count]) => (
                <li key={label} className="flex justify-between gap-3 text-xs">
                  <span className="text-slate-300">{label}</span>
                  <span className="text-slate-500 tabular-nums">{count}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="xl:col-span-3 space-y-3">
          {agentMetrics.map((agent) => (
            <div key={agent.name} className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-3 text-xs mb-1">
                  <span className="text-slate-300 truncate">{agent.name}</span>
                  <span className="text-slate-500 whitespace-nowrap">
                    {agent.jobs === null ? '—' : agent.jobs.toLocaleString()} calls · {agent.generations === null ? '—' : agent.generations.toLocaleString()} generations{agent.running ? ` · ${agent.running} running` : ''}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div className={`h-full rounded-full ${agent.success >= 97 ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${agent.success || 0}%` }} />
                </div>
              </div>
              <Badge variant={agent.success >= 97 ? 'green' : 'warning'}>{agent.success === null ? '—' : `${agent.success}%`}</Badge>
              <SafeIcon name="Activity" size={14} className={agent.running ? 'text-sky-400' : 'text-slate-500'} />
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
