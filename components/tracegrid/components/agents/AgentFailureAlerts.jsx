'use client';

import React, { useState } from 'react';
import Badge from '@/components/tracegrid/components/ui/Badge';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import { MOCK_AGENT_FAILURE_ALERTS } from '@/components/tracegrid/data/mockData';

const AgentFailureAlerts = () => {
  const [alerts, setAlerts] = useState(MOCK_AGENT_FAILURE_ALERTS);

  const acknowledgeAlert = (alertId) => {
    setAlerts((current) => current.filter((alert) => alert.id !== alertId));
  };

  return (
    <GlassPanel className="p-5">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="AlertOctagon" size={18} className="text-red-400" />
            <h2 className="text-base font-medium text-white">Agent Failure Alerts</h2>
            <Badge variant="red">{alerts.length} Open</Badge>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Failures requiring operator review, retry, or escalation.
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {alerts.length ? alerts.map((alert) => (
          <div key={alert.id} className="rounded-lg border border-red-500/20 bg-red-500/5 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <SafeIcon name="AlertTriangle" size={17} className="text-red-400 mt-0.5" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-medium text-slate-100">{alert.title}</h3>
                    <Badge variant={alert.severity === 'Critical' ? 'red' : 'warning'}>
                      {alert.severity}
                    </Badge>
                  </div>
                  <p className="text-sm text-slate-400 mt-1">{alert.summary}</p>
                  <div className="flex flex-wrap items-center gap-3 mt-3 text-xs text-slate-500">
                    <span className="flex items-center gap-1">
                      <SafeIcon name="Cpu" size={12} /> {alert.agent}
                    </span>
                    <span className="flex items-center gap-1">
                      <SafeIcon name="RotateCw" size={12} /> {alert.retryStatus}
                    </span>
                    <span>{alert.timestamp}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => acknowledgeAlert(alert.id)}
                className="shrink-0 text-xs text-slate-400 hover:text-cyan-300 transition-colors"
              >
                Acknowledge
              </button>
            </div>
          </div>
        )) : (
          <div className="rounded-lg border border-dashed border-slate-700 p-5 text-center text-sm text-slate-500">
            No open agent failure alerts.
          </div>
        )}
      </div>
    </GlassPanel>
  );
};

export default AgentFailureAlerts;
