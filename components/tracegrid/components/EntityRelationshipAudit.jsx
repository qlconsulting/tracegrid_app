'use client';

import React from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';

const actionStyles = {
  Added: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  Removed: 'border-red-500/30 bg-red-500/10 text-red-300',
  Updated: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300'
};

const EntityRelationshipAudit = ({ entries }) => {
  return (
    <GlassPanel className="p-5">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="ClipboardList" size={18} className="text-cyan-400" />
            <h2 className="text-lg font-semibold text-white">Entity Relationship Audit</h2>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Track entity and relationship changes made within the active graph.
          </p>
        </div>
        <span className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300">
          {entries.length} events
        </span>
      </div>

      <div className="space-y-3">
        {entries.map((entry, index) => (
          <div key={`${entry.timestamp}-${index}`} className="flex gap-3 rounded-lg border border-slate-800 bg-slate-900/50 p-3">
            <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${actionStyles[entry.action]}`}>
              <SafeIcon name={entry.action === 'Added' ? 'Plus' : entry.action === 'Removed' ? 'Minus' : 'Edit3'} size={14} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-white">{entry.title}</p>
                <span className="text-xs text-slate-500">{entry.timestamp}</span>
              </div>
              <p className="mt-1 text-xs leading-5 text-slate-400">{entry.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </GlassPanel>
  );
};

export default EntityRelationshipAudit;
