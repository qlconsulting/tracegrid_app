'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';

const initialCandidates = [
  {
    id: 'dup-01',
    signal: 'Unscheduled vessel activity near Port Facility B',
    match: 'Port Facility B container transfer',
    similarity: 94,
    sources: ['Maritime Watch', 'Satellite Imagery'],
    status: 'High'
  },
  {
    id: 'dup-02',
    signal: 'Target Alpha logistics intermediary identified',
    match: 'New financial intermediary linked to Target Alpha',
    similarity: 82,
    sources: ['Corporate Registry', 'DarkWeb Forum'],
    status: 'Medium'
  },
  {
    id: 'dup-03',
    signal: 'Container 409 referenced in regional transit notice',
    match: 'Project Omega timeline statement',
    similarity: 71,
    sources: ['News Monitor', 'Intercepted Comms'],
    status: 'Medium'
  }
];

const priorityVariant = {
  High: 'red',
  Medium: 'warning'
};

const SignalDeduplicationQueue = () => {
  const [candidates, setCandidates] = useState(initialCandidates);
  const [message, setMessage] = useState('');

  const resolveCandidate = (id, action) => {
    const candidate = candidates.find((item) => item.id === id);
    setCandidates((items) => items.filter((item) => item.id !== id));
    setMessage(`${candidate.signal} ${action}.`);
  };

  return (
    <GlassPanel className="p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-medium text-white">Signal Deduplication Queue</h3>
            <Badge variant="purple">{candidates.length}</Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">Potentially overlapping signals awaiting resolution</p>
        </div>
        <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center">
          <SafeIcon name="GitMerge" size={16} />
        </div>
      </div>

      {message && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-purple-500/10 border border-purple-500/20 text-[11px] text-purple-300">
          {message}
        </div>
      )}

      <div className="space-y-3">
        {candidates.length ? candidates.map((candidate) => (
          <div key={candidate.id} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs leading-5 font-medium text-slate-200">{candidate.signal}</p>
              <Badge variant={priorityVariant[candidate.status]}>{candidate.similarity}% match</Badge>
            </div>

            <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-500">
              <SafeIcon name="CornerDownRight" size={12} className="text-purple-400" />
              <span className="truncate">Possible duplicate: {candidate.match}</span>
            </div>

            <div className="flex flex-wrap gap-1.5 mt-3">
              {candidate.sources.map((source) => (
                <span key={source} className="px-2 py-1 rounded-md bg-slate-800 text-[10px] text-slate-400">
                  {source}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 mt-3">
              <button
                type="button"
                onClick={() => resolveCandidate(candidate.id, 'merged with the matching signal')}
                className="py-1.5 rounded-md bg-purple-500/10 text-[11px] font-medium text-purple-300 hover:bg-purple-500/20 transition-colors"
              >
                <SafeIcon name="GitMerge" size={12} className="inline mr-1" />
                Merge signals
              </button>
              <button
                type="button"
                onClick={() => resolveCandidate(candidate.id, 'retained as a separate signal')}
                className="py-1.5 rounded-md bg-slate-800 text-[11px] font-medium text-slate-300 hover:bg-slate-700 transition-colors"
              >
                Keep separate
              </button>
            </div>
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
