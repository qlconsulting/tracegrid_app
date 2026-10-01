import React from 'react';
import { FiSearch } from 'react-icons/fi';
import { Toggle, Select, ChipSelect, TextArea } from '../ui/Forms';
import { evidenceOptions } from '../../store/promptState';

export const PromptStep6_Research = ({ data, update }) => {
  return (
    <div className="space-y-8">
      <div className="flex items-center gap-4 mb-8">
        <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
          <FiSearch className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Research Layer</h3>
          <p className="text-[10px] text-slate-600 font-mono mt-1">Optional advanced verification protocol</p>
        </div>
      </div>

      <Toggle
        label="Enable Research & Validation Protocol"
        checked={data.research.enabled}
        onChange={val => update('research', { enabled: val })}
      />

      {data.research.enabled && (
        <div className="space-y-8 animate-in fade-in slide-in-from-top-4 duration-700">
          <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-4">
            <Select
              label="Rigor Level"
              options={['Quick Scan', 'Standard', 'Academic', 'Forensic']}
              value={data.research.rigor}
              onChange={e => update('research', { rigor: e.target.value })}
            />
          </div>

          <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-6">
            <div>
              <label className="label-axiom">Evidence Priorities (Optional)</label>
              <ChipSelect
                options={evidenceOptions}
                selected={data.research.evidenceTypes}
                onChange={val => update('research', { evidenceTypes: val })}
                multi
              />
            </div>

            <TextArea
              label="Known Domain Pitfalls (Optional)"
              placeholder="Common misconceptions, hallucination risks, areas requiring verification..."
              value={data.research.pitfalls}
              onChange={e => update('research', { pitfalls: e.target.value })}
            />
          </div>
        </div>
      )}
    </div>
  );
};