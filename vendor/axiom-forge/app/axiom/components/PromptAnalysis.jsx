/* eslint-disable react/no-unescaped-entities */
import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { FiSearch, FiShield, FiBookOpen, FiZap, FiAlertCircle, FiCheckCircle, FiLayers, FiActivity } from 'react-icons/fi';
import { TextArea, Select, Toggle } from './ui/Forms';
import { SafetyWarning } from './ui/SafetyWarning';
import { ReportLogo } from './ui/ReportLogo';
import { analyzePrompt } from '../utils/analyzer';
import { callTeableAi } from '../utils/teableAi';

const MetricBar = ({ label, score, status }) => {
  const colors = {
    Strong: 'bg-axiom-gold shadow-[0_0_10px_#D4AF37]',
    Partial: 'bg-axiom-gold/40',
    Weak: 'bg-axiom-gold/10',
    Missing: 'bg-slate-900 border border-white/5'
  };

  return (
    <div className="mb-4 group">
      <div className="flex justify-between items-end mb-2">
        <span className="text-[9px] font-black uppercase tracking-widest text-slate-500 group-hover:text-axiom-gold transition-colors">{label}</span>
        <span className={`text-[8px] font-mono px-2 py-0.5 rounded ${status === 'Strong' ? 'text-axiom-gold bg-axiom-gold/10' : 'text-slate-600'}`}>
          {status}
        </span>
      </div>
      <div className="h-1 w-full bg-axiom-obsidian rounded-full overflow-hidden flex">
        <motion.div 
          initial={{ width: 0 }}
          animate={{ width: `${score}%` }}
          className={`h-full ${colors[status]}`}
        />
      </div>
    </div>
  );
};

