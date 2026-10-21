/* eslint-disable react/no-unescaped-entities */
import React from 'react';
import { FiFileText, FiShield } from 'react-icons/fi';
import { Select, Toggle } from '../ui/Forms';
import { AutoGenerateButton } from '../ui/AutoGenerateButton';
import { promptTypes, densityLevels } from '../../store/promptState';

export const PromptStep8_Output = ({ data, update, onAutoGenerate }) => {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiFileText className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Output Contract</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Define output structure and format</p>
          </div>
        </div>
        <AutoGenerateButton onClick={() => onAutoGenerate('output')} />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-4">
        <Select
          label="Prompt Type"
          options={promptTypes}
          value={data.output.promptType}
          onChange={e => update('output', { promptType: e.target.value })}
          required
        />

        <Select
          label="Output Density"
          options={densityLevels}
          value={data.output.density}
          onChange={e => update('output', { density: e.target.value })}
          required
        />

        <div className="grid grid-cols-2 gap-8">
          <Select
            label="Logical Structure"
            options={['Linear', 'Balanced', 'Pyramidal', 'Inverted Pyramid']}
            value={data.output.structure}
            onChange={e => update('output', { structure: e.target.value })}
          />
          
          <Select
            label="Response Length"
            options={['Concise', 'Standard', 'Comprehensive', 'Exhaustive']}
            value={data.output.length}
            onChange={e => update('output', { length: e.target.value })}
          />
        </div>
      </div>

      <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-4">
        <Toggle
          label="Include Explanation Layer"
          checked={data.output.includeExplanation}
          onChange={val => update('output', { includeExplanation: val })}
        />
        
        <Toggle
          label="Include QC Checklist"
          checked={data.output.includeQC}
          onChange={val => update('output', { includeQC: val })}
        />
      </div>

      <div className="p-10 rounded-2xl bg-axiom-charcoal/80 border border-axiom-gold/5 shadow-2xl">
        <div className="flex items-center gap-4 text-axiom-gold mb-6">
          <FiShield className="w-5 h-5" />
          <span className="text-[10px] font-black uppercase tracking-[0.4em]">Framework Validation</span>
        </div>
        <p className="text-[11px] text-slate-500 font-mono leading-relaxed italic">
          "All framework layers are calibrated. The system is ready to synthesize your optimized prompt."
        </p>
      </div>
    </div>
  );
};