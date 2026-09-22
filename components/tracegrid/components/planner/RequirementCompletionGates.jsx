'use client';

import React, { useMemo, useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { MOCK_REQUIREMENT_STATUS } from '@/components/tracegrid/data/mockData';

const INITIAL_GATES = [
  {
    id: 'gate-01',
    requirementId: 'ir-01',
    name: 'Entity Control Threshold',
    condition: 'Resolve at least 3 controlling entities with 80% confidence.',
    status: 'Pending',
    reviewer: 'Validation Agent'
  },
  {
    id: 'gate-02',
    requirementId: 'ir-02',
    name: 'Logistics Pattern Confirmation',
    condition: 'Confirm activity across 2 independent source domains.',
    status: 'Approved',
    reviewer: 'QA/QC Agent'
  },
  {
    id: 'gate-03',
    requirementId: 'ir-03',
    name: 'Financial Record Corroboration',
    condition: 'Validate restricted-source records against one primary record.',
    status: 'Blocked',
    reviewer: 'Validation Agent'
  },
  {
    id: 'gate-04',
    requirementId: 'ir-04',
    name: 'Alias Resolution Confidence',
    condition: 'Reach a minimum 85% confidence score for mapped aliases.',
    status: 'Approved',
    reviewer: 'Entity Discovery'
  }
];

const gateVariants = {
  Pending: 'warning',
  Approved: 'green',
  Blocked: 'red'
};

const RequirementCompletionGates = () => {
  const [gates, setGates] = useState(INITIAL_GATES);
  const [selectedRequirementId, setSelectedRequirementId] = useState('ir-03');
  const selectedRequirement = useMemo(
    () => MOCK_REQUIREMENT_STATUS.find((item) => item.id === selectedRequirementId),
    [selectedRequirementId]
  );
  const selectedGate = gates.find((gate) => gate.requirementId === selectedRequirementId);

  const updateGate = (status) => {
    setGates((current) =>
      current.map((gate) =>
        gate.requirementId === selectedRequirementId ? { ...gate, status } : gate
      )
    );
  };

  return (
    <GlassPanel className="p-5">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="Lock" size={18} className="text-cyan-400" />
            <h3 className="text-base font-medium text-white">Requirement Completion Gates</h3>
          </div>
          <p className="text-xs text-slate-400 mt-1">Review the validation criteria required before a collection requirement can close.</p>
        </div>
        <Badge variant="cyan">{gates.filter((gate) => gate.status === 'Approved').length}/{gates.length} approved</Badge>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="space-y-2">
          {gates.map((gate) => {
            const requirement = MOCK_REQUIREMENT_STATUS.find((item) => item.id === gate.requirementId);

            return (
              <button
                type="button"
                key={gate.id}
                onClick={() => setSelectedRequirementId(gate.requirementId)}
                className={`w-full rounded-lg border p-3 text-left transition-colors ${
                  selectedRequirementId === gate.requirementId
                    ? 'border-cyan-500/60 bg-cyan-950/20'
                    : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-mono text-slate-500">{gate.requirementId}</span>
                  <Badge variant={gateVariants[gate.status]}>{gate.status}</Badge>
                </div>
                <p className="mt-2 text-sm font-medium text-slate-200">{requirement?.title}</p>
              </button>
            );
          })}
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <SafeIcon name="Shield" size={16} className="text-cyan-400" />
              <span className="text-xs font-mono text-slate-500">{selectedRequirement?.id}</span>
            </div>
            <Badge variant={gateVariants[selectedGate?.status]}>{selectedGate?.status}</Badge>
          </div>
          <h4 className="mt-3 text-sm font-medium text-slate-100">{selectedGate?.name}</h4>
          <p className="mt-2 text-xs leading-5 text-slate-400">{selectedGate?.condition}</p>

          <div className="mt-5 rounded-md border border-slate-800 bg-slate-900/40 p-3">
            <p className="text-xs text-slate-500">Assigned reviewer</p>
            <p className="mt-1 flex items-center gap-2 text-sm text-slate-200">
              <SafeIcon name="UserCheck" size={14} className="text-slate-500" />
              {selectedGate?.reviewer}
            </p>
          </div>

          <label className="mt-4 flex items-center justify-between gap-3 text-xs text-slate-500">
            Gate decision
            <select
              value={selectedGate?.status}
              onChange={(event) => updateGate(event.target.value)}
              className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-sm text-slate-200 outline-hidden focus:border-cyan-500"
            >
              {Object.keys(gateVariants).map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </GlassPanel>
  );
};

export default RequirementCompletionGates;
