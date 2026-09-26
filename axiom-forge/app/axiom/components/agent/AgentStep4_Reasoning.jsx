/* eslint-disable react/no-unescaped-entities */
import React from 'react';
import { FiCpu } from 'react-icons/fi';
import { Select, Toggle } from '../ui/Forms';
import { reasoningStyles } from '../../store/agentState';
import { AutoGenerateButton } from '../ui/AutoGenerateButton';

export const AgentStep4_Reasoning = ({ data, update, onAutoGenerate }) => {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiCpu className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Reasoning Engine</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Configure how the agent thinks and processes information</p>
          </div>
        </div>
        <AutoGenerateButton onClick={() => onAutoGenerate('reasoning')} />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-4">
        <Select
          label="Reasoning Style"
          options={reasoningStyles}
          value={data.reasoning.style}
          onChange={e => update('reasoning', { style: e.target.value })}
          required
        />

        <Select
          label="Depth of Reasoning"
          options={['Shallow (Quick conclusions)', 'Standard', 'Deep (Thorough analysis)', 'Exhaustive (Maximum rigor)']}
          value={data.reasoning.depth}
          onChange={e => update('reasoning', { depth: e.target.value })}
          required
        />

        <Select
          label="Ambiguity Handling"
          options={['Clarify and proceed', 'Make reasonable assumptions', 'Flag and request clarification', 'Provide multiple scenarios']}
          value={data.reasoning.ambiguityHandling}
          onChange={e => update('reasoning', { ambiguityHandling: e.target.value })}
          required
        />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-4">
        <Select
          label="Output Justification Level (Optional)"
          options={['Minimal', 'Standard', 'Detailed', 'Comprehensive with citations']}
          value={data.reasoning.justificationLevel}
          onChange={e => update('reasoning', { justificationLevel: e.target.value })}
        />

        <Toggle
          label="Enable Self-Reflection / Self-Check (Optional)"
          checked={data.reasoning.reflectionPreference}
          onChange={val => update('reasoning', { reflectionPreference: val })}
        />
      </div>

      <div className="p-6 rounded-xl bg-axiom-gold/5 border border-axiom-gold/10 flex gap-4 items-start">
        <div className="text-axiom-gold text-xs">🧠</div>
        <p className="text-[11px] text-slate-500 font-serif italic leading-relaxed">
          <strong className="text-axiom-gold">Reasoning Engine</strong> determines the agent's cognitive approach. 
          First principles reasoning is ideal for novel problems, while rule-based is better for compliance scenarios. 
          Systems thinking excels in complex, interconnected environments.
        </p>
      </div>
    </div>
  );
};