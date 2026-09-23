'use client';

import React, { useState } from 'react';
import { FEED, SIGNAL_ENTITY_LINKS } from '@/components/tracegrid/data/emptyCollections';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';

const SignalEntityLinking = ({ nodes }) => {
  const [selectedSignalId, setSelectedSignalId] = useState(FEED[0]?.id ?? '');
  const [links, setLinks] = useState(SIGNAL_ENTITY_LINKS);
  const selectedSignal = FEED.find((signal) => signal.id === selectedSignalId);
  const linkedIds = links[selectedSignalId] || [];

  const linkedEntities = nodes.filter((node) => linkedIds.includes(node.id));

  const toggleEntity = (entityId) => {
    setLinks((current) => {
      const currentLinks = current[selectedSignalId] || [];
      const nextLinks = currentLinks.includes(entityId)
        ? currentLinks.filter((id) => id !== entityId)
        : [...currentLinks, entityId];

      return { ...current, [selectedSignalId]: nextLinks };
    });
  };

  return (
    <GlassPanel className="p-5">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="Link2" size={18} className="text-cyan-400" />
            <h2 className="text-lg font-semibold text-white">Signal Entity Linking</h2>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Associate incoming signals with entities in the active relationship graph.
          </p>
        </div>
        <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-300">
          {linkedEntities.length} linked
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-2">
          {FEED.map((signal) => (
            <button
              key={signal.id}
              onClick={() => setSelectedSignalId(signal.id)}
              className={`w-full rounded-lg border p-3 text-left transition-colors ${
                selectedSignalId === signal.id
                  ? 'border-cyan-500/60 bg-cyan-500/10'
                  : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-white">{signal.source}</span>
                <span className="text-xs text-slate-500">{signal.timestamp}</span>
              </div>
              <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-400">{signal.summary}</p>
            </button>
          ))}
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-cyan-400">Selected signal</p>
          <p className="mt-2 text-sm leading-6 text-slate-200">{selectedSignal?.summary ?? 'No collected signal selected.'}</p>
          <div className="mt-4 border-t border-slate-800 pt-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Link graph entities
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {nodes.map((node) => {
                const isLinked = linkedIds.includes(node.id);
                return (
                  <button
                    key={node.id}
                    onClick={() => toggleEntity(node.id)}
                    className={`flex items-center gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors ${
                      isLinked
                        ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-200'
                        : 'border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: node.itemStyle.color }} />
                    <span className="min-w-0 flex-1 truncate">{node.name}</span>
                    {isLinked && <SafeIcon name="Check" size={15} className="text-cyan-300" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </GlassPanel>
  );
};

export default SignalEntityLinking;
