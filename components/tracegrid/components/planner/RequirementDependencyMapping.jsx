'use client';

import React, { useMemo, useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { MOCK_REQUIREMENT_STATUS } from '@/components/tracegrid/data/mockData';

const INITIAL_DEPENDENCIES = {
  'ir-01': ['ir-04'],
  'ir-02': [],
  'ir-03': ['ir-01', 'ir-04'],
  'ir-04': []
};

const RequirementDependencyMapping = () => {
  const [selectedId, setSelectedId] = useState('ir-03');
  const [dependencies, setDependencies] = useState(INITIAL_DEPENDENCIES);
  const selected = useMemo(
    () => MOCK_REQUIREMENT_STATUS.find((requirement) => requirement.id === selectedId),
    [selectedId]
  );
  const currentDependencies = dependencies[selectedId] || [];

  const toggleDependency = (dependencyId) => {
    setDependencies((current) => {
      const linked = current[selectedId] || [];
      const next = linked.includes(dependencyId)
        ? linked.filter((id) => id !== dependencyId)
        : [...linked, dependencyId];

      return { ...current, [selectedId]: next };
    });
  };

  return (
    <GlassPanel className="p-5">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="GitMerge" size={18} className="text-cyan-400" />
            <h3 className="text-base font-medium text-white">Requirement Dependency Mapping</h3>
          </div>
          <p className="text-xs text-slate-400 mt-1">Define prerequisite requirements that must be resolved before collection can advance.</p>
        </div>
        <Badge variant="cyan">{currentDependencies.length} prerequisites</Badge>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="space-y-2">
          <span className="block text-xs font-medium uppercase tracking-wider text-slate-500">Requirements</span>
          {MOCK_REQUIREMENT_STATUS.map((requirement) => (
            <button
              type="button"
              key={requirement.id}
              onClick={() => setSelectedId(requirement.id)}
              className={`w-full rounded-lg border p-3 text-left transition-colors ${
                selectedId === requirement.id
                  ? 'border-cyan-500/60 bg-cyan-950/20'
                  : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-mono text-slate-500">{requirement.id}</span>
                <span className="text-[11px] text-slate-500">{(dependencies[requirement.id] || []).length} dependencies</span>
              </div>
              <p className="mt-1 text-sm font-medium text-slate-200">{requirement.title}</p>
            </button>
          ))}
        </div>

        <div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
            <div className="flex items-center gap-2 mb-1">
              <SafeIcon name="Target" size={15} className="text-cyan-400" />
              <span className="text-xs font-mono text-slate-500">{selected?.id}</span>
            </div>
            <p className="text-sm font-medium text-slate-100">{selected?.title}</p>
            <p className="text-xs text-slate-400 mt-2">Select requirements that must be completed or advanced before this requirement can proceed.</p>
          </div>

          <div className="space-y-2 mt-3">
            {MOCK_REQUIREMENT_STATUS.filter((requirement) => requirement.id !== selectedId).map((requirement) => {
              const isDependency = currentDependencies.includes(requirement.id);

              return (
                <button
                  type="button"
                  key={requirement.id}
                  onClick={() => toggleDependency(requirement.id)}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                    isDependency
                      ? 'border-amber-500/60 bg-amber-950/20'
                      : 'border-slate-800 bg-slate-950/40 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-200">{requirement.title}</p>
                      <p className="text-xs text-slate-500 mt-1">{requirement.owner} · {requirement.status}</p>
                    </div>
                    <SafeIcon name={isDependency ? 'CheckCircle' : 'GitMerge'} size={18} className={isDependency ? 'text-amber-400' : 'text-slate-500'} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </GlassPanel>
  );
};

export default RequirementDependencyMapping;
