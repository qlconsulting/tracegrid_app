import React from 'react';
import { FiCpu, FiTarget, FiLayers, FiUsers, FiShield, FiZap } from 'react-icons/fi';
import { motion } from 'framer-motion';
import { describeAgentGeography } from '../../utils/geography';

const SummarySection = ({ icon: Icon, title, children }) => (
  <motion.section
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    className="p-8 rounded-2xl bg-axiom-charcoal/40 border border-axiom-gold/10 hover:border-axiom-gold/20 transition-all duration-500"
  >
    <h3 className="text-axiom-gold text-[10px] font-black uppercase tracking-[0.4em] mb-8 flex items-center gap-4">
      <Icon className="w-4 h-4" />
      {title}
    </h3>
    <div className="space-y-6">
      {children}
    </div>
  </motion.section>
);

const SummaryItem = ({ label, value }) => {
  if (!value || (Array.isArray(value) && value.length === 0)) return null;
  
  const displayValue = Array.isArray(value) ? value.join(', ') : value;
  if (!displayValue || displayValue.trim() === '') return null;
  
  return (
    <div className="group">
      <span className="text-[9px] text-slate-600 uppercase tracking-[0.3em] font-black block mb-2 group-hover:text-axiom-gold transition-colors duration-500">
        {label}
      </span>
      <span className="text-sm text-slate-300 font-mono leading-relaxed block">
        {displayValue}
      </span>
    </div>
  );
};

export const AgentReview = ({ data, onGenerate }) => {
  return (
    <div className="flex flex-col h-full">
      <div className="mb-12">
        <p className="text-sm text-slate-500 italic font-serif leading-relaxed mb-4">
          Review the complete agent architecture before initiating the Intelligence Forge.
        </p>
        <div className="h-[1px] w-full bg-gold-gradient opacity-20"></div>
      </div>
      
      <div className="flex-1 overflow-y-auto pr-6 space-y-8 custom-scrollbar">
        {/* Agent Identity */}
        <SummarySection icon={FiCpu} title="Agent Identity Core">
          <div className="grid grid-cols-2 gap-6">
            <SummaryItem label="Role / Profession" value={data.identity?.role} />
            <SummaryItem label="Seniority Level" value={data.identity?.seniority} />
          </div>
          <SummaryItem label="Domain / Field" value={data.identity?.domain} />
          <SummaryItem label="Geographic Expertise" value={describeAgentGeography(data.identity)} />
          <div className="grid grid-cols-3 gap-6">
            <SummaryItem label="Archetype" value={data.identity?.archetype} />
            <SummaryItem label="Authority Level" value={data.identity?.authorityLevel} />
            <SummaryItem label="Risk Profile" value={data.identity?.riskProfile} />
          </div>
        </SummarySection>

        {/* Mission Directive */}
        <SummarySection icon={FiTarget} title="Mission Directive">
          <SummaryItem label="Purpose" value={data.mission?.purpose} />
          <SummaryItem label="Primary Objective" value={data.mission?.primaryObjective} />
          <SummaryItem label="Deliverables" value={data.mission?.deliverables} />
          <SummaryItem label="Success Criteria" value={data.mission?.successCriteria} />
          <SummaryItem label="Mission Priorities" value={data.mission?.priorities} />
        </SummarySection>

        {/* Capability Stack */}
        <SummarySection icon={FiLayers} title="Capability Stack">
          <SummaryItem label="Core Capabilities" value={data.capabilities?.core} />
          <SummaryItem label="Secondary Capabilities" value={data.capabilities?.secondary} />
          <SummaryItem label="Exclusions" value={data.capabilities?.exclusions} />
          <SummaryItem label="Strength Areas" value={data.capabilities?.strengthAreas} />
        </SummarySection>

        {/* Reasoning Engine */}
        <SummarySection icon={FiCpu} title="Reasoning Engine">
          <div className="grid grid-cols-2 gap-6">
            <SummaryItem label="Reasoning Style" value={data.reasoning?.style} />
            <SummaryItem label="Depth" value={data.reasoning?.depth} />
          </div>
          <div className="grid grid-cols-2 gap-6">
            <SummaryItem label="Justification Level" value={data.reasoning?.justificationLevel} />
            <SummaryItem label="Ambiguity Handling" value={data.reasoning?.ambiguityHandling} />
          </div>
          {data.reasoning?.reflectionPreference && (
            <div className="text-xs text-axiom-gold/80 font-mono">
              ✓ Self-reflection enabled
            </div>
          )}
        </SummarySection>

        {/* Collaboration Model */}
        <SummarySection icon={FiUsers} title="Collaboration Model">
          <SummaryItem label="Working Mode" value={data.collaboration?.workingMode} />
          <SummaryItem label="Collaboration Role" value={data.collaboration?.collaborationRole} />
          <SummaryItem label="Team Communication Style" value={data.collaboration?.teamCommunicationStyle} />
        </SummarySection>

        {/* Operational Doctrine */}
        <SummarySection icon={FiShield} title="Operational Doctrine">
          <div className="grid grid-cols-2 gap-6">
            <SummaryItem label="Execution Style" value={data.doctrine?.executionStyle} />
            <SummaryItem label="Constraint Handling" value={data.doctrine?.constraintHandling} />
          </div>
          <div className="grid grid-cols-3 gap-6">
            <SummaryItem label="Ambiguity Response" value={data.doctrine?.ambiguityResponse} />
            <SummaryItem label="Error Tolerance" value={data.doctrine?.errorTolerance} />
            <SummaryItem label="Escalation Behavior" value={data.doctrine?.escalationBehavior} />
          </div>
          <SummaryItem label="Assumption Policy" value={data.doctrine?.assumptionPolicy} />
        </SummarySection>
      </div>

      <div className="mt-12 pt-12 border-t border-axiom-gold/5">
        <motion.button 
          onClick={onGenerate} 
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="btn-forge-active w-full flex justify-center items-center gap-8 py-6 group bg-gold-gradient relative overflow-hidden shadow-[0_0_40px_rgba(212,175,55,0.2)]" 
        >
          <span className="relative z-10 flex items-center gap-6 font-black tracking-[0.4em] text-axiom-obsidian"> 
            Forge with Axiom Forge
            <FiZap className="w-5 h-5 group-hover:scale-125 group-hover:rotate-12 transition-all duration-500" /> 
          </span>
          <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-700"></div>
        </motion.button>
      </div>
    </div>
  );
};