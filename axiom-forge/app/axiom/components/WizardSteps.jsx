import React from 'react';
import * as FiIcons from 'react-icons/fi';
import SafeIcon from '../common/SafeIcon';
import { Input, TextArea, Select, ChipSelect, Toggle } from './ui/Forms';
import { capabilityOptions, evidenceOptions, framingOptions } from '../store/initialState';

const { FiGlobe, FiShield, FiTarget, FiBox, FiCpu, FiUsers, FiSearch, FiZap, FiAlertCircle, FiInfo } = FiIcons;

export const Step1_Intent = ({ data, update, mode }) => {
  const isAgentMode = mode === 'agent';
  
  return (
    <div className="space-y-2">
      <TextArea 
        label={isAgentMode ? "What should this agent be capable of?" : "What do you want the prompt to accomplish?"} 
        placeholder={isAgentMode 
          ? "Define the agent's core purpose and capabilities..." 
          : "Intelligence synthesis for executive-level decision making..."
        } 
        value={data.intent.helper} 
        onChange={e => update('intent', { helper: e.target.value })} 
        blueprint 
      />
      <Input 
        label={isAgentMode ? "Agent's primary objective" : "Primary task or objective"} 
        placeholder={isAgentMode 
          ? "Provide strategic intelligence synthesis for C-suite decisions..." 
          : "Draft a strategic directive for regional operations..."
        } 
        value={data.intent.task} 
        onChange={e => update('intent', { task: e.target.value })} 
      />
      <Select 
        label={isAgentMode ? "Agent's primary deliverable format" : "Desired deliverable format"} 
        options={['Strategy Memo', 'Website Wireframe', 'Legal Summary', 'Product PRD', 'Code Review', 'Research Plan', 'Lesson Plan', 'Design Critique', 'Custom Document']} 
        value={data.intent.deliverable} 
        onChange={e => update('intent', { deliverable: e.target.value })} 
      />
      <TextArea 
        label={isAgentMode ? "What defines agent success?" : "What does success look like?"} 
        placeholder={isAgentMode 
          ? "The agent consistently produces actionable intelligence that identifies critical bottlenecks..." 
          : "A clear, actionable roadmap that identifies 3 critical bottlenecks..."
        } 
        value={data.intent.success} 
        onChange={e => update('intent', { success: e.target.value })} 
      />
    </div>
  );
};

export const Step2_Persona = ({ data, update, mode }) => {
  const isAgentMode = mode === 'agent';
  
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-8">
        <Input 
          label={isAgentMode ? "Agent Role / Identity" : "Primary Role/Profession"} 
          placeholder={isAgentMode ? "Strategic Intelligence Officer / Policy Architect..." : "Lead Architect / Policy Advisor..."} 
          value={data.persona.role} 
          onChange={e => update('persona', { role: e.target.value })} 
        />
        <Select 
          label={isAgentMode ? "Agent Expertise Level" : "Seniority Level"} 
          options={['Entry Level', 'Mid-Level', 'Senior', 'Principal / Staff', 'Executive', 'World-Class Expert']} 
          value={data.persona.seniority} 
          onChange={e => update('persona', { seniority: e.target.value })} 
        />
      </div>
      <Input 
        label={isAgentMode ? "Agent Domain / Specialization" : "Domain / Field"} 
        placeholder={isAgentMode ? "National Security Intelligence / Enterprise Strategy..." : "Venture Capital / Public Sector..."} 
        value={data.persona.domain} 
        onChange={e => update('persona', { domain: e.target.value })} 
      />
      <div className="mt-6">
        <label className="label-axiom">{isAgentMode ? "Agent Capability Stack" : "Combine Capabilities"}</label>
        <ChipSelect 
          options={capabilityOptions} 
          selected={data.persona.capabilities} 
          onChange={val => update('persona', { capabilities: val })} 
          multi 
        />
      </div>
    </div>
  );
};

