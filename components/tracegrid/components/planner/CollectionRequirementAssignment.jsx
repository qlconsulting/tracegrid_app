'use client';

import React from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { activeConductorRun, conductorAssignments } from '@/lib/tracegrid/conductor-surface';

const CollectionRequirementAssignment = () => {
  const { registry } = useRuntimeRegistry();
  const assignments = conductorAssignments(activeConductorRun(registry));

  return (
    <GlassPanel className="p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-base font-medium text-white">Collection Requirement Assignment</h3>
          <p className="text-xs text-slate-400 mt-1">Collection agents assigned by the Mission Conductor. Other agents cannot change this page.</p>
        </div>
        <SafeIcon name="Users" size={18} className="text-cyan-400" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {!assignments.length && <p className="text-sm text-slate-500">The Mission Conductor has not published collection assignments yet.</p>}
        {assignments.map((assignment) => (
            <div key={assignment.id} className="rounded-lg bg-slate-950/50 border border-slate-800 p-4">
              <div className="flex items-start justify-between gap-3 mb-3">
                <span className="text-sm text-slate-200 font-medium">{assignment.requirement}</span>
                <Badge variant="cyan">{assignment.status}</Badge>
              </div>
              <p className="text-xs text-slate-400">Assigned by the Mission Conductor</p>
              <p className="mt-2 text-sm text-white">{assignment.agentName}</p>
              <div className="flex items-center gap-2 mt-3 text-xs text-slate-400">
                <SafeIcon name="Activity" size={13} className="text-slate-500" />
                <span>{assignment.tools ? `${assignment.tools} tools for this task` : 'No tool assigned yet'}</span>
              </div>
              {assignment.splitOps && (
                <p className="mt-2 text-xs text-amber-300">TraceGrid split ops · replicas 1–16 hold {assignment.splitOps.first} tools, replicas 17–32 hold {assignment.splitOps.second}</p>
              )}
            </div>
        ))}
      </div>
    </GlassPanel>
  );
};

export default CollectionRequirementAssignment;
