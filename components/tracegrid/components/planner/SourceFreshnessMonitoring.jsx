'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';

import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { freshnessRows, routeRegistry } from '@/lib/tracegrid/conductor-routing';

const statusStyles = {
  Current: { badge: 'green', bar: 'bg-green-400', icon: 'CheckCircle' },
  Delayed: { badge: 'warning', bar: 'bg-amber-400', icon: 'Clock' },
  Stale: { badge: 'red', bar: 'bg-red-400', icon: 'AlertTriangle' }
};

const SourceFreshnessMonitoring = () => {
  const sources = freshnessRows(routeRegistry(useRuntimeRegistry().registry));
  const [selectedId, setSelectedId] = useState(sources[0]?.id ?? '');
  const selectedSource = sources.find(source => source.id === selectedId) ?? sources[0];
  if (!selectedSource) return <GlassPanel className="p-5"><h3 className="text-base font-medium text-white">Source Freshness Monitoring</h3><p className="mt-3 text-xs text-slate-500">No collection source refresh history is available.</p></GlassPanel>;
  const staleCount = sources.filter((source) => source.status === 'Stale').length;

  return (
    <GlassPanel className="p-5">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="Activity" size={18} className="text-cyan-400" />
            <h3 className="text-base font-medium text-white">Source Freshness Monitoring</h3>
          </div>
          <p className="text-xs text-slate-400 mt-1">Track source recency against each collection domain refresh schedule.</p>
        </div>
        <div className="text-right shrink-0">
          <div className="text-lg font-semibold text-white">{staleCount}</div>
          <div className="text-[11px] text-slate-500">stale source domain</div>
        </div>
      </div>

      <div className="space-y-3">
        {sources.map((source) => {
          const style = statusStyles[source.status];

          return (
            <button
              type="button"
              key={source.id}
              onClick={() => setSelectedId(source.id)}
              className={`w-full text-left rounded-lg border p-4 transition-colors ${
                selectedSource?.id === source.id
                  ? 'border-cyan-500/60 bg-cyan-950/20'
                  : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-200">{source.name}</p>
                  <p className="text-xs text-slate-500 mt-1">Last update {source.lastUpdate} · Expected every {source.cadence}</p>
                </div>
                <Badge variant={style.badge}>{source.status}</Badge>
              </div>
              <div className="flex items-center gap-3 mt-3">
                <SafeIcon name={style.icon} size={15} className={source.status === 'Stale' ? 'text-red-400' : source.status === 'Delayed' ? 'text-amber-400' : 'text-green-400'} />
                <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${source.freshness}%` }} />
                </div>
                <span className="text-xs font-medium text-slate-300">{source.freshness}%</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/40 px-4 py-3 flex items-center gap-3">
        <SafeIcon name={statusStyles[selectedSource.status].icon} size={16} className={selectedSource.status === 'Stale' ? 'text-red-400' : selectedSource.status === 'Delayed' ? 'text-amber-400' : 'text-cyan-400'} />
        <p className="text-xs text-slate-400">{selectedSource.detail}</p>
      </div>
    </GlassPanel>
  );
};

export default SourceFreshnessMonitoring;
