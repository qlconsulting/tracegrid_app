'use client';

import React from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';

const MISSION_STAGES = [
  { label: 'Planning', status: 'Complete', icon: 'Check' },
  { label: 'Collection', status: 'Active', icon: 'Radio' },
  { label: 'Validation', status: 'Queued', icon: 'ShieldCheck' },
  { label: 'Briefing', status: 'Pending', icon: 'FileText' }
];

const MissionProgressTracker = () => {
  return (
    <GlassPanel className="p-6">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h3 className="text-lg font-medium text-white">Mission Progress</h3>
          <p className="text-sm text-slate-400 mt-1">Operation Silent Dawn</p>
        </div>
        <span className="text-sm font-semibold text-cyan-400">42% Complete</span>
      </div>

      <div className="h-2 rounded-full bg-slate-800 overflow-hidden mb-6">
        <div className="h-full w-[42%] rounded-full bg-cyan-500 shadow-[0_0_12px_rgba(34,211,238,0.55)]" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {MISSION_STAGES.map((stage) => {
          const isActive = stage.status === 'Active';
          const isComplete = stage.status === 'Complete';

          return (
            <div key={stage.label} className="flex items-center gap-3 min-w-0">
              <div className={`p-2 rounded-lg ${
                isComplete
                  ? 'bg-green-500/15 text-green-400'
                  : isActive
                    ? 'bg-cyan-500/15 text-cyan-400'
                    : 'bg-slate-800 text-slate-500'
              }`}>
                <SafeIcon name={stage.icon} size={16} />
              </div>
              <div className="min-w-0">
                <p className="text-sm text-slate-200 truncate">{stage.label}</p>
                <p className={`text-xs ${
                  isComplete
                    ? 'text-green-400'
                    : isActive
                      ? 'text-cyan-400'
                      : 'text-slate-500'
                }`}>
                  {stage.status}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </GlassPanel>
  );
};

export default MissionProgressTracker;