export const PromptAnalysis = () => {
  const [promptText, setPromptText] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [report, setReport] = useState(null);
  const [settings, setSettings] = useState({
    depth: 'Standard',
    includeCoaching: true,
    includeRebuilt: true,
    reportStyle: 'Detailed Report'
  });

  const handleAnalyze = async () => {
    setIsAnalyzing(true);

    try {
      const results = await callTeableAi({
        action: 'analysis',
        promptText,
        settings
      });
      setReport(results);
    } catch (error) {
      console.error('Axiom Forge analysis failed:', error);
      toast.warning('Axiom Forge is temporarily unavailable. A local fallback was used.');
      setReport(analyzePrompt(promptText, settings));
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row h-full">
      {/* LEFT: Input & Controls */}
      <div className="w-full lg:w-[45%] flex flex-col border-r border-axiom-gold/5 bg-axiom-charcoal/20">
        <div className="flex-1 overflow-y-auto p-12 custom-scrollbar">
          <div className="mb-12">
            <span className="text-[10px] font-black text-axiom-gold/40 uppercase tracking-[0.5em] mb-4 block italic">Diagnostic Suite</span>
            <h2 className="text-4xl text-slate-100 font-serif mb-6 leading-tight">Prompt Diagnostics</h2>
            <div className="h-[1px] w-24 bg-gold-gradient opacity-30"></div>
          </div>

          <SafetyWarning variant="compact" />

          <div className="mt-8">
            <TextArea 
              label="Source Prompt for Evaluation" 
              placeholder="Paste your prompt draft here for framework assessment..."
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              blueprint
            />
          </div>

          <div className="grid grid-cols-2 gap-6 mt-10">
            <Select 
              label="Analysis Rigor" 
              options={['Standard', 'Deep Scan', 'Strict / Gov-Grade']} 
              value={settings.depth}
              onChange={(e) => setSettings({ ...settings, depth: e.target.value })}
            />
            <Select 
              label="Report Format" 
              options={['Executive Summary', 'Detailed Report', 'Training-Focused']} 
              value={settings.reportStyle}
              onChange={(e) => setSettings({ ...settings, reportStyle: e.target.value })}
            />
          </div>

          <div className="mt-8 space-y-2">
            <Toggle 
              label="Enable Coaching Layer" 
              checked={settings.includeCoaching}
              onChange={(val) => setSettings({ ...settings, includeCoaching: val })}
            />
            <Toggle 
              label="Generate Refined Rebuild" 
              checked={settings.includeRebuilt}
              onChange={(val) => setSettings({ ...settings, includeRebuilt: val })}
            />
          </div>
        </div>

        <div className="p-10 border-t border-axiom-gold/5 bg-axiom-obsidian/90">
          <button 
            onClick={handleAnalyze}
            disabled={!promptText || isAnalyzing}
            className="btn-forge-active w-full flex justify-center items-center gap-6 disabled:opacity-20 disabled:grayscale"
          >
            {isAnalyzing ? 'Axiom Forge Analyzing...' : 'Analyze with Axiom Forge'}
            <FiActivity className={isAnalyzing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* RIGHT: Results */}
      <div className="flex-1 p-12 overflow-y-auto custom-scrollbar relative bg-axiom-obsidian/40">
        <AnimatePresence mode="wait">
          {isAnalyzing ? (
            <motion.div 
              key="loader"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="h-full flex flex-col items-center justify-center text-center"
            >
              <div className="w-24 h-24 mb-10 relative">
                <div className="absolute inset-0 border-2 border-axiom-gold/20 rounded-full"></div>
                <div className="absolute inset-0 border-2 border-t-axiom-gold border-transparent rounded-full animate-spin"></div>
                <FiSearch className="absolute inset-0 m-auto text-axiom-gold w-8 h-8 animate-pulse" />
              </div>
              <h3 className="text-axiom-gold text-xs font-black uppercase tracking-[0.4em]">Scanning Structural Layers</h3>
              <p className="mt-4 text-[10px] font-mono text-slate-500 uppercase tracking-widest">Axiom Forge applying AxiomForge Framework v1.02</p>
            </motion.div>
          ) : report ? (
            <motion.div 
              key="report"
              initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
              className="space-y-12 pb-20"
            >
              <ReportLogo />
              {/* Summary Header */}
              <div className="p-10 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-64 h-64 bg-axiom-gold/5 blur-[100px] pointer-events-none"></div>
                <div className="flex items-center justify-between mb-8">
                  <div>
                    <span className="text-[10px] font-black text-axiom-gold uppercase tracking-[0.4em] mb-2 block">Readiness Assessment</span>
                    <h3 className="text-4xl text-slate-100 font-serif">{report.readiness}</h3>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-[0.4em] mb-2 block">Framework Score</span>
                    <div className="text-5xl font-mono text-axiom-gold">{report.totalScore}<span className="text-xl text-axiom-gold/30">/100</span></div>
                  </div>
                </div>
                <div className="h-[2px] w-full bg-white/5 rounded-full overflow-hidden">
                  <motion.div initial={{ width: 0 }} animate={{ width: `${report.totalScore}%` }} className="h-full bg-gold-gradient shadow-[0_0_15px_#D4AF37]" />
                </div>
              </div>

              {/* 16-Layer Breakdown */}
              <section>
                <div className="flex items-center gap-4 mb-8">
                  <FiLayers className="text-axiom-gold w-5 h-5" />
                  <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-300">Framework Layer Diagnostics</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-2">
                  {report.report.map(layer => (
                    <MetricBar key={layer.id} label={layer.name} score={layer.score} status={layer.status} />
                  ))}
                </div>
              </section>

              {/* Gaps Analysis */}
              <section className="p-10 rounded-2xl bg-axiom-obsidian border border-white/5">
                <div className="flex items-center gap-4 mb-8">
                  <FiAlertCircle className="text-axiom-gold-soft w-5 h-5" />
                  <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-300">Critical Structural Gaps</h3>
                </div>
                <div className="space-y-6">
                  {report.gaps.map(gap => (
                    <div key={gap.id} className="flex gap-6 items-start group">
                      <div className="w-1 h-12 bg-axiom-gold/10 group-hover:bg-axiom-gold/40 transition-colors" />
                      <div>
                        <h4 className="text-[10px] font-black uppercase tracking-widest text-axiom-gold-soft mb-2">{gap.name}</h4>
                        <p className="text-xs text-slate-500 font-mono leading-relaxed">{gap.feedback}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Coaching Layer */}
              {settings.includeCoaching && (
                <section className="p-10 rounded-2xl bg-axiom-gold/5 border border-axiom-gold/10">
                  <div className="flex items-center gap-4 mb-8">
                    <FiBookOpen className="text-axiom-gold w-5 h-5" />
                    <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-axiom-gold">Strategic Coaching Layer</h3>
                  </div>
                  <div className="prose prose-invert max-w-none">
                    <p className="text-sm text-slate-300 font-serif leading-relaxed italic">
                      "A prompt is not a request; it is a structural contract. By underdefining the {report.gaps[0]?.name || 'Output Contract'}, 
                      you yield control to the model's stochastic defaults. To achieve expert-grade results, you must explicitly constrain 
                      the thinking lenses and build in anti-generic safeguards."
                    </p>
                    <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-8">
                      <div className="p-6 rounded-xl bg-axiom-obsidian/40 border border-axiom-gold/5">
                        <h5 className="text-[9px] font-black uppercase tracking-widest text-axiom-gold mb-4">Precision Principle</h5>
                        <p className="text-[11px] text-slate-500 leading-relaxed font-mono">Move from 'write a summary' to 'synthesize these materials through a staff-level strategic lens, prioritizing feasibility bottlenecks over generic benefits.'</p>
                      </div>
                      <div className="p-6 rounded-xl bg-axiom-obsidian/40 border border-axiom-gold/5">
                        <h5 className="text-[9px] font-black uppercase tracking-widest text-axiom-gold mb-4">The Recipient Rule</h5>
                        <p className="text-[11px] text-slate-500 leading-relaxed font-mono">Explicitly stating 'Target: Executive Board' triggers formal logic gates in the model that 'Professional Tone' alone cannot activate.</p>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* Rebuilt Prompt */}
              {settings.includeRebuilt && report.rebuild && (
                <section>
                  <div className="flex items-center justify-between mb-8">
                    <div className="flex items-center gap-4">
                      <FiZap className="text-axiom-gold w-5 h-5" />
                      <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-300">Refined Prompt Rebuild</h3>
                    </div>
                    <button className="text-[9px] font-black uppercase tracking-widest text-axiom-gold-soft hover:text-axiom-gold transition-colors">Copy Rebuild</button>
                  </div>
                  <div className="p-10 rounded-2xl bg-axiom-charcoal/80 border border-axiom-gold/20 font-mono text-xs text-axiom-gold-soft leading-relaxed whitespace-pre-wrap shadow-[inset_0_0_40px_rgba(0,0,0,0.5)]">
                    {report.rebuild}
                  </div>
                </section>
              )}
            </motion.div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center opacity-20 group">
              <FiActivity className="w-16 h-16 mb-8 text-slate-500 group-hover:text-axiom-gold transition-all duration-1000 group-hover:scale-110" />
              <h3 className="text-xs font-black uppercase tracking-[0.5em] text-slate-500">Awaiting Intelligence Stream</h3>
              <p className="mt-4 text-[10px] font-mono uppercase tracking-[0.2em]">Diagnostic systems idle. Ready for prompt injection.</p>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};