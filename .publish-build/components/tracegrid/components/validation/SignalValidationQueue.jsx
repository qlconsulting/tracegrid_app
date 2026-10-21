'use client';

import React from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { recordsFor, routeRegistry } from '@/lib/tracegrid/conductor-routing';

const SignalValidationQueue = () => {
  const queue = recordsFor(routeRegistry(useRuntimeRegistry().registry), 'validation.queue');

  return (
    <GlassPanel className="p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-medium text-white">Signal Validation Queue</h3>
          <p className="text-xs text-slate-500 mt-1">{queue.length} conductor assessments</p>
        </div>
        <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center">
          <SafeIcon name="List" size={16} />
        </div>
      </div>
      <div className="space-y-2">
        {queue.length ? queue.map((signal) => (
          <div key={signal.id} className="p-3 rounded-lg border border-slate-800 bg-slate-950/40">
            <p className="text-xs font-medium text-slate-200 leading-5">{signal.summary}</p>
            <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-slate-500">
              <Badge variant="cyan">{signal.status}</Badge>
              <span>{signal.title}</span>
              <span>{signal.at}</span>
            </div>
          </div>
        )) : (
          <div className="py-8 text-center text-xs text-slate-500">
            <SafeIcon name="CheckCircle" size={20} className="mx-auto mb-2 text-green-400" />
            Validation queue is clear.
          </div>
        )}
      </div>
    </GlassPanel>
  );
};

export default SignalValidationQueue;
