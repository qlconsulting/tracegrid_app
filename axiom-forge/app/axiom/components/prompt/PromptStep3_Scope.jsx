import React from 'react';
import { FiBox } from 'react-icons/fi';
import { TextArea, Input } from '../ui/Forms';
import { AutoGenerateButton } from '../ui/AutoGenerateButton';

export const PromptStep3_Scope = ({ data, update, onAutoGenerate }) => {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiBox className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Operational Boundaries</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Define context and constraints</p>
          </div>
        </div>
        <AutoGenerateButton onClick={() => onAutoGenerate('scope')} />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-4">
        <TextArea
          label="Context / Scenario"
          placeholder="This analysis supports Q4 strategic planning for a mid-market SaaS company..."
          value={data.scope.scenario}
          onChange={e => update('scope', { scenario: e.target.value })}
          blueprint
        />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <TextArea
            label="In Scope (Optional)"
            placeholder="North American markets, B2B customers, revenue analysis..."
            value={data.scope.inScope}
            onChange={e => update('scope', { inScope: e.target.value })}
          />
          
          <TextArea
            label="Out of Scope (Optional)"
            placeholder="International markets, consumer segment, cost analysis..."
            value={data.scope.outScope}
            onChange={e => update('scope', { outScope: e.target.value })}
          />
        </div>

        <Input
          label="Hard Constraints (Optional)"
          placeholder="Maximum 2 pages, must cite sources, avoid speculation..."
          value={data.scope.constraints}
          onChange={e => update('scope', { constraints: e.target.value })}
        />
      </div>
    </div>
  );
};