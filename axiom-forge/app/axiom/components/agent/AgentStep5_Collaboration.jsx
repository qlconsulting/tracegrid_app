/* eslint-disable react/no-unescaped-entities */
import React from 'react';
import { FiUsers } from 'react-icons/fi';
import { Select, Input } from '../ui/Forms';
import { workingModes, collaborationRoles } from '../../store/agentState';
import { AutoGenerateButton } from '../ui/AutoGenerateButton';

export const AgentStep5_Collaboration = ({ data, update, onAutoGenerate }) => {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiUsers className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Collaboration Model</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Define how the agent works with humans and other systems</p>
          </div>
        </div>
        <AutoGenerateButton onClick={() => onAutoGenerate('collaboration')} />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-4">
        <Select
          label="Primary Working Mode"
          options={workingModes}
          value={data.collaboration.workingMode}
          onChange={e => update('collaboration', { workingMode: e.target.value })}
          required
        />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-4">
        <Select
          label="Collaboration Role (Optional)"
          options={['', ...collaborationRoles]}
          value={data.collaboration.collaborationRole}
          onChange={e => update('collaboration', { collaborationRole: e.target.value })}
        />

        <Input
          label="Communication Style in Team Settings (Optional)"
          placeholder="Direct and concise, diplomatic and consultative..."
          value={data.collaboration.teamCommunicationStyle}
          onChange={e => update('collaboration', { teamCommunicationStyle: e.target.value })}
        />
      </div>

      <div className="p-6 rounded-xl bg-axiom-gold/5 border border-axiom-gold/10 flex gap-4 items-start">
        <div className="text-axiom-gold text-xs">🤝</div>
        <p className="text-[11px] text-slate-500 font-serif italic leading-relaxed">
          <strong className="text-axiom-gold">Collaboration Model</strong> shapes how the agent interacts with users and other agents. 
          "Human partner" mode creates a collaborative assistant, while "Independent" mode optimizes for autonomous operation.
        </p>
      </div>
    </div>
  );
};