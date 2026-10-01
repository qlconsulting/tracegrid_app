import React, { useState, useEffect } from 'react';
import { FiCpu, FiTarget, FiBox, FiUsers, FiSearch, FiZap, FiCopy, FiCheck, FiGlobe, FiFileText, FiShield, FiBookOpen, FiLayers } from 'react-icons/fi';
import { motion, AnimatePresence } from 'framer-motion';
import { ForgeLoader } from './ui/ForgeLoader';
import { ReportLogo } from './ui/ReportLogo';

export const RightPanel = ({ state, isGenerated, isGenerating, mode, generatedOutputs, agentStepStatuses = [] }) => {
  const [activeTab, setActiveTab] = useState('master');
  const [copied, setCopied] = useState(false);

  const isAgentMode = mode === 'agent';

  useEffect(() => {
    setActiveTab(isAgentMode ? 'system' : 'master');
  }, [mode]);

  if (isGenerating) {
    return <ForgeLoader status={isAgentMode ? "Axiom Forge Forging Agent Architecture" : "Axiom Forge Synthesizing Prompt Structure"} intensity="high" />;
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
                  Axiom Forge Monitoring Framework Inputs...
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-10 relative z-10 custom-scrollbar">
          <div className="intelligence-conduit"></div>
          <div className="space-y-16">
            {isAgentMode ? (
              <>
                <AssemblyNode icon={<FiCpu />} title="Agent Identity Core" status={agentStepStatuses[0]}>
                  {state.identity?.role ? (
                    <div className="text-sm font-mono text-slate-300 shimmer-text">
                      {state.identity.seniority} {state.identity.role}
                    </div>
                  ) : <PlaceholderText text="Awaiting identity definition..." />}
                </AssemblyNode>

                <AssemblyNode icon={<FiTarget />} title="Mission Directive" status={agentStepStatuses[1]}>
                  {state.mission?.purpose ? (
                    <div className="text-sm font-mono text-slate-300 shimmer-text">
                      {state.mission.purpose.substring(0, 60)}...
                    </div>
                  ) : <PlaceholderText text="Awaiting mission calibration..." />}
                </AssemblyNode>

                <AssemblyNode icon={<FiLayers />} title="Capability Stack" status={agentStepStatuses[2]}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.capabilities?.core?.length > 0 ? `${state.capabilities.core.length} core capabilities defined` : 'Awaiting capability injection'}
                  </div>
                </AssemblyNode>

                <AssemblyNode icon={<FiCpu />} title="Reasoning Engine" status={agentStepStatuses[3]}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.reasoning?.style ? `Style: ${state.reasoning.style}` : 'Awaiting reasoning configuration'}
                  </div>
                </AssemblyNode>

                <AssemblyNode icon={<FiUsers />} title="Collaboration Model" status={agentStepStatuses[4]}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.collaboration?.workingMode ? `Mode: ${state.collaboration.workingMode}` : 'Awaiting collaboration protocol'}
                  </div>
                </AssemblyNode>

                <AssemblyNode icon={<FiShield />} title="Operational Doctrine" status={agentStepStatuses[5]}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {state.doctrine?.executionStyle ? `Execution: ${state.doctrine.executionStyle}` : 'Awaiting doctrine parameters'}
                  </div>
                </AssemblyNode>

                <AssemblyNode icon={<FiCheck />} title="Review Assembly" status={agentStepStatuses[6]}>
                  <div className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                    {agentStepStatuses[6] === 'current' ? 'Review your architecture before generation' : 'Awaiting completed architecture'}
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

  let outputs = {};
  let tabs = [];

  if (isAgentMode) {
    outputs = {
      system: generatedOutputs?.system || 'Agent system prompt generation failed.',
      doctrine: generatedOutputs?.doctrine || 'Agent doctrine generation failed.',
      spec: generatedOutputs?.spec || 'Agent specification generation failed.'
    };
    tabs = [
      { id: 'system', label: 'Agent System Prompt', icon: <FiCpu /> },
      { id: 'doctrine', label: 'Behavioral Doctrine', icon: <FiShield /> },
      { id: 'spec', label: 'Agent Specification', icon: <FiFileText /> }
    ];
  } else {
    outputs = {
      master: generatedOutputs?.master || 'Master prompt generation failed.',
      task: generatedOutputs?.task || 'Task prompt generation failed.',
      qc: generatedOutputs?.rubric || 'QC rubric generation failed.'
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
        <button
          onClick={handleCopy}
          className="mb-3 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest bg-axiom-gold/5 hover:bg-axiom-gold/15 text-axiom-gold py-2.5 px-5 rounded-md transition-all duration-500 border border-axiom-gold/20"
        >
          {copied ? <FiCheck className="text-green-400" /> : <FiCopy />}
          {copied ? 'Copied' : 'Copy Output'}
        </button>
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

const AssemblyNode = ({ icon, title, active, status, children }) => {
  const isCurrent = status === 'current';
  const isCompleted = status === 'completed';
  const highlighted = status ? isCurrent || isCompleted : active;
  const glowing = status ? isCurrent : active;

  return (
  <div className="relative pl-24 group" aria-current={isCurrent ? 'step' : undefined} data-step-status={status}>
    <div className={`absolute left-[41px] top-3 w-3 h-3 rounded-full border-2 transition-all duration-700 z-20 ${glowing ? 'bg-axiom-gold border-axiom-gold shadow-[0_0_15px_rgba(212,175,55,0.8)]' : isCompleted ? 'bg-axiom-gold/30 border-axiom-gold/50' : 'bg-slate-900 border-slate-800'}`}></div>
    <div className={`absolute left-0 top-0 w-14 h-14 rounded-xl border flex items-center justify-center transition-all duration-700 z-10 ${glowing ? 'bg-axiom-obsidian border-axiom-gold/30 text-axiom-gold shadow-[0_0_25px_rgba(212,175,55,0.15)]' : isCompleted ? 'bg-axiom-obsidian border-axiom-gold/30 text-axiom-gold' : 'bg-slate-900/50 border-slate-800/60 text-slate-700'}`}>
      <span className="w-6 h-6">{isCompleted ? <FiCheck /> : icon}</span>
    </div>
    <div className="pt-1.5">
      <h4 className={`text-[10px] font-black uppercase tracking-[0.3em] mb-2 transition-colors duration-700 ${highlighted ? 'text-axiom-gold' : 'text-slate-700'}`}>
        {title}
      </h4>
      {status && (
        <span className={`mb-2 block text-[9px] font-mono uppercase tracking-widest ${highlighted ? 'text-axiom-gold/70' : 'text-slate-600'}`}>
          {isCurrent ? 'Current step' : isCompleted ? 'Completed' : 'Upcoming'}
        </span>
      )}
      <div className="min-h-[24px]">
        {children}
      </div>
    </div>
  </div>
  );
};

const PlaceholderText = ({ text }) => <span className="text-slate-800 italic text-[10px] font-mono tracking-widest">{text || "Awaiting Parameter Injection..."}</span>;