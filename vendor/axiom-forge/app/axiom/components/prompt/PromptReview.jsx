/* eslint-disable react/no-unescaped-entities */
import React from 'react';
import { FiTarget, FiUser, FiBox, FiUsers, FiZap } from 'react-icons/fi';

const SummaryItem = ({ label, value }) => {
  if (!value || (Array.isArray(value) && value.length === 0)) return null;
  
  return (
    <div className="mb-6 group">
      <span className="text-[9px] text-slate-600 uppercase tracking-[0.3em] font-black block mb-2 group-hover:text-axiom-gold transition-colors duration-500">
        {label}
      </span>
      <span className="text-sm text-slate-300 font-mono leading-relaxed">
        {Array.isArray(value) ? value.join(', ') : value}
      </span>
    </div>
  );
};

export const PromptReview = ({ data, onGenerate }) => {
  return (
    <div className="flex flex-col h-full">
      <p className="text-sm text-slate-500 italic mb-12 font-serif leading-relaxed">
        "Review your prompt configuration before final synthesis. All framework layers are ready for assembly."
      </p>

      <div className="flex-1 overflow-y-auto pr-6 space-y-12 custom-scrollbar">
        {/* Intent */}
        <section className="p-8 rounded-2xl etched-glass border border-axiom-gold/5 bg-axiom-charcoal/30">
          <h3 className="text-axiom-gold text-[10px] font-black uppercase tracking-[0.4em] mb-10 flex items-center gap-4">
            <FiTarget className="w-4 h-4" />
            Foundational Intent
          </h3>
          <SummaryItem label="Primary Objective" value={data.intent.objective || 'General assistance'} />
          <SummaryItem label="Deliverable" value={data.intent.deliverable} />
          <SummaryItem label="Success Criteria" value={data.intent.successCriteria} />
        </section>

        {/* Execution Persona */}
        <section className="p-8 rounded-2xl etched-glass border border-axiom-gold/5 bg-axiom-charcoal/30">
          <h3 className="text-axiom-gold text-[10px] font-black uppercase tracking-[0.4em] mb-10 flex items-center gap-4">
            <FiUser className="w-4 h-4" />
            Execution Persona
          </h3>
          <div className="grid grid-cols-2 gap-8">
            <SummaryItem label="Perspective" value={data.persona.perspective} />
            <SummaryItem label="Expertise" value={data.persona.expertise} />
            <SummaryItem label="Domain" value={data.persona.domain} />
          </div>
          <SummaryItem label="Capabilities" value={data.persona.capabilities} />
        </section>

        {/* Scope */}
        <section className="p-8 rounded-2xl etched-glass border border-axiom-gold/5 bg-axiom-charcoal/30">
          <h3 className="text-axiom-gold text-[10px] font-black uppercase tracking-[0.4em] mb-10 flex items-center gap-4">
            <FiBox className="w-4 h-4" />
            Context & Scope
          </h3>
          <SummaryItem label="Scenario" value={data.scope.scenario} />
          <div className="grid grid-cols-2 gap-8">
            <SummaryItem label="In Scope" value={data.scope.inScope} />
            <SummaryItem label="Out of Scope" value={data.scope.outScope} />
          </div>
          <SummaryItem label="Constraints" value={data.scope.constraints} />
        </section>

        {/* Recipient */}
        <section className="p-8 rounded-2xl etched-glass border border-axiom-gold/5 bg-axiom-charcoal/30">
          <h3 className="text-axiom-gold text-[10px] font-black uppercase tracking-[0.4em] mb-10 flex items-center gap-4">
            <FiUsers className="w-4 h-4" />
            Recipient Logic
          </h3>
          <div className="grid grid-cols-2 gap-8">
            <SummaryItem label="Type" value={data.recipient.type} />
            <SummaryItem label="Audience" value={data.recipient.audience} />
            <SummaryItem label="Literacy" value={data.recipient.literacy} />
            <SummaryItem label="Environment" value={data.recipient.environment} />
          </div>
        </section>

        {/* Output Configuration */}
        <section className="p-8 rounded-2xl etched-glass border border-axiom-gold/5 bg-axiom-charcoal/30">
          <h3 className="text-axiom-gold text-[10px] font-black uppercase tracking-[0.4em] mb-10">
            Output Configuration
          </h3>
          <div className="grid grid-cols-2 gap-8">
            <SummaryItem label="Prompt Type" value={data.output.promptType} />
            <SummaryItem label="Density" value={data.output.density} />
            <SummaryItem label="Structure" value={data.output.structure} />
            <SummaryItem label="Length" value={data.output.length} />
          </div>
        </section>
      </div>

      <div className="mt-12 pt-12 border-t border-axiom-gold/5">
        <button
          onClick={onGenerate}
          className="btn-forge-active w-full flex justify-center items-center gap-8 py-6 group bg-gold-gradient relative overflow-hidden"
        >
          <span className="relative z-10 flex items-center gap-6 font-black tracking-[0.4em]">
            Synthesize with Axiom Forge
            <FiZap className="w-5 h-5 group-hover:scale-125 group-hover:rotate-12 transition-all duration-500" />
          </span>
          <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-700"></div>
        </button>
      </div>
    </div>
  );
};