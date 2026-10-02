import React, { useState, useEffect } from 'react';
import { FiCpu, FiAlertCircle, FiGlobe, FiTarget, FiUsers } from 'react-icons/fi';
import { Select, TextArea } from '../ui/Forms';
import { 
  agentArchetypes, 
  operationalAuthorities,
  regions,
  countriesByRegion,
  targetAudiences,
  operationalContexts,
  seniorityLevels,
  domains,
  authorityLevels,
  riskProfiles 
} from '../../store/agentState';
import { SafetyWarning } from '../ui/SafetyWarning';
import { agentGeographicScope } from '../../utils/engine';

export const AgentStep1_Identity = ({ data, update }) => {
  const [availableCountries, setAvailableCountries] = useState([]);

  // Update available countries when region changes
  useEffect(() => {
    if (data.identity.region && countriesByRegion[data.identity.region]) {
      setAvailableCountries(countriesByRegion[data.identity.region]);
      // Reset country if region changes
      if (data.identity.country && !countriesByRegion[data.identity.region].find(c => c.value === data.identity.country)) {
        update('identity', { country: '' });
      }
    } else {
      setAvailableCountries([{ value: '', label: '-- Select Region First --' }]);
      update('identity', { country: '' });
    }
  }, [data.identity.region]);

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiCpu className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Core Required</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Define the agent's fundamental identity</p>
          </div>
        </div>
      </div>

      <SafetyWarning />

      <div className="p-6 rounded-xl bg-red-500/5 border border-red-500/20 flex gap-4 items-start mb-8">
        <FiAlertCircle className="text-red-400 w-5 h-5 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-bold text-red-400 mb-1">STRICT STRUCTURED INTAKE REQUIRED</p>
          <p className="text-[11px] text-red-300 leading-relaxed">
            Agent Generator uses strict structured intake. Complete the fields marked Required using selectable options. Country is optional.
            Auto-generation is not available on this foundational page. Your region establishes regional expertise; an optional country
            narrows the agent's expertise to that country's context.
          </p>
        </div>
      </div>

      {/* CORE IDENTITY SECTION */}
      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-6">
        <div className="flex items-center gap-3 mb-4">
          <FiCpu className="text-axiom-gold w-4 h-4" />
          <h4 className="text-[10px] font-black uppercase tracking-[0.3em] text-axiom-gold">Professional Identity</h4>
        </div>

        <Select
          label="Primary Role / Profession"
          options={[
            { value: '', label: '-- Select Role --' },
            ...agentArchetypes.map(a => ({ value: a, label: a }))
          ]}
          value={data.identity.role}
          onChange={e => update('identity', { role: e.target.value })}
          required
        />

        <div className="grid grid-cols-2 gap-6">
          <Select
            label="Seniority Level"
            options={seniorityLevels}
            value={data.identity.seniority}
            onChange={e => update('identity', { seniority: e.target.value })}
            required
          />
          <Select
            label="Domain / Field"
            options={domains}
            value={data.identity.domain}
            onChange={e => update('identity', { domain: e.target.value })}
            required
          />
        </div>

        <Select
          label="Operational Authority / Code Basis"
          options={operationalAuthorities}
          value={data.identity.operationalAuthority}
          onChange={e => update('identity', { operationalAuthority: e.target.value })}
          required
        />
      </div>

      {/* OPERATIONAL CONTEXT SECTION */}
      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-6">
        <div className="flex items-center gap-3 mb-4">
          <FiTarget className="text-axiom-gold w-4 h-4" />
          <h4 className="text-[10px] font-black uppercase tracking-[0.3em] text-axiom-gold">Operational Context</h4>
        </div>

        <div className="grid grid-cols-2 gap-6">
          <Select
            label="Target Audience"
            options={targetAudiences}
            value={data.identity.targetAudience}
            onChange={e => update('identity', { targetAudience: e.target.value })}
            required
          />
          <Select
            label="Operational Context"
            options={operationalContexts}
            value={data.identity.operationalContext}
            onChange={e => update('identity', { operationalContext: e.target.value })}
            required
          />
        </div>
      </div>

      {/* GEOGRAPHIC CONTEXT SECTION */}
      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-6">
        <div className="flex items-center gap-3 mb-4">
          <FiGlobe className="text-axiom-gold w-4 h-4" />
          <h4 className="text-[10px] font-black uppercase tracking-[0.3em] text-axiom-gold">Geographic Context</h4>
        </div>

        <div className="grid grid-cols-2 gap-6">
          <Select
            label="Region"
            options={regions}
            value={data.identity.region}
            onChange={e => update('identity', { region: e.target.value })}
            required
          />
          <Select
            label="Country (Optional)"
            aria-label="Country (Optional)"
            options={availableCountries}
            value={data.identity.country}
            onChange={e => update('identity', { country: e.target.value })}
            disabled={!data.identity.region}
          />
        </div>

        <div className="p-4 rounded-lg bg-axiom-gold/5 border border-axiom-gold/10 flex gap-3 items-start">
          <div className="text-axiom-gold text-xs">ℹ️</div>
          <p className="text-[10px] text-slate-500 font-mono leading-relaxed">
            <strong className="text-axiom-gold">Geographic Expertise:</strong> {agentGeographicScope(data.identity) || 'Select a region to set the agent’s geographic expertise.'}
            {' '}Leave Country blank for regional expertise, or choose a country for a more specific focus.
          </p>
        </div>
      </div>

      {/* ADVANCED OPTIONAL SECTION */}
      <div className="flex items-center gap-4 mb-6">
        <div className="p-2 rounded bg-axiom-gold/5 text-axiom-gold/60">
          <FiUsers className="w-4 h-4" />
        </div>
        <div>
          <h3 className="text-xs font-black uppercase tracking-[0.3em] text-slate-500">Advanced Optional</h3>
          <p className="text-[10px] text-slate-600 font-mono mt-1">Refine the agent's professional profile</p>
        </div>
      </div>

      <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-6">
        <Select
          label="Professional Archetype (Optional)"
          options={[
            { value: '', label: '-- None Selected --' },
            ...agentArchetypes.map(a => ({ value: a, label: a }))
          ]}
          value={data.identity.archetype}
          onChange={e => update('identity', { archetype: e.target.value })}
        />

        <div className="grid grid-cols-2 gap-6">
          <Select
            label="Authority Level (Optional)"
            options={[{ value: '', label: '-- None Selected --' }, ...authorityLevels]}
            value={data.identity.authorityLevel}
            onChange={e => update('identity', { authorityLevel: e.target.value })}
          />
          <Select
            label="Risk Profile (Optional)"
            options={[{ value: '', label: '-- None Selected --' }, ...riskProfiles]}
            value={data.identity.riskProfile}
            onChange={e => update('identity', { riskProfile: e.target.value })}
          />
        </div>

        <TextArea
          label="Additional Context (Optional)"
          placeholder="Special identity considerations, unusual requirements, or specific nuances not captured above..."
          value={data.identity.additionalContext}
          onChange={e => update('identity', { additionalContext: e.target.value })}
        />
      </div>

      <div className="p-6 rounded-xl bg-axiom-gold/5 border border-axiom-gold/10 flex gap-4 items-start">
        <div className="text-axiom-gold text-xs">💡</div>
        <p className="text-[11px] text-slate-500 font-serif italic leading-relaxed">
          <strong className="text-axiom-gold">Strict Structured Intake:</strong> Agent Generator requires all core identity fields 
          to be completed using predefined selections. This ensures deterministic agent construction and enables the system to 
          intelligently infer cultural, linguistic, and operational context based on your selections.
        </p>
      </div>
    </div>
  );
};