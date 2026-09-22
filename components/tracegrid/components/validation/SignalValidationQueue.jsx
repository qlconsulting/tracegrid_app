'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { MOCK_SIGNAL_VALIDATION_QUEUE } from '@/components/tracegrid/data/mockData';

const priorityVariant = {
  High: 'red',
  Medium: 'warning',
  Low: 'cyan',
};

const SignalValidationQueue = () => {
  const [queue, setQueue] = useState(MOCK_SIGNAL_VALIDATION_QUEUE);

  const moveToReview = (id) => {
    setQueue((items) => items.filter((item) => item.id !== id));
  };

  return (
    <GlassPanel className="p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-medium text-white">Signal Validation Queue</h3>
          <p className="text-xs text-slate-500 mt-1">{queue.length} signals awaiting review</p>
        </div>
        <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center">
          <SafeIcon name="List" size={16} />
        </div>
      </div>

      <div className="space-y-2">
        {queue.length ? queue.map((signal) => (
          <div key={signal.id} className="p-3 rounded-lg border border-slate-800 bg-slate-950/40">
            <div className="flex items-start gap-2">
              <div className="mt-0.5 text-slate-500">
                <SafeIcon name="Radio" size={14} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-medium text-slate-200 leading-5">{signal.title}</p>
                  <Badge variant={priorityVariant[signal.priority]}>{signal.priority}</Badge>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[11px] text-slate-500">
                  <span>{signal.id.toUpperCase()}</span>
                  <span>{signal.source}</span>
                  <span>{signal.timestamp}</span>
                </div>
                <div className="flex items-center justify-between mt-3">
                  <span className="text-[11px] text-cyan-400">{signal.stage}</span>
                  <button
                    type="button"
                    onClick={() => moveToReview(signal.id)}
                    className="text-[11px] font-medium text-slate-300 hover:text-cyan-300 transition-colors"
                  >
                    Review <SafeIcon name="ArrowRight" size={12} className="inline ml-1" />
                  </button>
                </div>
              </div>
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