export const Step3_Context = ({ data, update, mode }) => {
  const isAgentMode = mode === 'agent';
  
  return (
    <div className="space-y-2">
      <TextArea 
        label={isAgentMode ? "Agent's Operating Context" : "Project / Scenario Context"} 
        placeholder={isAgentMode 
          ? "The agent operates within federal policy advisory contexts, supporting strategic decision-making..." 
          : "Establishing the operational boundaries for the Q3 initiative..."
        } 
        value={data.context.scenario} 
        onChange={e => update('context', { scenario: e.target.value })} 
        blueprint 
      />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <TextArea 
          label={isAgentMode ? "Agent's scope boundaries (IN)" : "What is IN scope?"} 
          placeholder="List specific focus areas..." 
          value={data.context.inScope} 
          onChange={e => update('context', { inScope: e.target.value })} 
        />
        <TextArea 
          label={isAgentMode ? "Agent's scope boundaries (OUT)" : "What is OUT of scope?"} 
          placeholder="Exclude tangential topics..." 
          value={data.context.outScope} 
          onChange={e => update('context', { outScope: e.target.value })} 
        />
      </div>
      <Input 
        label={isAgentMode ? "Agent Operating Constraints" : "Hard Constraints"} 
        placeholder={isAgentMode 
          ? "Must comply with classification protocols, maximum response time..." 
          : "Maximum word count, mandatory sections..."
        } 
        value={data.context.constraints} 
        onChange={e => update('context', { constraints: e.target.value })} 
      />
    </div>
  );
};

export const Step4_Recipient = ({ data, update, mode }) => {
  const isAgentMode = mode === 'agent';
  
  const helperText = {
    'Human': isAgentMode ? 'Agent optimized for human clarity, trust, and strategic value.' : 'Clarity, Usability, Strategic value.',
    'Machine': isAgentMode ? 'Agent optimized for system-to-system determinism and parsing.' : 'Determinism, Parseability, Zero ambiguity.',
    'Hybrid': isAgentMode ? 'Agent serves both human oversight and automated workflows.' : 'Dual optimization for system & observer.',
    'Workflow': isAgentMode ? 'Agent embedded in procedural compliance systems.' : 'Procedural compliance & repeatability.'
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-8">
        {['Human', 'Machine', 'Hybrid', 'Workflow'].map(type => (
          <div 
            key={type} 
            onClick={() => update('recipient', type)} 
            className={`forge-card-selectable ${data.recipient === type ? 'forge-card-selected' : ''}`}
          >
            <h3 className={`text-[10px] font-black uppercase tracking-[0.4em] mb-3 transition-colors ${data.recipient === type ? 'text-axiom-gold' : 'text-slate-500 hover:text-slate-300'}`}>
              {type}
            </h3>
            <p className="text-[11px] text-slate-600 font-mono italic leading-relaxed">{helperText[type]}</p>
            {data.recipient === type && (
              <div className="mt-6 h-[1px] w-full bg-gold-gradient shadow-[0_0_10px_#D4AF37]"></div>
            )}
          </div>
        ))}
      </div>
      <div className="p-10 rounded-2xl bg-axiom-charcoal/50 border border-white/5 flex gap-8 items-start">
        <div className="p-3 bg-axiom-gold/5 rounded-lg border border-axiom-gold/10">
          <SafeIcon icon={FiInfo} className="text-axiom-gold w-5 h-5" />
        </div>
        <div>
          <h4 className="text-[10px] font-black uppercase tracking-widest text-axiom-gold mb-3">Recipient Logic vs. Digital Framing</h4>
          <p className="text-[11px] text-slate-500 font-serif italic leading-relaxed">
            Recipient Logic defines <strong>WHO</strong> the {isAgentMode ? 'agent serves' : 'output is for'}. In the next phase, <strong>Digital Framing</strong> will define <strong>HOW</strong> to adapt the intelligence to their specific cultural and institutional environment.
          </p>
        </div>
      </div>
    </div>
  );
};

