// Owner-requested repairs, 2026-10-02: optional country scope and phase scroll reset.
const reason = '2026-10-02: Country is optional for Global and all regions; a selected country narrows agent expertise. Each new specification phase starts at the top. No optimize-formula changes.';
const changes = {
  'App.jsx': [
    { from: "import React, { useEffect, useState } from 'react';", to: "import React, { useEffect, useRef, useState } from 'react';" },
    { from: '  const [showPurgeModal, setShowPurgeModal] = useState(false);', to: '  const [showPurgeModal, setShowPurgeModal] = useState(false);\n  const phaseScrollRef = useRef(null);' },
    { from: '    if (generatorMode !== null) {\n      setIsCalibrating(true);', to: '    if (generatorMode !== null) {\n      if (phaseScrollRef.current) phaseScrollRef.current.scrollTop = 0;\n      setIsCalibrating(true);' },
    { from: '                    <div className="flex-1 overflow-y-auto px-14 py-8 custom-scrollbar">', to: '                    <div ref={phaseScrollRef} data-axiom-phase-scroll className="flex-1 overflow-y-auto px-14 py-8 custom-scrollbar">' },
  ],
  'utils/validation.js': [
    { from: '// STRICT STRUCTURED INTAKE (LOCKED)', to: '// CORE REQUIRED IDENTITY FIELDS; COUNTRY IS OPTIONAL' },
    { from: '  1: [ // Agent Identity - ALL REQUIRED, SELECTABLE ONLY (LOCKED)', to: '  1: [ // Agent Identity - REQUIRED SELECTABLE FIELDS; COUNTRY IS OPTIONAL' },
    { from: "    'identity.region',\n    'identity.country',\n    'identity.targetAudience',", to: "    'identity.region',\n    'identity.targetAudience'," },
    { from: '    // STRICT STRUCTURED INTAKE: ALL fields required', to: '    // Required identity fields establish the foundation; country narrows the region optionally.' },
    { from: '      hasValue(formData.identity?.region) &&\n      hasValue(formData.identity?.country) &&\n      hasValue(formData.identity?.targetAudience)', to: '      hasValue(formData.identity?.region) &&\n      hasValue(formData.identity?.targetAudience)' },
  ],
  'store/agentState.js': [
    { from: '// Countries (REQUIRED FIELD - Cascaded from Region)', to: '// Countries (OPTIONAL FIELD - Cascaded from Region)' },
    { from: "    { value: 'Global', label: 'Global / No Specific Country' }", to: "    { value: '', label: 'Global / No Specific Country' }" },
  ],
  'utils/engine.js': [
    { from: "export const generatePrompts = (state, mode = 'prompt') => {", to: "import { countriesByRegion } from '../store/agentState';\n\n/** Geographic scope comes only from the user's identity selections. */\nexport const agentGeographicScope = (identity = {}) => {\n  const region = identity.region?.trim() || '';\n  const country = identity.country?.trim() || '';\n  if (!region) return '';\n  if (region === 'Global/Multi-Regional') return 'Global / multi-regional expertise; no single-country specialization.';\n  const specificCountry = country && !country.startsWith('Other ') && countriesByRegion[region]?.some(option => option.value === country);\n  if (specificCountry) return `Country-specific expertise: ${country} (${region}). Tailor analysis to this country's local context.`;\n  return `Regional expertise: ${region}. Cover the region broadly without assuming country-specific expertise.`;\n};\n\nexport const generatePrompts = (state, mode = 'prompt') => {" },
    { from: "  prompt += `Domain Specialization: ${getDefault(identity?.domain, 'Strategic Operations & Intelligence Analysis')}\\n`;", to: "  prompt += `Domain Specialization: ${getDefault(identity?.domain, 'Strategic Operations & Intelligence Analysis')}\\n`;\n  if (identity?.region) prompt += `Geographic Expertise: ${agentGeographicScope(identity)}\\n`;" },
    { from: "  doc += `- Domain: ${identity?.domain || 'General Strategic Operations'}\\n`;", to: "  doc += `- Domain: ${identity?.domain || 'General Strategic Operations'}\\n`;\n  if (identity?.region) doc += `- Geographic Expertise: ${agentGeographicScope(identity)}\\n`;" },
    { from: "  spec += `Expertise Level: ${identity?.seniority || 'Senior'} in ${identity?.domain || 'general operations'}\\n`;", to: "  spec += `Expertise Level: ${identity?.seniority || 'Senior'} in ${identity?.domain || 'general operations'}\\n`;\n  if (identity?.region) spec += `Geographic Expertise: ${agentGeographicScope(identity)}\\n`;" },
  ],
  'components/agent/AgentStep1_Identity.jsx': [
    { from: "import { SafetyWarning } from '../ui/SafetyWarning';", to: "import { SafetyWarning } from '../ui/SafetyWarning';\nimport { agentGeographicScope } from '../../utils/engine';" },
    { from: '            Agent Generator uses strict structured intake. All fields on this page are REQUIRED and must be completed using selectable options only. \n            Auto-generation is not available on this foundational page. The system will automatically infer language, cultural context, \n            and regional communication norms based on your selections.', to: "            Agent Generator uses strict structured intake. Complete the fields marked Required using selectable options. Country is optional.\n            Auto-generation is not available on this foundational page. Your region establishes regional expertise; an optional country\n            narrows the agent's expertise to that country's context." },
    { from: '            label="Country"', to: '            label="Country (Optional)"\n            aria-label="Country (Optional)"' },
    { from: "            onChange={e => update('identity', { country: e.target.value })}\n            required\n            disabled={!data.identity.region}", to: "            onChange={e => update('identity', { country: e.target.value })}\n            disabled={!data.identity.region}" },
    { from: '            <strong className="text-axiom-gold">Automatic Inference:</strong> The system will automatically infer primary language, \n            cultural communication norms, and regional context based on your region and country selections. You do not need to manually \n            specify these attributes.', to: '            <strong className="text-axiom-gold">Geographic Expertise:</strong> {agentGeographicScope(data.identity) || \'Select a region to set the agent’s geographic expertise.\'}\n            {\' \'}Leave Country blank for regional expertise, or choose a country for a more specific focus.' },
  ],
};
export const COUNTRY_SCROLL_REPAIRS = Object.fromEntries(Object.entries(changes).map(([path, entries]) => [path, entries.map(entry => ({ reason, ...entry }))]));
