/* eslint-disable react/no-unescaped-entities */
import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { FiCpu, FiTarget, FiBox, FiUsers, FiSearch, FiZap, FiActivity, FiLayers, FiFileText, FiShield, FiArrowRight } from 'react-icons/fi';
import { TextArea, Select, Toggle } from './ui/Forms';
import { SafetyWarning } from './ui/SafetyWarning';
import { ReportLogo } from './ui/ReportLogo';
import { reverseEngineerPrompt } from '../utils/reverseEngine';
import { callTeableAi } from '../utils/teableAi';

const InfoCard = ({ icon: Icon, title, value, subValue }) => (
  <div className="p-6 rounded-xl bg-axiom-charcoal/40 border border-white/5 group hover:border-axiom-gold/20 transition-all duration-500">
    <div className="flex items-center gap-4 mb-4">
      <div className="p-2 rounded bg-axiom-gold/5 text-axiom-gold group-hover:bg-axiom-gold group-hover:text-axiom-obsidian transition-all">
        <Icon className="w-4 h-4" />
      </div>
      <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-500 group-hover:text-axiom-gold">{title}</h4>
    </div>
    <div className="text-sm text-slate-200 font-mono mb-1 truncate">{value}</div>
    {subValue && <div className="text-[10px] text-slate-600 font-mono italic">{subValue}</div>}
  </div>
);

