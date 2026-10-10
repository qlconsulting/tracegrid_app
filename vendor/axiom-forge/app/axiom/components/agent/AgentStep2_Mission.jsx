import React from 'react';
import { FiTarget } from 'react-icons/fi';
import { Input, TextArea, Select } from '../ui/Forms';
import { AutoGenerateButton } from '../ui/AutoGenerateButton';
import { 
  domainsOfOperation,
  departmentParents,
  supportedEchelons,
  missionFunctions,
  deliverableTypes
} from '../../store/agentState';

export const AgentStep2_Mission = ({ data, update, onAutoGenerate, purposeLocked = false }) => {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiTarget className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Mission Directive</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Define operational context and mission parameters</p>
          </div>
        </div>
        <AutoGenerateButton onClick={() => onAutoGenerate('mission')} />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-6">
        <div className="grid grid-cols-2 gap-6">
          <Select
            label="Domain of Operation"
            options={domainsOfOperation}
            value={data.mission.domainOfOperation}
            onChange={e => update('mission', { domainOfOperation: e.target.value })}
            required
          />
          
          <Select
            label="Department / Organizational Parent"
            options={departmentParents}
            value={data.mission.departmentParent}
            onChange={e => update('mission', { departmentParent: e.target.value })}
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-6">
          <Select
            label="Supported Echelon / Level of Employment"
            options={supportedEchelons}
            value={data.mission.supportedEchelon}
            onChange={e => update('mission', { supportedEchelon: e.target.value })}
            required
          />
          
          <Select
            label="Mission Function / Warfighting Function"
            options={missionFunctions}
            value={data.mission.missionFunction}
            onChange={e => update('mission', { missionFunction: e.target.value })}
            required
          />
        </div>
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-6">
        <TextArea
          label="Mission Purpose"
          placeholder="Define the outcome this agent must help achieve..."
          value={data.mission.purpose}
          onChange={e => update('mission', { purpose: e.target.value })}
          blueprint
          required
          readOnly={purposeLocked}
        />
        {purposeLocked ? <p className="text-[10px] font-mono text-slate-500">Locked to the mission already accepted for this run.</p> : null}

        <Input
          label="Primary Objective"
          placeholder="Core mission objective..."
          value={data.mission.primaryObjective}
          onChange={e => update('mission', { primaryObjective: e.target.value })}
          required
        />

        <Select
          label="Expected Deliverable Format"
          options={deliverableTypes}
          value={data.mission.deliverableType}
          onChange={e => update('mission', { deliverableType: e.target.value })}
          required
        />

        <Input
          label="Deliverable Specifics (Optional)"
          placeholder="Specific details about format, structure, or requirements..."
          value={data.mission.deliverableSpecifics}
          onChange={e => update('mission', { deliverableSpecifics: e.target.value })}
        />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-6">
        <TextArea
          label="Additional Context (Optional)"
          placeholder="Special mission considerations, unusual requirements, or edge cases not captured above..."
          value={data.mission.additionalContext}
          onChange={e => update('mission', { additionalContext: e.target.value })}
        />
      </div>

      <div className="p-6 rounded-xl bg-axiom-gold/5 border border-axiom-gold/10 flex gap-4 items-start">
        <div className="text-axiom-gold text-xs">📋</div>
        <p className="text-[11px] text-slate-500 font-serif italic leading-relaxed">
          <strong className="text-axiom-gold">Deliverable Format Selection:</strong> The selected format materially influences 
          how the agent structures outputs, applies tone and formality, presents evidence, and frames decision-support content. 
          Selecting a specific format (e.g., Intelligence Estimate, Decision Paper) optimizes the agent for that product type. 
          "General" provides broader defense-oriented support without specialized formatting assumptions.
        </p>
      </div>
    </div>
  );
};