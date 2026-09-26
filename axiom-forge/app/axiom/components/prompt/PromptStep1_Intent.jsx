import React from 'react';
import { FiTarget, FiAlertCircle } from 'react-icons/fi';
import { TextArea, Input, Select } from '../ui/Forms';
import { SafetyWarning } from '../ui/SafetyWarning';
import { objectiveTypes, deliverableTypes } from '../../store/promptState';

export const PromptStep1_Intent = ({ data, update }) => {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiTarget className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Core Required</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Define what this prompt must accomplish</p>
          </div>
        </div>
      </div>

      <SafetyWarning />

      <div className="p-6 rounded-xl bg-red-500/5 border border-red-500/20 flex gap-4 items-start mb-8">
        <FiAlertCircle className="text-red-400 w-5 h-5 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-bold text-red-400 mb-1">FOUNDATIONAL INPUT REQUIRED</p>
          <p className="text-[11px] text-red-300 leading-relaxed">
            This page establishes the primary input source for all downstream generation. 
            All fields must be completed manually before proceeding. 
            Auto-generation is not available on this foundational page.
          </p>
        </div>
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-6">
        <TextArea
          label="What should this prompt accomplish?"
          placeholder="Analyze quarterly sales data and identify growth opportunities..."
          value={data.intent.helper}
          onChange={e => update('intent', { helper: e.target.value })}
          blueprint
          required
        />

        <div className="grid grid-cols-2 gap-6">
          <Select
            label="Objective Type"
            options={objectiveTypes}
            value={data.intent.objectiveType}
            onChange={e => update('intent', { objectiveType: e.target.value })}
            required
          />
          
          <Input
            label="Primary Objective"
            placeholder="Generate strategic recommendations for Q4 planning..."
            value={data.intent.objective}
            onChange={e => update('intent', { objective: e.target.value })}
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-6">
          <Select
            label="Deliverable Type"
            options={deliverableTypes}
            value={data.intent.deliverableType}
            onChange={e => update('intent', { deliverableType: e.target.value })}
            required
          />
          
          <Input
            label="Expected Deliverable"
            placeholder="Executive briefing memo, action plan, analysis report..."
            value={data.intent.deliverable}
            onChange={e => update('intent', { deliverable: e.target.value })}
            required
          />
        </div>
      </div>

      <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-6">
        <TextArea
          label="Success Criteria (Optional)"
          placeholder="The output should enable decision-makers to identify 3-5 specific actions..."
          value={data.intent.successCriteria}
          onChange={e => update('intent', { successCriteria: e.target.value })}
        />

        <TextArea
          label="Additional Context (Optional)"
          placeholder="Special considerations, unusual requirements, or edge cases not captured above..."
          value={data.intent.additionalContext}
          onChange={e => update('intent', { additionalContext: e.target.value })}
        />
      </div>

      <div className="p-6 rounded-xl bg-axiom-gold/5 border border-axiom-gold/10 flex gap-4 items-start">
        <div className="text-axiom-gold text-xs">💡</div>
        <p className="text-[11px] text-slate-500 font-serif italic leading-relaxed">
          <strong className="text-axiom-gold">Foundational Intent</strong> establishes the core purpose of your prompt. 
          Use structured selections for classification-critical fields, then refine with specific details in text fields.
        </p>
      </div>
    </div>
  );
};