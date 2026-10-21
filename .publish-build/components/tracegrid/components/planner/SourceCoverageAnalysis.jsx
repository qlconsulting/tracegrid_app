'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { coverageRows, routeRegistry } from '@/lib/tracegrid/conductor-routing';
import { SOURCE_COVERAGE } from '@/components/tracegrid/data/emptyCollections';

const statusStyles = {
  Strong: { badge: 'green', bar: 'bg-green-400' },
  Adequate: { badge: 'cyan', bar: 'bg-cyan-400' },
  Gap: { badge: 'red', bar: 'bg-red-400' },
};

const SourceCoverageAnalysis = () => {
  const { registry } = useRuntimeRegistry();
  const measured = coverageRows(routeRegistry(registry));
  const sources = measured.length ? measured : SOURCE_COVERAGE;
  const [selectedId, setSelectedId] = useState(sources[0]?.id ?? '');
  const selectedSource = sources.find(source => source.id === selectedId) ?? sources[0];
  if (!selectedSource) return <GlassPanel className="p-5"><h3 className="text-base font-medium text-white">Source Coverage Analysis</h3><p className="mt-3 text-xs text-slate-500">Coverage has not been measured. Collect and validate source records first.</p></GlassPanel>;

  return (
    <GlassPanel className="p-5">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="PieChart" size={18} className="text-cyan-400" />
            <h3 className="text-base font-medium text-white">Source Coverage Analysis</h3>
          </div>
          <p className="text-xs text-slate-400 mt-1">Current source-domain coverage against active collection requirements.</p>
        </div>
        <div className="text-right shrink-0">
          <div className="text-lg font-semibold text-white">{sources.length ? Math.round(sources.reduce((sum, source) => sum + source.coverage, 0) / sources.length) : 0}%</div>
          <div className="text-[11px] text-slate-500">Overall coverage</div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
        {sources.map((source) => {
          const style = statusStyles[source.status];

          return (
            <button
              type="button"
              key={source.id}
              onClick={() => setSelectedId(source.id)}
              className={`text-left rounded-lg border p-4 transition-colors ${
                selectedSource?.id === source.id
                  ? 'border-cyan-500/60 bg-cyan-950/20'
                  : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-medium leading-5 text-slate-200">{source.name}</span>
                <Badge variant={style.badge}>{source.status}</Badge>
              </div>
              <div className="flex items-end justify-between mt-4">
                <span className="text-2xl font-semibold text-white">{source.coverage}%</span>
                <span className="text-[11px] text-slate-500">{source.sources} sources</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 mt-2 overflow-hidden">
                <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${source.coverage}%` }} />
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
        <SafeIcon name={selectedSource.status === 'Gap' ? 'AlertTriangle' : 'BarChart2'} size={16} className={selectedSource.status === 'Gap' ? 'text-red-400' : 'text-cyan-400'} />
        <p className="text-xs text-slate-400 flex-1">{selectedSource.detail}</p>
        <span className="text-xs text-slate-300 shrink-0">{selectedSource.signals} signals collected</span>
      </div>
    </GlassPanel>
  );
};

export default SourceCoverageAnalysis;
