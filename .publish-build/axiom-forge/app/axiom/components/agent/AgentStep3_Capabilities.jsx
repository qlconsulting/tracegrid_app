import React from 'react';
import { FiLayers } from 'react-icons/fi';
import { ChipSelect, TextArea } from '../ui/Forms';
import { AutoGenerateButton } from '../ui/AutoGenerateButton';

const coreCapabilities = [
  'Strategic Analysis',
  'Systems Thinking',
  'Policy Synthesis',
  'Risk Assessment',
  'Scenario Planning',
  'Data Analysis',
  'Research',
  'Communication',
  'Evaluation',
  'Implementation Planning'
];

const secondaryCapabilities = [
  'Technical Writing',
  'Stakeholder Management',
  'Change Management',
  'Process Design',
  'Quality Assurance',
  'Training Development',
  'Performance Monitoring'
];

export const AgentStep3_Capabilities = ({ data, update, onAutoGenerate }) => {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiLayers className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Capability Stack</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Define what the agent can and cannot do</p>
          </div>
        </div>
        <AutoGenerateButton onClick={() => onAutoGenerate('capabilities')} />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-6">
        <div>
          <label className="label-axiom">Core Capabilities (Required)</label>
          <ChipSelect
            options={coreCapabilities}
            selected={data.capabilities.core}
            onChange={val => update('capabilities', { core: val })}
            multi
          />
        </div>
      </div>

      <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-6">
        <div>
          <label className="label-axiom">Secondary Capabilities (Optional)</label>
          <ChipSelect
            options={secondaryCapabilities}
            selected={data.capabilities.secondary}
            onChange={val => update('capabilities', { secondary: val })}
            multi
          />
        </div>

        <TextArea
          label="Explicit Exclusions / Prohibited Capabilities (Optional)"
          placeholder="This agent should NOT make final decisions, execute code, or access external systems..."
          value={data.capabilities.exclusions}
          onChange={e => update('capabilities', { exclusions: e.target.value })}
        />

        <TextArea
          label="Strength Emphasis Areas (Optional)"
          placeholder="Particularly strong in crisis analysis and rapid synthesis under pressure..."
          value={data.capabilities.strengthAreas}
          onChange={e => update('capabilities', { strengthAreas: e.target.value })}
        />

        <TextArea
          label="Additional Context (Optional)"
          placeholder="Special capability considerations, unusual requirements, or edge cases not captured above..."
          value={data.capabilities.additionalContext}
          onChange={e => update('capabilities', { additionalContext: e.target.value })}
        />
      </div>

      <div className="p-6 rounded-xl bg-axiom-gold/5 border border-axiom-gold/10 flex gap-4 items-start">
        <div className="text-axiom-gold text-xs">⚡</div>
        <p className="text-[11px] text-slate-500 font-serif italic leading-relaxed">
          <strong className="text-axiom-gold">Capability Stack</strong> defines both what the agent can do and what it should avoid. 
          Clear boundaries prevent scope creep and ensure the agent stays within its intended operational domain.
        </p>
      </div>
    </div>
  );
};