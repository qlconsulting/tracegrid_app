import React from 'react';
import { FiUsers, FiInfo } from 'react-icons/fi';
import { Input, Select } from '../ui/Forms';
import { AutoGenerateButton } from '../ui/AutoGenerateButton';
import { recipientTypes } from '../../store/promptState';

export const PromptStep4_Recipient = ({ data, update, onAutoGenerate }) => {
  const recipientDescriptions = {
    'Human': 'Optimize for clarity, usability, and strategic insight',
    'Machine': 'Optimize for deterministic structure and parseability',
    'Hybrid': 'Dual optimization for system integration and human oversight'
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiUsers className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Target Recipient</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Define who or what will consume the output</p>
          </div>
        </div>
        <AutoGenerateButton onClick={() => onAutoGenerate('recipient')} />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-4">
        <Select
          label="Recipient Type"
          options={recipientTypes}
          value={data.recipient.type}
          onChange={e => update('recipient', { type: e.target.value })}
          required
        />

        <div className="p-4 rounded-lg bg-axiom-obsidian/40 border border-axiom-gold/5">
          <p className="text-xs text-slate-400 font-mono italic">
            {recipientDescriptions[data.recipient.type]}
          </p>
        </div>

        <Input
          label="Specific Audience"
          placeholder="Executive leadership, technical team, compliance officers..."
          value={data.recipient.audience}
          onChange={e => update('recipient', { audience: e.target.value })}
        />

        <div className="grid grid-cols-2 gap-8">
          <Select
            label="Audience Literacy"
            options={[
              'Novice (foundational)',
              'informed non-expert',
              'Technical expert',
              'Executive decision-maker',
              'Specialist practitioner'
            ]}
            value={data.recipient.literacy}
            onChange={e => update('recipient', { literacy: e.target.value })}
          />

          <Input
            label="Communication Environment"
            placeholder="Executive briefing, technical documentation, public report..."
            value={data.recipient.environment}
            onChange={e => update('recipient', { environment: e.target.value })}
          />
        </div>
      </div>

      <div className="p-6 rounded-xl bg-axiom-gold/5 border border-axiom-gold/10 flex gap-4 items-start">
        <div className="p-2 rounded bg-axiom-gold/10">
          <FiInfo className="text-axiom-gold w-4 h-4" />
        </div>
        <p className="text-[11px] text-slate-500 font-serif italic leading-relaxed">
          <strong className="text-axiom-gold">Recipient Logic</strong> determines optimization strategy. Human recipients require clarity and trust signals, while machine recipients need deterministic structure.
        </p>
      </div>
    </div>
  );
};