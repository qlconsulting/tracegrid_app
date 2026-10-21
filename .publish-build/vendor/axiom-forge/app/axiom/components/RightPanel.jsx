import React, { useState, useEffect } from 'react';
import { generatePrompts } from '../utils/engine';
import { FiCpu, FiTarget, FiBox, FiUsers, FiSearch, FiZap, FiCopy, FiCheck, FiGlobe, FiFileText, FiShield, FiBookOpen, FiLayers } from 'react-icons/fi';
import { motion, AnimatePresence } from 'framer-motion';
import { ForgeLoader } from './ui/ForgeLoader';
import { ReportLogo } from './ui/ReportLogo';

export const RightPanel = ({ state, isGenerated, isGenerating, mode, currentStep = 1, currentPhase = 'Agent Identity', completedAgentStep = 0, generatedOutputs = null, onAcceptSpecifications = null, acceptingSpecifications = false }) => {
  const [activeTab, setActiveTab] = useState('master');
  const [copied, setCopied] = useState(false);

  const isAgentMode = mode === 'agent';

  useEffect(() => {
    setActiveTab(isAgentMode ? 'system' : 'master');
  }, [mode]);

  if (isGenerating) {
    return <ForgeLoader status={isAgentMode ? "Forging Agent Architecture" : "Synthesizing Prompt Structure"} intensity="high" />;
  }

  if (!isGenerated) {
    return (
      <div className="h-full flex flex-col foundry-panel overflow-hidden">
        <div className="absolute inset-0 bg-forge-grid opacity-20 pointer-events-none"></div>
        <div className="absolute inset-0 bg-blueprint opacity-[0.03] pointer-events-none"></div>
        <div className="absolute top-1/4 -right-32 w-96 h-96 bg-axiom-gold/5 blur-[120px] rounded-full energy-pulse"></div>

        <div className="p-8 border-b border-surface-border flex items-center justify-between z-10 bg-axiom-charcoal/20 backdrop-blur-sm">
          <div className="flex items-center gap-5">
            <div className="w-12 h-12 rounded-lg bg-axiom-obsidian border border-axiom-gold/20 flex items-center justify-center text-axiom-gold shadow-[0_0_20px_rgba(212,175,55,0.1)] group">
              {isAgentMode ? <FiCpu className="w-6 h-6 animate-pulse" /> : <FiFileText className="w-6 h-6 animate-pulse" />}
            </div>
            <div>
              <h3 className="text-xs font-black uppercase tracking-[0.3em] text-slate-200">
                {isAgentMode ? 'Agent Architecture Assembly' : 'Prompt Assembly'}
              </h3>
              <div className="flex items-center gap-2 mt-1">
                <div className="flex gap-1">
                  {[1, 2, 3].map(i => <div key={i} className="w-1 h-1 rounded-full bg-axiom-gold/40 animate-bounce" style={{ animationDelay: `${i * 0.2}s` }}></div>)}
                </div>
                <span className="text-[9px] text-slate-500 font-mono uppercase tracking-widest italic">
                  {isAgentMode ? `Phase ${String(currentStep).padStart(2, '0')} · ${currentPhase} · ${completedAgentStep}/6 complete` : 'Monitoring Framework Inputs...'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-10 relative z-10 custom-scrollbar">
          <div className="intelligence-conduit"></div>
          <div className="space-y-16" role={isAgentMode ? 'list' : undefined} aria-label={isAgentMode ? 'Agent assembly progress' : undefined}>
            {isAgentMode ? (
              <>
                <AssemblyNode icon={<FiCpu />} title="Agent Identity Core" step={1} current={currentStep === 1} active={completedAgentStep >= 1}>
                  {state.identity?.role ? (
                    <div className="text-sm font-mono text-slate-300 shimmer-text">
                      {state.identity.seniority} {state.identity.role}
                    </div>
                  ) : <PlaceholderText text="Awaiting identity definition..." />}
                </AssemblyNode>

                <AssemblyNode icon={<FiTarget />} title="Mission Directive" step={2} current={currentStep === 2} active={completedAgentStep >= 2}>
                  {state.mission?.purpose ? (
                    <div className="text-sm font-mono text-slate-300 shimmer-text">
                      {state.mission.purpose.substring(0, 60)}...
                    </div>
                  ) : <PlaceholderText text="Awaiting mission calibration..." />}
                </AssemblyNode>

                <AssemblyNode icon={<FiLayers />} title="Capability Stack" step={3} current={currentStep === 3} active={completedAgentStep >= 3}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.capabilities?.core?.length > 0 ? `${state.capabilities.core.length} core capabilities defined` : 'Awaiting capability injection'}
                  </div>
                </AssemblyNode>

                <AssemblyNode icon={<FiCpu />} title="Reasoning Engine" step={4} current={currentStep === 4} active={completedAgentStep >= 4}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.reasoning?.style ? `Style: ${state.reasoning.style}` : 'Awaiting reasoning configuration'}
                  </div>
                </AssemblyNode>

                <AssemblyNode icon={<FiUsers />} title="Collaboration Model" step={5} current={currentStep === 5} active={completedAgentStep >= 5}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.collaboration?.workingMode ? `Mode: ${state.collaboration.workingMode}` : 'Awaiting collaboration protocol'}
                  </div>
                </AssemblyNode>

                <AssemblyNode icon={<FiShield />} title="Operational Doctrine" step={6} current={currentStep === 6} active={completedAgentStep >= 6}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.doctrine?.executionStyle ? `Execution: ${state.doctrine.executionStyle}` : 'Awaiting doctrine parameters'}
                  </div>
                </AssemblyNode>
              </>
            ) : (
              <>
                <AssemblyNode icon={<FiTarget />} title="Foundational Intent" active={!!state.intent?.objective}>
                  {state.intent?.objective ? (
                    <div className="text-sm font-mono text-slate-300 shimmer-text">
                      {state.intent.objective.substring(0, 60)}...
                    </div>
                  ) : <PlaceholderText text="Awaiting objective definition..." />}
                </AssemblyNode>

                <AssemblyNode icon={<FiUsers />} title="Execution Persona" active={!!state.persona?.perspective}>
                  {state.persona?.perspective ? (
                    <div className="text-sm font-mono text-slate-300 shimmer-text">
                      {state.persona.expertise} {state.persona.perspective}
                    </div>
                  ) : <PlaceholderText text="Awaiting persona calibration..." />}
                </AssemblyNode>

                <AssemblyNode icon={<FiBox />} title="Context & Scope" active={!!state.scope?.scenario}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.scope?.scenario ? 'Boundaries defined' : 'Awaiting scope injection'}
                  </div>
                </AssemblyNode>

                <AssemblyNode icon={<FiUsers />} title="Recipient Logic" active={!!state.recipient?.type}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.recipient?.type ? `Optimized for ${state.recipient.type}` : 'Awaiting recipient targeting'}
                  </div>
                </AssemblyNode>

                <AssemblyNode icon={<FiBookOpen />} title="Knowledge Base" active={!!state.sources?.materials}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.sources?.materials ? 'Source materials integrated' : 'Standard knowledge base'}
                  </div>
                </AssemblyNode>

                <AssemblyNode icon={<FiSearch />} title="Research Protocol" active={state.research?.enabled}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.research?.enabled ? `Rigor: ${state.research.rigor}` : 'Standard validation'}
                  </div>
                </AssemblyNode>

                <AssemblyNode icon={<FiZap />} title="Style & Constraints" active={!!state.style?.tone}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.style?.tone || 'Default communication style'}
                  </div>
                </AssemblyNode>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Generate outputs based on mode using centralized engine
  let outputs = {};
  let tabs = [];

  if (isAgentMode) {
    const compiledAgentOutputs = generatePrompts(state, 'agent');
    const agentOutputs = generatedOutputs?.system ? generatedOutputs : compiledAgentOutputs;
    outputs = {
      system: agentOutputs.system || 'Agent system prompt generation failed.',
      doctrine: agentOutputs.doctrine || 'Agent doctrine generation failed.',
      spec: agentOutputs.spec || 'Agent specification generation failed.'
    };
    tabs = [
      { id: 'system', label: 'Agent System Prompt', icon: <FiCpu /> },
      { id: 'doctrine', label: 'Behavioral Doctrine', icon: <FiShield /> },
      { id: 'spec', label: 'Agent Specification', icon: <FiFileText /> }
    ];
  } else {
    const promptOutputs = generatePrompts(state, 'prompt');
    outputs = {
      master: promptOutputs.master || 'Master prompt generation failed.',
      task: promptOutputs.task || 'Task prompt generation failed.',
      qc: promptOutputs.rubric || 'QC rubric generation failed.'
    };
    tabs = [
      { id: 'master', label: 'Master Prompt', icon: <FiCpu /> },
      { id: 'task', label: 'Task Prompt', icon: <FiTarget /> },
      { id: 'qc', label: 'QC Rubric', icon: <FiCheck /> }
    ];
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(outputs[activeTab]);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="h-full flex flex-col foundry-panel overflow-hidden">
      <div className="flex items-center justify-between border-b border-surface-border bg-axiom-charcoal/90 px-6 pt-6 z-10">
        <div className="flex space-x-1">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-3 px-8 py-4 text-[10px] font-black uppercase tracking-[0.25em] rounded-t-lg transition-all duration-500 ${activeTab === tab.id ? 'bg-axiom-obsidian text-axiom-gold border-t border-l border-r border-surface-border shadow-[0_-10px_30px_rgba(212,175,55,0.08)]' : 'text-slate-600 hover:text-slate-300'}`}
            >
              <span className={activeTab === tab.id ? 'text-axiom-gold' : 'text-slate-600'}>{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </div>
        <div className="mb-3 flex items-center gap-3">
        {onAcceptSpecifications && isAgentMode && (
          <button
            type="button"
            onClick={onAcceptSpecifications}
            disabled={acceptingSpecifications}
            className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest bg-axiom-gold text-axiom-obsidian py-2.5 px-5 rounded-md transition-all duration-500 disabled:opacity-50"
          >
            Accept Agent Specifications
          </button>
        )}
        <button
          onClick={handleCopy}
          className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest bg-axiom-gold/5 hover:bg-axiom-gold/15 text-axiom-gold py-2.5 px-5 rounded-md transition-all duration-500 border border-axiom-gold/20"
        >
          {copied ? <FiCheck className="text-green-400" /> : <FiCopy />}
          {copied ? 'Copied' : 'Copy Output'}
        </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-10 bg-axiom-obsidian/60 custom-scrollbar relative font-mono text-sm leading-relaxed group">
        <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-axiom-gold/5 rounded-full blur-[150px] pointer-events-none"></div>
        <div className="absolute inset-0 bg-scan opacity-0 group-hover:opacity-[0.03] pointer-events-none animation-scan"></div>
        <ReportLogo />
        <div className="text-slate-300 whitespace-pre-wrap relative z-10">
          {outputs[activeTab]}
        </div>
      </div>
    </div>
  );
};

const AssemblyNode = ({ icon, title, active, step, current, children }) => (
  <div className="relative pl-24 group" role={step ? 'listitem' : undefined} data-assembly-step={step} data-complete={step ? active : undefined} aria-current={current ? 'step' : undefined} aria-label={step ? `${title}: ${active ? 'Completed' : 'Not completed'}` : undefined}>
    <div className={`absolute left-[41px] top-3 w-3 h-3 rounded-full border-2 transition-all duration-700 z-20 ${active ? 'bg-axiom-gold border-axiom-gold shadow-[0_0_15px_rgba(212,175,55,0.8)]' : 'bg-slate-900 border-slate-800'}`}></div>
    <div className={`absolute left-0 top-0 w-14 h-14 rounded-xl border flex items-center justify-center transition-all duration-700 z-10 ${active ? 'bg-axiom-obsidian border-axiom-gold/30 text-axiom-gold shadow-[0_0_25px_rgba(212,175,55,0.15)]' : 'bg-slate-900/50 border-slate-800/60 text-slate-700'}`}>
      <span className="w-6 h-6">{icon}</span>
    </div>
    <div className="pt-1.5">
      <h4 className={`text-[10px] font-black uppercase tracking-[0.3em] mb-2 transition-colors duration-700 ${active ? 'text-axiom-gold' : 'text-slate-700'}`}>
        {title}
        {current && <span className="ml-2 text-[9px] font-normal tracking-normal text-slate-400">Current phase</span>}
      </h4>
      <div className="min-h-[24px]">
        {children}
      </div>
    </div>
  </div>
);

const PlaceholderText = ({ text }) => <span className="text-slate-800 italic text-[10px] font-mono tracking-widest">{text || "Awaiting Parameter Injection..."}</span>;