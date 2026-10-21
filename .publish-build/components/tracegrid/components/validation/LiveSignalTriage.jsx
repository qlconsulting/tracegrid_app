'use client';

import React from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { recordsFor, routeRegistry } from '@/lib/tracegrid/conductor-routing';

const LiveSignalTriage = () => {
  const signals = recordsFor(routeRegistry(useRuntimeRegistry().registry), 'validation.triage').filter(item => item.kind === 'collection-return' && (item.status === 'Received' || item.status === 'Pending Validation'));

  return (
    <GlassPanel className="p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
            <h3 className="text-sm font-medium text-white">Live Signal Triage</h3>
          </div>
          <p className="text-xs text-slate-500 mt-1">Returns awaiting the Mission Conductor&apos;s validation</p>
        </div>
        <SafeIcon name="Activity" size={17} className="text-cyan-400" />
      </div>
      <div className="space-y-3">
        {signals.length ? signals.map((signal) => (
          <div key={signal.id} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs leading-5 font-medium text-slate-200">{signal.summary}</p>
              <Badge variant="warning">{signal.status}</Badge>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">{signal.at}</p>
          </div>
        )) : (
          <div className="py-7 text-center">
            <SafeIcon name="CheckCircle" size={20} className="mx-auto mb-2 text-green-400" />
            <p className="text-xs text-slate-400">No unvalidated returns are waiting.</p>
          </div>
        )}
      </div>
    </GlassPanel>
  );
};

export default LiveSignalTriage;
