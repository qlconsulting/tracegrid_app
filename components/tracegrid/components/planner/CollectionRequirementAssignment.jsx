'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { MOCK_AGENTS } from '@/components/tracegrid/data/mockData';

const INITIAL_ASSIGNMENTS = [
  { id: 'search-news', requirement: 'Search and News Discovery', agentId: 'a4' },
  { id: 'direct-web', requirement: 'Direct Web Sources', agentId: 'a3' },
  { id: 'specialized-data', requirement: 'Specialized Data Sources', agentId: 'a5' }
];

const CollectionRequirementAssignment = () => {
  const [assignments, setAssignments] = useState(INITIAL_ASSIGNMENTS);

  const updateAssignment = (assignmentId, agentId) => {
    setAssignments((current) =>
      current.map((assignment) =>
        assignment.id === assignmentId ? { ...assignment, agentId } : assignment
      )
    );
  };

  return (
    <GlassPanel className="p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-base font-medium text-white">Collection Requirement Assignment</h3>
          <p className="text-xs text-slate-400 mt-1">Assign collection agents to each active information conduit.</p>
        </div>
        <SafeIcon name="Users" size={18} className="text-cyan-400" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {assignments.map((assignment) => {
          const agent = MOCK_AGENTS.find((item) => item.id === assignment.agentId);

          return (
            <div key={assignment.id} className="rounded-lg bg-slate-950/50 border border-slate-800 p-4">
              <div className="flex items-start justify-between gap-3 mb-3">
                <span className="text-sm text-slate-200 font-medium">{assignment.requirement}</span>
                <Badge variant={agent?.status === 'Active' ? 'cyan' : 'default'}>
                  {agent?.status || 'Unassigned'}
                </Badge>
              </div>

              <label className="block text-xs text-slate-500 mb-1.5" htmlFor={`assignment-${assignment.id}`}>
                Assigned Agent
              </label>
              <select
                id={`assignment-${assignment.id}`}
                value={assignment.agentId}
                onChange={(event) => updateAssignment(assignment.id, event.target.value)}
                className="w-full rounded-md bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-slate-200 outline-hidden focus:border-cyan-500"
              >
                {MOCK_AGENTS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-2 mt-3 text-xs text-slate-400">
                <SafeIcon name="Activity" size={13} className="text-slate-500" />
                <span>{agent?.task}</span>
              </div>
            </div>
          );
        })}
      </div>
    </GlassPanel>
  );
};

export default CollectionRequirementAssignment;
