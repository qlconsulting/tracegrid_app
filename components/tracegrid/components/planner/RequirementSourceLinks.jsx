'use client';

import React, { useMemo, useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { MOCK_REQUIREMENT_STATUS, MOCK_SOURCE_COVERAGE } from '@/components/tracegrid/data/mockData';

const INITIAL_LINKS = {
  'ir-01': ['corporate-records', 'restricted-sources'],
  'ir-02': ['open-source'],
  'ir-03': ['restricted-sources', 'corporate-records'],
  'ir-04': ['open-source', 'corporate-records']
};

const RequirementSourceLinks = () => {
  const [selectedRequirementId, setSelectedRequirementId] = useState('ir-01');
  const [links, setLinks] = useState(INITIAL_LINKS);

  const selectedRequirement = useMemo(
    () => MOCK_REQUIREMENT_STATUS.find((item) => item.id === selectedRequirementId),
    [selectedRequirementId]
  );

  const toggleSourceLink = (sourceId) => {
    setLinks((current) => {
      const currentLinks = current[selectedRequirementId] || [];
      const nextLinks = currentLinks.includes(sourceId)
        ? currentLinks.filter((id) => id !== sourceId)
        : [...currentLinks, sourceId];

      return { ...current, [selectedRequirementId]: nextLinks };
    });
  };

  const linkedSources = links[selectedRequirementId] || [];

  return (
    <GlassPanel className="p-5">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="GitBranch" size={18} className="text-cyan-400" />
            <h3 className="text-base font-medium text-white">Requirement-to-Source Links</h3>
          </div>
          <p className="text-xs text-slate-400 mt-1">Map active requirements to the source domains supporting collection.</p>
        </div>
        <Badge variant="cyan">{linkedSources.length} linked</Badge>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="space-y-2">
          <span className="block text-xs font-medium uppercase tracking-wider text-slate-500">Requirements</span>
          {MOCK_REQUIREMENT_STATUS.map((requirement) => (
            <button
              type="button"
              key={requirement.id}
              onClick={() => setSelectedRequirementId(requirement.id)}
              className={`w-full rounded-lg border p-3 text-left transition-colors ${
                selectedRequirementId === requirement.id
                  ? 'border-cyan-500/60 bg-cyan-950/20'
                  : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-mono text-slate-500">{requirement.id}</span>
                <span className="text-[11px] text-slate-500">{(links[requirement.id] || []).length} sources</span>
              </div>
              <p className="mt-1 text-sm font-medium text-slate-200">{requirement.title}</p>
            </button>
          ))}
        </div>

        <div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
            <div className="flex items-center gap-2 mb-1">
              <SafeIcon name="Target" size={15} className="text-cyan-400" />
              <span className="text-xs font-mono text-slate-500">{selectedRequirement?.id}</span>
            </div>
            <p className="text-sm font-medium text-slate-100">{selectedRequirement?.title}</p>
            <p className="text-xs text-slate-400 mt-2">Select each source domain that contributes evidence to this requirement.</p>
          </div>

          <div className="space-y-2 mt-3">
            {MOCK_SOURCE_COVERAGE.map((source) => {
              const isLinked = linkedSources.includes(source.id);

              return (
                <button
                  type="button"
                  key={source.id}
                  onClick={() => toggleSourceLink(source.id)}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                    isLinked
                      ? 'border-cyan-500/60 bg-cyan-950/20'
                      : 'border-slate-800 bg-slate-950/40 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-200">{source.name}</p>
                      <p className="text-xs text-slate-500 mt-1">{source.sources} sources · {source.coverage}% coverage</p>
                    </div>
                    <SafeIcon name={isLinked ? 'CheckCircle' : 'Link'} size={18} className={isLinked ? 'text-cyan-400' : 'text-slate-500'} />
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

export default RequirementSourceLinks;
