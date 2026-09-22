'use client';

import React from 'react';
import Badge from '@/components/tracegrid/components/ui/Badge';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';

const AgentRunHistory = ({ runs }) => {
  return (
    <div className="pt-4 border-t border-slate-800/50">
      <div className="flex items-center gap-2 mb-3">
        <SafeIcon name="Clock" size={13} className="text-slate-500" />
        <span className="text-xs text-slate-500">Recent Run History</span>
      </div>

      <div className="space-y-2">
        {runs.map((run) => (
          <div key={run.id} className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-slate-300 truncate">{run.activity}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{run.timestamp}</p>
            </div>
            <Badge variant={run.status === 'Running' ? 'cyan' : 'default'}>
              {run.status}
            </Badge>
          </div>
        ))}
      </div>
    </div>
  );
};

export default AgentRunHistory;
