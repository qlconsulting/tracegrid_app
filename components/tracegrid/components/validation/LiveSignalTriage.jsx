'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';

const initialSignals = [
  {
    id: 'triage-01',
    title: 'Unscheduled vessel activity near Port Facility B',
    source: 'Maritime Watch',
    confidence: 87,
    age: '2m ago',
    priority: 'High'
  },
  {
    id: 'triage-02',
    title: 'New financial intermediary linked to Target Alpha',
    source: 'Corporate Registry',
    confidence: 74,
    age: '7m ago',
    priority: 'High'
  },
  {
    id: 'triage-03',
    title: 'Regional transport notice references container 409',
    source: 'News Monitor',
    confidence: 61,
    age: '13m ago',
    priority: 'Medium'
  }
];

const priorityVariant = {
  High: 'red',
  Medium: 'warning'
};

const LiveSignalTriage = () => {
  const [signals, setSignals] = useState(initialSignals);
  const [lastAction, setLastAction] = useState('');

  const handleTriage = (id, action) => {
    const signal = signals.find((item) => item.id === id);
    setSignals((items) => items.filter((item) => item.id !== id));
    setLastAction(`${signal.title} marked ${action}.`);
  };

  return (
    <GlassPanel className="p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
            <h3 className="text-sm font-medium text-white">Live Signal Triage</h3>
          </div>
          <p className="text-xs text-slate-500 mt-1">Incoming signals requiring an operator decision</p>
        </div>
        <SafeIcon name="Activity" size={17} className="text-cyan-400" />
      </div>

      {lastAction && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-[11px] text-cyan-300">
          {lastAction}
        </div>
      )}

      <div className="space-y-3">
        {signals.length ? signals.map((signal) => (
          <div key={signal.id} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs leading-5 font-medium text-slate-200">{signal.title}</p>
              <Badge variant={priorityVariant[signal.priority]}>{signal.priority}</Badge>
            </div>

            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[11px] text-slate-500">
              <span>{signal.source}</span>
              <span>{signal.age}</span>
              <span className="text-cyan-400">{signal.confidence}% confidence</span>
            </div>

            <div className="grid grid-cols-3 gap-2 mt-3">
              <button
                type="button"
                onClick={() => handleTriage(signal.id, 'for validation')}
                className="py-1.5 rounded-md bg-cyan-500/10 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20 transition-colors"
              >
                Validate
              </button>
              <button
                type="button"
                onClick={() => handleTriage(signal.id, 'for monitoring')}
                className="py-1.5 rounded-md bg-slate-800 text-[11px] font-medium text-slate-300 hover:bg-slate-700 transition-colors"
              >
                Monitor
              </button>
              <button
                type="button"
                onClick={() => handleTriage(signal.id, 'as dismissed')}
                className="py-1.5 rounded-md bg-red-500/10 text-[11px] font-medium text-red-300 hover:bg-red-500/20 transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
        )) : (
          <div className="py-7 text-center">
            <SafeIcon name="CheckCircle" size={20} className="mx-auto mb-2 text-green-400" />
            <p className="text-xs text-slate-400">All live signals have been triaged.</p>
          </div>
        )}
      </div>
    </GlassPanel>
  );
};

export default LiveSignalTriage;
