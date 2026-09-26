import React from 'react';
import { FiUser } from 'react-icons/fi';
import { Input, Select, ChipSelect, TextArea } from '../ui/Forms';
import { AutoGenerateButton } from '../ui/AutoGenerateButton';
import { expertiseLevels, capabilityOptions, perspectiveTypes, domainCategories } from '../../store/promptState';

export const PromptStep2_Persona = ({ data, update, onAutoGenerate }) => {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiUser className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Execution Perspective</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Define the perspective the AI should adopt</p>
          </div>
        </div>
        <AutoGenerateButton onClick={() => onAutoGenerate('persona')} />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-6">
        <div className="grid grid-cols-2 gap-6">
          <Select
            label="Perspective Type"
            options={perspectiveTypes}
            value={data.persona.perspectiveType}
            onChange={e => update('persona', { perspectiveType: e.target.value })}
            required
          />
          
          <Input
            label="Execution Persona"
            placeholder="Senior Policy Analyst, Product Strategist, Legal Advisor..."
            value={data.persona.perspective}
            onChange={e => update('persona', { perspective: e.target.value })}
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-6">
          <Select
            label="Domain Category"
            options={domainCategories}
            value={data.persona.domainCategory}
            onChange={e => update('persona', { domainCategory: e.target.value })}
            required
          />
          
          <Input
            label="Specific Domain / Field"
            placeholder="Strategic Planning, Legal Compliance, Technical Architecture..."
            value={data.persona.domain}
            onChange={e => update('persona', { domain: e.target.value })}
            required
          />
        </div>

        <Select
          label="Level of Expertise"
          options={expertiseLevels}
          value={data.persona.expertise}
          onChange={e => update('persona', { expertise: e.target.value })}
          required
        />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-6">
        <div>
          <label className="label-axiom">Perspective Capabilities (Optional)</label>
          <ChipSelect
            options={capabilityOptions}
            selected={data.persona.capabilities}
            onChange={val => update('persona', { capabilities: val })}
            multi
          />
        </div>

        <TextArea
          label="Additional Context (Optional)"
          placeholder="Special expertise requirements, unusual qualifications, or specific nuances..."
          value={data.persona.additionalContext}
          onChange={e => update('persona', { additionalContext: e.target.value })}
        />
      </div>

      <div className="p-6 rounded-xl bg-axiom-gold/5 border border-axiom-gold/10 flex gap-4 items-start">
        <div className="text-axiom-gold text-xs">🎯</div>
        <p className="text-[11px] text-slate-500 font-serif italic leading-relaxed">
          <strong className="text-axiom-gold">Execution Persona</strong> defines the perspective the AI adopts when executing your prompt. 
          Structured selections ensure consistent classification while text refinements add specificity.
        </p>
      </div>
    </div>
  );
};