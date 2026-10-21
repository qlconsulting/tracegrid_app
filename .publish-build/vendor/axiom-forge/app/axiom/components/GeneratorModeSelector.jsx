import React from 'react';
import { motion } from 'framer-motion';
import { FiFileText, FiCpu } from 'react-icons/fi';

export const GeneratorModeSelector = ({ mode, onChange }) => {
  return (
    <div className="w-full max-w-6xl mx-auto px-6 py-12 sm:px-14 sm:py-20">
      <div className="flex flex-col gap-12">
        <div className="text-center">
          <h2 className="text-5xl font-serif text-slate-100 mb-6">Select Generation Mode</h2>
          <p className="text-sm text-slate-500 font-serif italic leading-relaxed max-w-2xl mx-auto">
            Choose the type of intelligence architecture you want to forge. Each mode follows a structured, phased workflow designed for precision and clarity.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 md:gap-10">
          {/* Prompt Generator */}
          <motion.button
            onClick={() => onChange('prompt')}
            className="relative rounded-3xl border-2 border-white/5 bg-axiom-charcoal/30 p-7 transition-all duration-700 group overflow-hidden sm:p-12"
            whileHover={{ scale: 1.02, y: -4 }}
            whileTap={{ scale: 0.98 }}
          >
            <div className="absolute inset-0 bg-gold-metallic opacity-0 group-hover:opacity-5 transition-opacity duration-700 pointer-events-none"></div>
            
            <div className="relative z-10">
              <div className="w-20 h-20 rounded-2xl flex items-center justify-center mb-8 bg-axiom-obsidian/50 text-slate-600 border border-white/5 group-hover:bg-axiom-gold group-hover:text-axiom-obsidian group-hover:shadow-[0_0_30px_rgba(212,175,55,0.3)] transition-all duration-700">
                <FiFileText className="w-10 h-10" />
              </div>

              <h3 className="text-2xl font-black uppercase tracking-[0.2em] mb-4 text-slate-200 group-hover:text-axiom-gold transition-colors duration-700">
                Prompt Generator
              </h3>

              <p className="text-sm text-slate-500 font-serif leading-relaxed mb-8">
                Create a refined prompt or prompt system for downstream AI use. Execute the AxiomForge methodology to construct high-precision prompts.
              </p>

              <div className="space-y-3">
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <div className="w-1.5 h-1.5 rounded-full bg-axiom-gold/40"></div>
                  <span className="font-mono">Master Prompt Assembly</span>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <div className="w-1.5 h-1.5 rounded-full bg-axiom-gold/40"></div>
                  <span className="font-mono">Task Prompt Synthesis</span>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <div className="w-1.5 h-1.5 rounded-full bg-axiom-gold/40"></div>
                  <span className="font-mono">Quality Control Rubric</span>
                </div>
              </div>
            </div>

            <div className="absolute bottom-0 left-0 right-0 h-1 bg-gold-gradient opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
          </motion.button>

          {/* Agent Generator */}
          <motion.button
            onClick={() => onChange('agent')}
            className="relative rounded-3xl border-2 border-white/5 bg-axiom-charcoal/30 p-7 transition-all duration-700 group overflow-hidden sm:p-12"
            whileHover={{ scale: 1.02, y: -4 }}
            whileTap={{ scale: 0.98 }}
          >
            <div className="absolute inset-0 bg-gold-metallic opacity-0 group-hover:opacity-5 transition-opacity duration-700 pointer-events-none"></div>
            
            <div className="relative z-10">
              <div className="w-20 h-20 rounded-2xl flex items-center justify-center mb-8 bg-axiom-obsidian/50 text-slate-600 border border-white/5 group-hover:bg-axiom-gold group-hover:text-axiom-obsidian group-hover:shadow-[0_0_30px_rgba(212,175,55,0.3)] transition-all duration-700">
                <FiCpu className="w-10 h-10" />
              </div>

              <h3 className="text-2xl font-black uppercase tracking-[0.2em] mb-4 text-slate-200 group-hover:text-axiom-gold transition-colors duration-700">
                Agent Generator
              </h3>

              <p className="text-sm text-slate-500 font-serif leading-relaxed mb-8">
                Create a full expert agent specification with role, reasoning, and operating behavior. Build intelligent systems with depth and precision.
              </p>

              <div className="space-y-3">
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <div className="w-1.5 h-1.5 rounded-full bg-axiom-gold/40"></div>
                  <span className="font-mono">Agent System Architecture</span>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <div className="w-1.5 h-1.5 rounded-full bg-axiom-gold/40"></div>
                  <span className="font-mono">Behavioral Doctrine Layer</span>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <div className="w-1.5 h-1.5 rounded-full bg-axiom-gold/40"></div>
                  <span className="font-mono">Intelligence Profile Spec</span>
                </div>
              </div>
            </div>

            <div className="absolute bottom-0 left-0 right-0 h-1 bg-gold-gradient opacity-0 group-hover:opacity-100 transition-opacity duration-700"></div>
          </motion.button>
        </div>
      </div>
    </div>
  );
};