'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { MOCK_REQUIREMENT_PRIORITIZATION_RULES } from '@/components/tracegrid/data/mockData';

const statusVariants = {
  Primary: 'cyan',
  Active: 'green',
  Supporting: 'default'
};

const RequirementPrioritizationRules = () => {
  const [rules, setRules] = useState(MOCK_REQUIREMENT_PRIORITIZATION_RULES);

  const updateWeight = (ruleId, weight) => {
    setRules((current) =>
      current.map((rule) => rule.id === ruleId ? { ...rule, weight: Number(weight) } : rule)
    );
  };

  return (
    <GlassPanel className="p-5">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="Sliders" size={18} className="text-cyan-400" />
            <h3 className="text-base font-medium text-white">Requirement Prioritization Rules</h3>
          </div>
          <p className="text-xs text-slate-400 mt-1">Weighted decision rules used to sequence active collection requirements.</p>
        </div>
        <Badge variant="cyan">{rules.reduce((total, rule) => total + rule.weight, 0)}% Weighted</Badge>
      </div>

      <div className="space-y-3">
        {rules.map((rule, index) => (
          <div key={rule.id} className="rounded-lg border border-slate-800 bg-slate-950/50 p-4 flex flex-col md:flex-row md:items-center gap-4">
            <div className="flex items-start gap-3 flex-1">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-800 text-xs font-semibold text-cyan-400">
                {index + 1}
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-medium text-slate-100">{rule.title}</h4>
                  <Badge variant={statusVariants[rule.status]}>{rule.status}</Badge>
                </div>
                <p className="text-xs text-slate-400 mt-1">{rule.description}</p>
              </div>
            </div>

            <label className="flex items-center gap-3 shrink-0 text-xs text-slate-500">
              Weight
              <select
                value={rule.weight}
                onChange={(event) => updateWeight(rule.id, event.target.value)}
                className="rounded-md bg-slate-800 border border-slate-700 px-2 py-1.5 text-sm text-slate-200 outline-hidden focus:border-cyan-500"
              >
                {[10, 20, 30, 40, 50].map((weight) => (
                  <option key={weight} value={weight}>{weight}%</option>
                ))}
              </select>
            </label>
          </div>
        ))}
      </div>
    </GlassPanel>
  );
};

export default RequirementPrioritizationRules;
