'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { SOURCE_GAP_RECOMMENDATIONS } from '@/components/tracegrid/data/emptyCollections';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { activeConductorRun } from '@/lib/tracegrid/conductor-surface';

const priorityVariants = {
  High: 'red',
  Medium: 'warning',
  Low: 'cyan',
};

const SourceGapRecommendations = () => {
  const { registry } = useRuntimeRegistry();
  const conductorGaps = (activeConductorRun(registry)?.result?.gaps ?? []).map((gap, index) => ({ id: `conductor-${index}`, priority: 'High', domain: 'Mission Conductor', action: 'Conductor limitation', detail: gap, impact: 'Published by the Mission Conductor', assignee: 'Mission Conductor' }));
  const [dismissed, setDismissed] = useState([]);
  const recommendations = [...conductorGaps, ...SOURCE_GAP_RECOMMENDATIONS].filter(item => !dismissed.includes(item.id));

  const dismissRecommendation = (id) => {
    setDismissed((current) => [...current, id]);
  };

  return (
    <GlassPanel className="p-5">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="Compass" size={18} className="text-amber-400" />
            <h3 className="text-base font-medium text-white">Source Gap Recommendations</h3>
          </div>
          <p className="text-xs text-slate-400 mt-1">Suggested collection actions based on current domain coverage gaps.</p>
        </div>
        <Badge variant="warning">{recommendations.length} actions</Badge>
      </div>

      <div className="space-y-3">
        {recommendations.map((recommendation) => (
          <div key={recommendation.id} className="rounded-lg border border-slate-800 bg-slate-950/40 p-4">
            <div className="flex items-start gap-3">
              <SafeIcon name="Target" size={17} className="text-cyan-400 mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-medium text-slate-200">{recommendation.action}</h4>
                  <Badge variant={priorityVariants[recommendation.priority]}>{recommendation.priority}</Badge>
                </div>
                <p className="text-xs text-cyan-400 mt-1">{recommendation.domain}</p>
                <p className="text-xs leading-5 text-slate-400 mt-2">{recommendation.detail}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
                  <span className="text-[11px] text-slate-500">{recommendation.impact}</span>
                  <span className="text-[11px] text-slate-300">Assign: {recommendation.assignee}</span>
                </div>
              </div>
              {!String(recommendation.id).startsWith('conductor-') && <button
                type="button"
                onClick={() => dismissRecommendation(recommendation.id)}
                className="text-slate-500 hover:text-slate-200 transition-colors"
                aria-label={`Dismiss ${recommendation.action}`}
              >
                <SafeIcon name="X" size={16} />
              </button>}
            </div>
          </div>
        ))}

        {!recommendations.length && (
          <div className="rounded-lg border border-dashed border-slate-700 p-5 text-center text-sm text-slate-500">
            No source-gap recommendations remain.
          </div>
        )}
      </div>
    </GlassPanel>
  );
};

export default SourceGapRecommendations;