export const Step5_Framing = ({ data, update, mode }) => {
  const isAgentMode = mode === 'agent';
  
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <Input 
          label={isAgentMode ? "Agent's Target Audience" : "Audience Context"} 
          placeholder="e.g. U.S. Federal Staff, Executive Stakeholders..." 
          value={data.framing.audience} 
          onChange={e => update('framing', { audience: e.target.value })} 
        />
        <Input 
          label={isAgentMode ? "Agent's Geographic/Cultural Context" : "Geographic context"} 
          placeholder="e.g. United States, EU, Global/Multinational..." 
          value={data.framing.geography} 
          onChange={e => update('framing', { geography: e.target.value })} 
        />
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <Select 
          label={isAgentMode ? "Agent's Linguistic Style" : "Language Style"} 
          options={framingOptions.languages} 
          value={data.framing.language} 
          onChange={e => update('framing', { language: e.target.value })} 
        />
        <Select 
          label={isAgentMode ? "Agent's Institutional Environment" : "Institutional Environment"} 
          options={framingOptions.institutions} 
          value={data.framing.institution} 
          onChange={e => update('framing', { institution: e.target.value })} 
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <Select 
          label={isAgentMode ? "Agent's Communication Context" : "Communication Environment"} 
          options={framingOptions.environments} 
          value={data.framing.environment} 
          onChange={e => update('framing', { environment: e.target.value })} 
        />
        <Select 
          label={isAgentMode ? "Agent's Audience Adaptation Level" : "Audience Familiarity"} 
          options={framingOptions.literacy} 
          value={data.framing.literacy} 
          onChange={e => update('framing', { literacy: e.target.value })} 
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <Select 
          label={isAgentMode ? "Agent's Framing Sensitivity Protocol" : "Framing Sensitivity"} 
          options={framingOptions.sensitivity} 
          value={data.framing.sensitivity} 
          onChange={e => update('framing', { sensitivity: e.target.value })} 
        />
        <Input 
          label={isAgentMode ? "Agent's Contextual Constraints" : "Framing Constraints"} 
          placeholder="Avoid regional idioms, use neutral public-sector tone..." 
          value={data.framing.notes} 
          onChange={e => update('framing', { notes: e.target.value })} 
        />
      </div>

      <div className="p-10 rounded-2xl bg-axiom-gold/5 border border-axiom-gold/10 flex gap-8 items-start mt-8">
        <div className="p-3 bg-axiom-gold/10 rounded-full">
          <SafeIcon icon={FiGlobe} className="text-axiom-gold w-6 h-6" />
        </div>
        <div>
          <h4 className="text-[10px] font-black uppercase tracking-[0.4em] text-axiom-gold mb-3 italic">
            {isAgentMode ? 'Agent Contextual Calibration' : 'Contextual Adaptation Layer'}
          </h4>
          <p className="text-[11px] text-slate-400 font-serif leading-relaxed italic">
            {isAgentMode 
              ? 'Digital Framing ensures the agent autonomously adapts its communication to match institutional norms, professional conventions, and trust signals appropriate for the target environment.'
              : 'Digital Framing compensates for lack of personal familiarity with the target environment. It ensures the agent respects local communication norms, professional conventions, and trust signals that you may not personally know.'
            }
          </p>
        </div>
      </div>
    </div>
  );
};

export const Step6_References = ({ data, update, mode }) => {
  const isAgentMode = mode === 'agent';
  
  return (
    <div className="space-y-2">
      <TextArea 
        label={isAgentMode ? "Agent's Knowledge Base / Training Materials" : "Source Materials / Raw Data"} 
        placeholder={isAgentMode 
          ? "Paste foundational intelligence, domain documentation, or reference materials the agent should internalize..." 
          : "Paste intelligence inputs or raw documentation here..."
        } 
        value={data.references.materials} 
        onChange={e => update('references', { materials: e.target.value })} 
        blueprint 
      />
      <Input 
        label={isAgentMode ? "Agent's Reference Sources (URLs)" : "Reference URLs (One per line)"} 
        placeholder="https://..." 
        value={data.references.urls} 
        onChange={e => update('references', { urls: e.target.value })} 
      />
      <div className="grid grid-cols-2 gap-8">
        <Input 
          label={isAgentMode ? "Agent's Core Principles (Retain)" : "Concepts to Retain"} 
          placeholder="Key axioms to preserve..." 
          value={data.references.keep} 
          onChange={e => update('references', { keep: e.target.value })} 
        />
        <Input 
          label={isAgentMode ? "Agent's Prohibited Patterns (Avoid)" : "Concepts to Discard"} 
          placeholder="Noise or outdated patterns..." 
          value={data.references.avoid} 
          onChange={e => update('references', { avoid: e.target.value })} 
        />
      </div>
    </div>
  );
};

export const Step7_Research = ({ data, update, mode }) => {
  const isAgentMode = mode === 'agent';
  
  return (
    <div className="space-y-6">
      <Toggle 
        label={isAgentMode ? "Enable Agent Research & Validation Protocol" : "Enable Advanced Research Protocol"} 
        checked={data.research.required} 
        onChange={val => update('research', { required: val })} 
      />
      {data.research.required && (
        <div className="space-y-8 animate-in fade-in slide-in-from-top-4 duration-700">
          <div className="grid grid-cols-2 gap-8">
            <Select 
              label={isAgentMode ? "Agent's Research Rigor Standard" : "Rigor Intensity"} 
              options={['Standard', 'Academic', 'Forensic', 'Quick Scan']} 
              value={data.research.rigor} 
              onChange={e => update('research', { rigor: e.target.value })} 
            />
            <Select 
              label={isAgentMode ? "Agent's Risk Awareness Level" : "Risk Sensitivity"} 
              options={['Low', 'Moderate', 'High Criticality']} 
              value={data.research.risk} 
              onChange={e => update('research', { risk: e.target.value })} 
            />
          </div>
          <div>
            <label className="label-axiom">{isAgentMode ? "Agent's Evidence Priority Framework" : "Evidence Priority"}</label>
            <ChipSelect 
              options={evidenceOptions} 
              selected={data.research.evidenceTypes} 
              onChange={val => update('research', { evidenceTypes: val })} 
              multi 
            />
          </div>
          <TextArea 
            label={isAgentMode ? "Agent's Domain Pitfall Awareness" : "Known Domain Pitfalls"} 
            placeholder="Common misconceptions or hallucination risks in this field..." 
            value={data.research.pitfalls} 
            onChange={e => update('research', { pitfalls: e.target.value })} 
          />
        </div>
      )}
    </div>
  );
};

