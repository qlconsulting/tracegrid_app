'use client';

import React, { useMemo, useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import Badge from '@/components/tracegrid/components/ui/Badge';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import { MOCK_EVIDENCE_CORROBORATION } from '@/components/tracegrid/data/mockData';

const stanceStyles = {
  Supports: { icon: 'CheckCircle', color: 'text-emerald-400', variant: 'green' },
  Conflicts: { icon: 'AlertTriangle', color: 'text-amber-400', variant: 'warning' },
  Pending: { icon: 'Clock', color: 'text-slate-400', variant: 'default' }
};

const EvidenceCorroborationMatrix = ({ evidence }) => {
  const [expanded, setExpanded] = useState(false);
  const matrix = useMemo(
    () => MOCK_EVIDENCE_CORROBORATION.find((item) => item.evidenceId === evidence?.id),
    [evidence]
  );

  if (!matrix) return null;

  const visibleSources = expanded ? matrix.sources : matrix.sources.slice(0, 2);
  const supportCount = matrix.sources.filter((source) => source.stance === 'Supports').length;

  return (
    <GlassPanel className="p-4 border border-slate-800">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-white">
            <SafeIcon name="Grid" size={15} className="text-cyan-400" />
            Evidence Corroboration Matrix
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {supportCount} of {matrix.sources.length} sources support this assessment.
          </p>
        </div>
        <Badge variant={matrix.status === 'Corroborated' ? 'green' : 'warning'}>
          {matrix.status}
        </Badge>
      </div>

      <div className="mb-3 rounded-lg border border-slate-800 bg-slate-900/50 p-3">
        <p className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">Key claim</p>
        <p className="text-xs leading-relaxed text-slate-300">{matrix.claim}</p>
      </div>

      <div className="space-y-2">
        {visibleSources.map((source) => {
          const style = stanceStyles[source.stance];
          return (
            <div key={source.id} className="flex items-center gap-3 rounded-lg border border-slate-800/80 bg-slate-950/30 p-2.5">
              <SafeIcon name={style.icon} size={15} className={style.color} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium text-slate-200">{source.name}</span>
                  <span className="text-[10px] text-slate-500">{source.confidence}% confidence</span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">{source.detail}</p>
              </div>
              <Badge variant={style.variant}>{source.stance}</Badge>
            </div>
          );
        })}
      </div>

      {matrix.sources.length > 2 && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="mt-3 flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300"
        >
          <SafeIcon name={expanded ? 'ChevronUp' : 'ChevronDown'} size={14} />
          {expanded ? 'Show less' : `View ${matrix.sources.length - 2} more sources`}
        </button>
      )}
    </GlassPanel>
  );
};

export default EvidenceCorroborationMatrix;