export const PromptReverseEngineering = ({ onSendToGenerator }) => {
  const [promptText, setPromptText] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState(null);
  const [settings, setSettings] = useState({
    mode: 'Standard',
    includeCoaching: true,
    includeStructured: true,
    includeRebuilt: true
  });

  const handleProcess = async () => {
    setIsProcessing(true);

    try {
      const data = await callTeableAi({
        action: 'reverse',
        promptText,
        settings
      });
      setResult(data);
    } catch (error) {
      console.error('Axiom Forge reverse engineering failed:', error);
      toast.warning('Axiom Forge is temporarily unavailable. A local fallback was used.');
      setResult(reverseEngineerPrompt(promptText, settings));
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row h-full">
      {/* LEFT: Input */}
      <div className="w-full lg:w-[42%] flex flex-col border-r border-axiom-gold/5 bg-axiom-charcoal/20">
        <div className="flex-1 overflow-y-auto p-12 custom-scrollbar">
          <div className="mb-12">
            <span className="text-[10px] font-black text-axiom-gold/40 uppercase tracking-[0.5em] mb-4 block italic">Deconstruction Engine</span>
            <h2 className="text-4xl text-slate-100 font-serif mb-6 leading-tight">Prompt Reverse Engineering</h2>
            <div className="h-[1px] w-24 bg-gold-gradient opacity-30"></div>
          </div>

          <SafetyWarning variant="compact" />

          <div className="mt-8">
            <TextArea 
              label="Target Prompt for Deconstruction" 
              placeholder="Paste raw prompt text here to extract its structural DNA..."
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              blueprint
            />
          </div>

          <div className="mt-10 space-y-6">
            <Select 
              label="Inference Mode" 
              options={['Standard', 'Deep Inference', 'Strict / Audit-Grade']} 
              value={settings.mode}
              onChange={(e) => setSettings({ ...settings, mode: e.target.value })}
            />
            <div className="space-y-2">
              <Toggle label="Include Coaching Insights" checked={settings.includeCoaching} onChange={(v) => setSettings({...settings, includeCoaching: v})} />
              <Toggle label="Generate Structured Spec" checked={settings.includeStructured} onChange={(v) => setSettings({...settings, includeStructured: v})} />
              <Toggle label="Author Optimized Rebuild" checked={settings.includeRebuilt} onChange={(v) => setSettings({...settings, includeRebuilt: v})} />
            </div>
          </div>
        </div>

        <div className="p-10 border-t border-axiom-gold/5 bg-axiom-obsidian/90">
          <button 
            onClick={handleProcess}
            disabled={!promptText || isProcessing}
            className="btn-forge-active w-full flex justify-center items-center gap-6 disabled:opacity-20"
          >
            {isProcessing ? 'Axiom Forge Deconstructing...' : 'Infer with Axiom Forge'}
            <FiLayers className={isProcessing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* RIGHT: Analysis Results */}
      <div className="flex-1 p-12 overflow-y-auto custom-scrollbar relative bg-axiom-obsidian/40">
        <AnimatePresence mode="wait">
          {isProcessing ? (
            <motion.div key="loader" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="h-full flex flex-col items-center justify-center text-center">
              <div className="w-24 h-24 mb-10 relative">
                <div className="absolute inset-0 border-2 border-axiom-gold/10 rounded-full"></div>
                <div className="absolute inset-0 border-2 border-t-axiom-gold border-transparent rounded-full animate-spin"></div>
                <FiSearch className="absolute inset-0 m-auto text-axiom-gold w-8 h-8 animate-pulse" />
              </div>
              <h3 className="text-axiom-gold text-xs font-black uppercase tracking-[0.4em]">Extracting Logic Gates</h3>
              <p className="mt-4 text-[10px] font-mono text-slate-500 uppercase tracking-widest italic">Axiom Forge mapping tokens to framework specifications...</p>
            </motion.div>
          ) : result ? (
            <motion.div key="result" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-16 pb-20">
              
              <ReportLogo />
              {/* Profile Overview */}
              <section>
                <div className="flex items-center justify-between mb-8">
                  <div className="flex items-center gap-4">
                    <FiTarget className="text-axiom-gold w-5 h-5" />
                    <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-300">Inferred Input Profile</h3>
                  </div>
                  {settings.includeStructured && (
                    <button 
                      onClick={() => onSendToGenerator(result.reconstruction)}
                      className="flex items-center gap-3 text-[9px] font-black uppercase tracking-widest text-axiom-gold hover:scale-105 transition-all"
                    >
                      Send to Generator <FiArrowRight />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  <InfoCard icon={FiCpu} title="Primary Task" value={result.profile.intent} />
                  <InfoCard icon={FiUsers} title="Inferred Persona" value={result.profile.persona} subValue={result.profile.seniority} />
                  <InfoCard icon={FiFileText} title="Deliverable" value={result.profile.deliverable} />
                  <InfoCard icon={FiBox} title="Target Audience" value={result.profile.recipient} />
                  <InfoCard icon={FiZap} title="Tone / Voice" value={result.profile.tone} />
                  <InfoCard icon={FiShield} title="Rigor Protocol" value={result.profile.rigor} />
                </div>
              </section>

              {/* Explicit vs Implicit vs Missing */}
              <section className="grid grid-cols-1 md:grid-cols-3 gap-10">
                <div className="space-y-6">
                  <h4 className="text-[9px] font-black uppercase tracking-[0.3em] text-axiom-gold/60 border-b border-axiom-gold/10 pb-4">Explicitly Stated</h4>
                  {result.breakdown.explicit.map(item => (
                    <div key={item.label} className="flex items-center gap-4 text-[11px] font-mono text-slate-400">
                      <div className={`w-1.5 h-1.5 rounded-full ${item.present ? 'bg-axiom-gold' : 'bg-slate-800'}`} />
                      {item.label}
                    </div>
                  ))}
                </div>
                <div className="space-y-6">
                  <h4 className="text-[9px] font-black uppercase tracking-[0.3em] text-axiom-gold/60 border-b border-axiom-gold/10 pb-4">Implicitly Suggested</h4>
                  {result.breakdown.implied.map(item => (
                    <div key={item.label} className="text-[11px] font-mono">
                      <div className="text-slate-200 mb-1">{item.label}</div>
                      <div className="text-[9px] text-slate-600 italic">Confidence: {item.confidence * 100}% • Basis: {item.basis}</div>
                    </div>
                  ))}
                </div>
                <div className="space-y-6">
                  <h4 className="text-[9px] font-black uppercase tracking-[0.3em] text-axiom-gold/60 border-b border-axiom-gold/10 pb-4">Critical Omissions</h4>
                  {result.breakdown.missing.map(item => (
                    <div key={item.label} className="text-[11px] font-mono">
                      <div className="text-axiom-gold-soft mb-1">{item.label}</div>
                      <div className="text-[9px] text-slate-600 italic">Impact: {item.impact}</div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Assumptions & Coaching */}
              <section className="p-10 rounded-2xl bg-axiom-gold/5 border border-axiom-gold/10 grid grid-cols-1 md:grid-cols-2 gap-12">
                <div>
                  <h4 className="text-[10px] font-black uppercase tracking-[0.4em] text-axiom-gold mb-8">System Assumptions</h4>
                  <ul className="space-y-4">
                    {result.assumptions.map((a, i) => (
                      <li key={i} className="text-xs text-slate-400 font-mono flex gap-4">
                        <span className="text-axiom-gold">0{i+1}.</span> {a}
                      </li>
                    ))}
                  </ul>
                </div>
                {settings.includeCoaching && (
                  <div>
                    <h4 className="text-[10px] font-black uppercase tracking-[0.4em] text-axiom-gold mb-8">Teaching Layer</h4>
                    <p className="text-xs text-slate-500 font-serif leading-relaxed italic mb-6">
                      "By relying on implied seniority ({result.profile.seniority}), you cede control over the model's authoritative depth. 
                      Explicit seniority markers trigger distinct high-level reasoning paths that implicit context cannot reliably activate."
                    </p>
                    <div className="p-4 rounded-lg bg-axiom-obsidian/40 border border-white/5 text-[10px] text-slate-600 font-mono tracking-wider">
                      RECOVERY TIP: Explicitly define your 'Thinking Lenses' to avoid shallow synthesis.
                    </div>
                  </div>
                )}
              </section>

              {/* Rebuilt Prompt */}
              {settings.includeRebuilt && result.rebuilt && (
                <section>
                  <div className="flex items-center gap-4 mb-8">
                    <FiZap className="text-axiom-gold w-5 h-5" />
                    <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-300">Optimized Framework Rebuild</h3>
                  </div>
                  <div className="p-10 rounded-2xl bg-axiom-charcoal/80 border border-axiom-gold/20 font-mono text-xs text-axiom-gold-soft leading-relaxed whitespace-pre-wrap shadow-[inset_0_0_40px_rgba(0,0,0,0.5)]">
                    {result.rebuilt}
                  </div>
                </section>
              )}

            </motion.div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center opacity-20">
              <FiLayers className="w-16 h-16 mb-8 text-slate-500" />
              <h3 className="text-xs font-black uppercase tracking-[0.5em] text-slate-500">Decompiler Ready</h3>
              <p className="mt-4 text-[10px] font-mono uppercase tracking-[0.2em]">Inject raw prompt for structural extraction.</p>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};