'use client';

import React, { useState } from 'react';
import { ExecutionRecords } from '@/components/tracegrid/ExecutionRecords';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import Badge from '@/components/tracegrid/components/ui/Badge';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import EvidenceExportPackages from '@/components/tracegrid/components/EvidenceExportPackages';
import EvidenceCorroborationMatrix from '@/components/tracegrid/components/EvidenceCorroborationMatrix';
import { MOCK_EVIDENCE } from '@/components/tracegrid/data/mockData';

const EvidenceExplorer = () => {
  const [selected, setSelected] = useState(MOCK_EVIDENCE[0]);

  return (
    <div className="flex flex-col h-full space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white mb-2">Evidence Explorer</h1>
        <p className="text-slate-400 text-sm">Browse and analyze validated intelligence items.</p>
      </header>

      <ExecutionRecords />
      <p className="text-xs text-slate-500">Supplied demo evidence — actual tool results and their provenance appear in the execution records above.</p>
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-6">
        {/* Filters Panel */}
        <GlassPanel className="w-full lg:w-64 p-4 overflow-y-auto shrink-0 hidden lg:block">
          <div className="flex items-center gap-2 text-white font-medium mb-6">
            <SafeIcon name="Filter" size={16} /> Filters
          </div>

          <div className="space-y-6">
            <div>
              <label className="text-xs text-slate-500 uppercase tracking-wider mb-2 block">Source Type</label>
              <div className="space-y-2">
                {['Documents', 'Communications', 'Imagery', 'Financial'].map(f => (
                  <label key={f} className="flex items-center gap-2 text-sm text-slate-300">
                    <input type="checkbox" className="rounded-sm bg-slate-900 border-slate-700 text-cyan-500" /> {f}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-500 uppercase tracking-wider mb-2 block">Min Confidence</label>
              <input type="range" min="0" max="100" defaultValue="70" className="w-full accent-cyan-500" />
              <div className="text-right text-xs text-cyan-400">70%</div>
            </div>
          </div>
        </GlassPanel>

        {/* List Panel */}
        <div className="flex-1 flex flex-col gap-4 min-w-0">
          <div className="relative">
            <SafeIcon name="Search" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
            <input type="text" placeholder="Search evidence..." className="w-full bg-slate-900/50 border border-slate-700/50 rounded-lg pl-10 pr-4 py-2 text-sm text-white focus:outline-hidden focus:border-cyan-500" />
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 pr-2">
            {MOCK_EVIDENCE.map(item => (
              <GlassPanel
                key={item.id}
                className={`p-4 cursor-pointer transition-all ${selected?.id === item.id ? 'border-cyan-500/50 bg-cyan-900/10' : 'hover:border-slate-600'}`}
                onClick={() => setSelected(item)}
              >
                <div className="flex justify-between items-start mb-2">
                  <h4 className="text-sm font-medium text-white line-clamp-1">{item.headline}</h4>
                  <Badge variant={item.confidence > 90 ? 'green' : 'warning'}>{item.confidence}%</Badge>
                </div>
                <p className="text-xs text-slate-400 line-clamp-2 mb-3">{item.summary}</p>
                <div className="flex justify-between items-center text-[10px] text-slate-500">
                  <span>{item.date}</span>
                  <span className="flex items-center gap-1"><SafeIcon name="Link2" size={10} /> {item.sources} sources</span>
                </div>
              </GlassPanel>
            ))}
          </div>
        </div>

        {/* Details Panel */}
        <GlassPanel className="w-full lg:w-96 p-6 overflow-y-auto shrink-0 hidden md:block">
          {selected ? (
            <div className="space-y-6">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Badge variant={selected.confidence > 90 ? 'green' : 'warning'}>{selected.confidence}% Confident</Badge>
                  <span className="text-xs text-slate-500">{selected.date}</span>
                </div>
                <h2 className="text-lg font-medium text-white mb-3">{selected.headline}</h2>
                <p className="text-sm text-slate-300 leading-relaxed bg-slate-900/50 p-4 rounded-lg border border-slate-800">{selected.summary}</p>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Extracted Entities</h4>
                <div className="flex flex-wrap gap-2">
                  {selected.entities.map(e => (
                    <span key={e} className="px-2.5 py-1 rounded-sm bg-purple-500/10 text-purple-400 border border-purple-500/20 text-xs flex items-center gap-1">
                      <SafeIcon name="Hash" size={12} /> {e}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Lineage</h4>
                <div className="p-3 bg-slate-900/50 rounded-lg border border-slate-800 text-sm text-slate-400">
                  <div className="flex items-center gap-2 mb-2"><SafeIcon name="FileText" size={14} className="text-cyan-400"/> Source Document A</div>
                  <div className="pl-6 text-xs border-l border-slate-700 ml-1.5 py-1">Validated by Agent v2.1</div>
                </div>
              </div>

              <EvidenceCorroborationMatrix evidence={selected} />
              <EvidenceExportPackages evidence={selected} />
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-slate-500 text-sm">Select an item to view details</div>
          )}
        </GlassPanel>
      </div>
    </div>
  );
};

export default EvidenceExplorer;
