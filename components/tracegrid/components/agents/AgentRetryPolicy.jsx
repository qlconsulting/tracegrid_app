'use client';

import React, { useState } from 'react';
import Badge from '@/components/tracegrid/components/ui/Badge';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';

const getDefaultPolicy = (agent) => {
  const criticalAgents = ['Mission Conductor', 'QA/QC Agent', 'Validation Agent'];

  return {
    enabled: true,
    attempts: criticalAgents.includes(agent.name) ? 4 : 3,
    delay: criticalAgents.includes(agent.name) ? '60s' : '30s',
    escalation: criticalAgents.includes(agent.name) ? 'Mission Conductor' : 'QA/QC Agent'
  };
};

const AgentRetryPolicy = ({ agent }) => {
  const [policy, setPolicy] = useState(() => getDefaultPolicy(agent));

  const changeAttempts = (amount) => {
    setPolicy((current) => ({
      ...current,
      attempts: Math.min(5, Math.max(1, current.attempts + amount))
    }));
  };

  return (
    <div className="pt-4 border-t border-slate-800/50">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <SafeIcon name="RotateCw" size={13} className="text-cyan-400" />
          <span className="text-xs text-slate-300">Retry Policy</span>
        </div>
        <button
          type="button"
          onClick={() => setPolicy((current) => ({ ...current, enabled: !current.enabled }))}
          className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
            policy.enabled
              ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/30'
              : 'bg-slate-800 text-slate-400 border border-slate-700'
          }`}
          aria-pressed={policy.enabled}
        >
          {policy.enabled ? 'Enabled' : 'Disabled'}
        </button>
      </div>

      <div className={`grid grid-cols-3 gap-2 ${policy.enabled ? '' : 'opacity-50'}`}>
        <div>
          <span className="block text-[10px] uppercase tracking-wide text-slate-500 mb-1">Attempts</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => changeAttempts(-1)}
              disabled={!policy.enabled || policy.attempts === 1}
              className="w-5 h-5 rounded-sm bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40"
              aria-label={`Reduce retry attempts for ${agent.name}`}
            >
              −
            </button>
            <span className="text-xs font-medium text-white w-4 text-center">{policy.attempts}</span>
            <button
              type="button"
              onClick={() => changeAttempts(1)}
              disabled={!policy.enabled || policy.attempts === 5}
              className="w-5 h-5 rounded-sm bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40"
              aria-label={`Increase retry attempts for ${agent.name}`}
            >
              +
            </button>
          </div>
        </div>
        <div>
          <span className="block text-[10px] uppercase tracking-wide text-slate-500 mb-1">Backoff</span>
          <Badge variant="default">{policy.delay}</Badge>
        </div>
        <div>
          <span className="block text-[10px] uppercase tracking-wide text-slate-500 mb-1">Escalate To</span>
          <span className="block text-[11px] text-slate-300 truncate" title={policy.escalation}>
            {policy.escalation}
          </span>
        </div>
      </div>
    </div>
  );
};

export default AgentRetryPolicy;
