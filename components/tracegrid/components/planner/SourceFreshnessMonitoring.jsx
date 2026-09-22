'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';

const FRESHNESS_SOURCES = [
  {
    id: 'corporate',
    name: 'Corporate and Commercial Records',
    lastUpdate: '14m ago',
    cadence: '15 min',
    freshness: 96,
    status: 'Current',
    detail: 'Jurisdictional filings and ownership records are refreshing within the expected collection window.'
  },
  {
    id: 'open-source',
    name: 'Open-Source Intelligence Feeds',
    lastUpdate: '42m ago',
    cadence: '30 min',
    freshness: 78,
    status: 'Delayed',
    detail: 'Regional reporting feeds are behind their expected refresh interval and should be monitored.'
  },
  {
    id: 'restricted',
    name: 'Restricted and Obscure Sources',
    lastUpdate: '6h 18m ago',
    cadence: '2 hr',
    freshness: 31,
    status: 'Stale',
    detail: 'No corroborating restricted-source records have arrived during the active monitoring window.'
  }
];

const statusStyles = {
  Current: { badge: 'green', bar: 'bg-green-400', icon: 'CheckCircle' },
  Delayed: { badge: 'warning', bar: 'bg-amber-400', icon: 'Clock' },
  Stale: { badge: 'red', bar: 'bg-red-400', icon: 'AlertTriangle' }
};

const SourceFreshnessMonitoring = () => {
  const [selectedSource, setSelectedSource] = useState(FRESHNESS_SOURCES[0]);
  const staleCount = FRESHNESS_SOURCES.filter((source) => source.status === 'Stale').length;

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
        {FRESHNESS_SOURCES.map((source) => {
          const style = statusStyles[source.status];

          return (
            <button
              type="button"
              key={source.id}
              onClick={() => setSelectedSource(source)}
              className={`w-full text-left rounded-lg border p-4 transition-colors ${
                selectedSource.id === source.id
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
