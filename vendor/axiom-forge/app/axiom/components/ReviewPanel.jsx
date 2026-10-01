/* eslint-disable react/no-unescaped-entities */
import React from 'react';
import * as FiIcons from 'react-icons/fi';
import SafeIcon from '../common/SafeIcon';
import { motion } from 'framer-motion';

const { FiCpu, FiTarget, FiZap, FiGlobe, FiLayers } = FiIcons;

const SummaryItem = ({ label, value }) => {
  if (!value || (Array.isArray(value) && value.length === 0)) return null;
  return (
    <div className="mb-6 group">
      <span className="text-[9px] text-slate-600 uppercase tracking-[0.3em] font-black block mb-2 group-hover:text-axiom-gold transition-colors duration-500">{label}</span>
      <span className="text-sm text-slate-300 font-mono leading-relaxed">{Array.isArray(value) ? value.join(', ') : value}</span>
    </div>
  );
};

export const ReviewPanel = ({ data, onGenerate }) => {
  return (
    <div className="flex flex-col h-full">
      <p className="text-sm text-slate-500 italic mb-12 font-serif leading-relaxed">
        "Behold the blueprint of your intelligence. Review the parameters before initiating the final forge."
      </p>
      
      <div className="flex-1 overflow-y-auto pr-6 space-y-12 custom-scrollbar">
        {/* Mandate */}
        <section className="p-8 rounded-2xl etched-glass border border-axiom-gold/5 bg-axiom-charcoal/30">
          <h3 className="text-axiom-gold text-[10px] font-black uppercase tracking-[0.4em] mb-10 flex items-center gap-4">
            <SafeIcon icon={FiTarget} className="w-4 h-4" /> Foundational Intent
          </h3>
          <SummaryItem label="Core Mandate" value={data.intent.task || 'General Objective'} />
          <SummaryItem label="Deliverable" value={data.intent.deliverable} />
        </section>

        {/* Digital Framing */}
        <section className="p-8 rounded-2xl etched-glass border border-axiom-gold/5 bg-axiom-charcoal/30">
          <h3 className="text-axiom-gold text-[10px] font-black uppercase tracking-[0.4em] mb-10 flex items-center gap-4">
            <SafeIcon icon={FiGlobe} className="w-4 h-4" /> Digital Framing (Layer 17)
          </h3>
          <div className="grid grid-cols-2 gap-8">
            <SummaryItem label="Audience" value={data.framing.audience} />
            <SummaryItem label="Institution" value={data.framing.institution} />
            <SummaryItem label="Geography" value={data.framing.geography} />
            <SummaryItem label="Environment" value={data.framing.environment} />
            <SummaryItem label="Literacy" value={data.framing.literacy} />
            <SummaryItem label="Language" value={data.framing.language} />
          </div>
        </section>

        {/* Identity */}
        <section className="p-8 rounded-2xl etched-glass border border-axiom-gold/5 bg-axiom-charcoal/30">
          <h3 className="text-axiom-gold text-[10px] font-black uppercase tracking-[0.4em] mb-10 flex items-center gap-4">
            <SafeIcon icon={FiCpu} className="w-4 h-4" /> Agent Identity
          </h3>
          <div className="grid grid-cols-2 gap-8">
            <SummaryItem label="Role" value={data.persona.role} />
            <SummaryItem label="Seniority" value={data.persona.seniority} />
            <SummaryItem label="Domain" value={data.persona.domain} />
          </div>
          <SummaryItem label="Capabilities" value={data.persona.capabilities} />
        </section>
      </div>

      <div className="mt-12 pt-12 border-t border-axiom-gold/5">
        <button 
          onClick={onGenerate} 
          className="btn-forge-active w-full flex justify-center items-center gap-8 py-6 group bg-gold-gradient relative overflow-hidden" 
        >
          <span className="relative z-10 flex items-center gap-6 font-black tracking-[0.4em]"> 
            Initiate Assembly Forge <SafeIcon icon={FiZap} className="w-5 h-5 group-hover:scale-125 group-hover:rotate-12 transition-all duration-500" /> 
          </span>
          <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-700"></div>
        </button>
      </div>
    </div>
  );
};