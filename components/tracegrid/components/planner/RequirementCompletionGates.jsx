'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';

const gateVariants = {
  Pending: 'warning',
  Approved: 'green',
  Blocked: 'red'
};

const RequirementCompletionGates = ({ requirements = [] }) => {
  const [overrides, setOverrides] = useState({});
  const [selectedRequirementId, setSelectedRequirementId] = useState('');
  const [decision, setDecision] = useState('');
  const [recorded, setRecorded] = useState(false);
  const gates = requirements.map((requirement) => ({
    id: requirement.id,
    requirementId: requirement.id,
    name: requirement.title,
    condition: requirement.status,
    reviewer: requirement.owner,
    status: overrides[requirement.id] ?? 'Pending'
  }));
  const activeId = gates.some((gate) => gate.requirementId === selectedRequirementId)
    ? selectedRequirementId
    : (gates[0]?.requirementId ?? '');
  const selectedGate = gates.find((gate) => gate.requirementId === activeId);
  const shownStatus = selectedGate ? selectedGate.status : decision;

  const applyDecision = (status) => {
    if (!status || !gateVariants[status]) {
      if (!selectedGate) {
        setDecision('');
        setRecorded(false);
      }
      return;
    }
    if (selectedGate) setOverrides((current) => ({ ...current, [selectedGate.requirementId]: status }));
    else setDecision(status);
    setRecorded(true);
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
          {gates.length ? gates.map((gate) => (
            <button
              type="button"
              key={gate.id}
              onClick={() => {
                setSelectedRequirementId(gate.requirementId);
                setRecorded(false);
              }}
              className={`w-full rounded-lg border p-3 text-left transition-colors ${
                activeId === gate.requirementId
                  ? 'border-cyan-500/60 bg-cyan-950/20'
                  : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-mono text-slate-500">{gate.requirementId}</span>
                <Badge variant={gateVariants[gate.status]}>{gate.status}</Badge>
              </div>
              <p className="mt-2 text-sm font-medium text-slate-200">{gate.name}</p>
            </button>
          )) : <p className="text-sm text-slate-500">No requirement gates yet.</p>}
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <SafeIcon name="Shield" size={16} className="text-cyan-400" />
              <span className="text-xs font-mono text-slate-500">{selectedGate?.requirementId}</span>
            </div>
            {gateVariants[shownStatus] ? <Badge variant={gateVariants[shownStatus]}>{shownStatus}</Badge> : null}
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
              value={shownStatus}
              autoComplete="off"
              onChange={(event) => applyDecision(event.target.value)}
              className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-sm text-slate-200 outline-hidden focus:border-cyan-500"
            >
              {!selectedGate && <option value="">Choose a decision</option>}
              {Object.keys(gateVariants).map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => applyDecision(shownStatus)}
            disabled={!shownStatus}
            className="mt-4 rounded-md bg-cyan-600 px-3 py-1.5 text-sm text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            Submit decision
          </button>
          {recorded && shownStatus ? <p role="status" className="mt-2 text-xs text-slate-400">Decision recorded: {shownStatus}.</p> : null}
        </div>
      </div>
    </GlassPanel>
  );
};

export default RequirementCompletionGates;
