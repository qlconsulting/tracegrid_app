'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { MOCK_REQUIREMENT_STATUS } from '@/components/tracegrid/data/mockData';

const statusVariants = {
  Active: 'cyan',
  'In Progress': 'green',
  'At Risk': 'red',
  Complete: 'default'
};

const RequirementStatusTracking = () => {
  const [requirements, setRequirements] = useState(MOCK_REQUIREMENT_STATUS);

  const updateStatus = (requirementId, status) => {
    setRequirements((current) =>
      current.map((requirement) =>
        requirement.id === requirementId ? { ...requirement, status, updated: 'Just now' } : requirement
      )
    );
  };

  return (
    <GlassPanel className="p-5">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="ClipboardCheck" size={18} className="text-cyan-400" />
            <h3 className="text-base font-medium text-white">Requirement Status Tracking</h3>
          </div>
          <p className="text-xs text-slate-400 mt-1">Monitor execution state, ownership, and completion across active requirements.</p>
        </div>
        <Badge variant="cyan">{requirements.filter((item) => item.status !== 'Complete').length} Open</Badge>
      </div>

      <div className="space-y-3">
        {requirements.map((requirement) => (
          <div key={requirement.id} className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono text-slate-500">{requirement.id}</span>
                  <Badge variant={statusVariants[requirement.status]}>{requirement.status}</Badge>
                </div>
                <h4 className="text-sm font-medium text-slate-100 mt-2">{requirement.title}</h4>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-slate-400">
                  <span className="flex items-center gap-1"><SafeIcon name="User" size={13} />{requirement.owner}</span>
                  <span className="flex items-center gap-1"><SafeIcon name="Clock" size={13} />Updated {requirement.updated}</span>
                </div>
              </div>

              <label className="flex items-center gap-3 shrink-0 text-xs text-slate-500">
                Status
                <select
                  value={requirement.status}
                  onChange={(event) => updateStatus(requirement.id, event.target.value)}
                  className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-sm text-slate-200 outline-hidden focus:border-cyan-500"
                >
                  {Object.keys(statusVariants).map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${requirement.progress}%` }} />
            </div>
          </div>
        ))}
      </div>
    </GlassPanel>
  );
};

export default RequirementStatusTracking;
