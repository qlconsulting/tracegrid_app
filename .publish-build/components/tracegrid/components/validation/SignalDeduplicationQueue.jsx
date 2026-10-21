'use client';

import React from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { recordsFor, routeRegistry } from '@/lib/tracegrid/conductor-routing';

const SignalDeduplicationQueue = () => {
  const candidates = recordsFor(routeRegistry(useRuntimeRegistry().registry), 'validation.dedup');

  return (
    <GlassPanel className="p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-medium text-white">Signal Deduplication Queue</h3>
            <Badge variant="purple">{candidates.length}</Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">Same-source repeats are omitted. A record from a different source stays separate.</p>
        </div>
        <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center">
          <SafeIcon name="GitMerge" size={16} />
        </div>
      </div>
      <div className="space-y-3">
        {candidates.length ? candidates.map((candidate) => (
          <div key={candidate.id} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
            <p className="text-xs leading-5 font-medium text-slate-200">{candidate.title}</p>
            <p className="mt-2 text-[11px] text-slate-500">{candidate.summary}</p>
          </div>
        )) : (
          <div className="py-7 text-center">
            <SafeIcon name="CheckCircle" size={20} className="mx-auto mb-2 text-green-400" />
            <p className="text-xs text-slate-400">No duplicate signal candidates remain.</p>
          </div>
        )}
      </div>
    </GlassPanel>
  );
};

export default SignalDeduplicationQueue;