export const Step8_Style = ({ data, update, mode }) => {
  const isAgentMode = mode === 'agent';
  
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-8">
        <Input 
          label={isAgentMode ? "Agent's Communication Tone" : "Primary Tone"} 
          placeholder="Authoritative, Diplomatic, Socratic..." 
          value={data.style.tone} 
          onChange={e => update('style', { tone: e.target.value })} 
        />
        <Input 
          label={isAgentMode ? "Agent's Voice Signature" : "Voice Layer"} 
          placeholder="Direct, Passive-Expert, Analytical..." 
          value={data.style.voice} 
          onChange={e => update('style', { voice: e.target.value })} 
        />
      </div>
      <div className="grid grid-cols-2 gap-8">
        <Input 
          label={isAgentMode ? "Agent's Response Rhythm" : "Rhythm / Pacing"} 
          placeholder="Staccato, Fluid, Academic-Dense..." 
          value={data.style.rhythm} 
          onChange={e => update('style', { rhythm: e.target.value })} 
        />
        <Select 
          label={isAgentMode ? "Agent's Formality Protocol" : "Formality Level"} 
          options={['Colloquial', 'Professional', 'Technical', 'Bureaucratic', 'Poetic']} 
          value={data.style.formality} 
          onChange={e => update('style', { formality: e.target.value })} 
        />
      </div>
      <TextArea 
        label={isAgentMode ? "Agent's Linguistic Prohibitions" : "Prohibited Phrasing"} 
        placeholder="Never use buzzwords like 'synergy' or generic AI fillers..." 
        value={data.style.avoidWords} 
        onChange={e => update('style', { avoidWords: e.target.value })} 
      />
    </div>
  );
};

export const Step9_Output = ({ data, update, mode }) => {
  const isAgentMode = mode === 'agent';
  
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-8">
        <Select 
          label={isAgentMode ? "Agent's Reasoning Structure" : "Logical Structure"} 
          options={['Linear', 'Balanced', 'Pyramidal', 'Inverted Pyramid']} 
          value={data.output.structure} 
          onChange={e => update('output', { structure: e.target.value })} 
        />
        <Select 
          label={isAgentMode ? "Agent's Response Length Protocol" : "Response Length"} 
          options={['Concise', 'Standard', 'Comprehensive', 'Verbose']} 
          value={data.output.length} 
          onChange={e => update('output', { length: e.target.value })} 
        />
      </div>
      <div className="mt-8">
        <label className="label-axiom">{isAgentMode ? "Agent Specification Components" : "Generative Components"}</label>
        <ChipSelect 
          options={isAgentMode 
            ? ['system', 'doctrine', 'spec'] 
            : ['master', 'task', 'rubric']
          } 
          selected={data.output.generate} 
          onChange={val => update('output', { generate: val })} 
          multi 
        />
      </div>
      <div className="p-10 rounded-2xl bg-axiom-charcoal/80 border border-axiom-gold/5 shadow-2xl">
        <div className="flex items-center gap-4 text-axiom-gold mb-6">
          <SafeIcon icon={FiShield} className="w-5 h-5" />
          <span className="text-[10px] font-black uppercase tracking-[0.4em]">
            {isAgentMode ? 'Agent Architecture Validation' : 'Final Framework Validation'}
          </span>
        </div>
        <p className="text-[11px] text-slate-500 font-mono leading-relaxed italic">
          {isAgentMode 
            ? '"All 17 intelligence layers (Identity, Mandate, Framing, Reasoning, Behavior, and Operating Doctrine) are now fully calibrated. The system is ready to synthesize the Agent Specification."'
            : '"All 17 logic layers (Identity, Mandate, Framing, Rigor, Style, and Scope) are now fully calibrated. The system is ready to synthesize the Master Directive."'
          }
        </p>
      </div>
    </div>
  );
};