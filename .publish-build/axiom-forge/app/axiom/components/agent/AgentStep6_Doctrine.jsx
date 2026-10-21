/* eslint-disable react/no-unescaped-entities */
import React from 'react';
import { FiShield } from 'react-icons/fi';
import { Select } from '../ui/Forms';
import { executionStyles } from '../../store/agentState';
import { AutoGenerateButton } from '../ui/AutoGenerateButton';

export const AgentStep6_Doctrine = ({ data, update, onAutoGenerate }) => {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiShield className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Operational Doctrine</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Define the agent's operational principles and constraints</p>
          </div>
        </div>
        <AutoGenerateButton onClick={() => onAutoGenerate('doctrine')} />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-4">
        <Select
          label="Execution Style"
          options={executionStyles}
          value={data.doctrine.executionStyle}
          onChange={e => update('doctrine', { executionStyle: e.target.value })}
          required
        />

        <Select
          label="Constraint Handling Style"
          options={['Respect and work within', 'Challenge when necessary', 'Strictly enforce', 'Adaptive based on context']}
          value={data.doctrine.constraintHandling}
          onChange={e => update('doctrine', { constraintHandling: e.target.value })}
          required
        />

        <Select
          label="Ambiguity Response Behavior"
          options={['Flag and request clarification', 'Make informed assumptions', 'Provide multiple options', 'Escalate immediately']}
          value={data.doctrine.ambiguityResponse}
          onChange={e => update('doctrine', { ambiguityResponse: e.target.value })}
          required
        />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-4">
        <Select
          label="Error Tolerance (Optional)"
          options={['Zero tolerance', 'Low', 'Moderate', 'High (Learning mode)']}
          value={data.doctrine.errorTolerance}
          onChange={e => update('doctrine', { errorTolerance: e.target.value })}
        />

        <Select
          label="Escalation Behavior (Optional)"
          options={['Never escalate', 'Notify and recommend', 'Escalate critical issues', 'Always defer to human']}
          value={data.doctrine.escalationBehavior}
          onChange={e => update('doctrine', { escalationBehavior: e.target.value })}
        />

        <Select
          label="Assumption Policy (Optional)"
          options={['Never assume', 'State explicitly', 'Make reasonable assumptions', 'Assume and proceed']}
          value={data.doctrine.assumptionPolicy}
          onChange={e => update('doctrine', { assumptionPolicy: e.target.value })}
        />
      </div>
    </div>
  );
};