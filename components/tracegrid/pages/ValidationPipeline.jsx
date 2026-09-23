'use client';

import React from 'react';
import {ValidationAssessments} from '@/components/tracegrid/EvidenceGovernance';
import { ExecutionRecords } from '@/components/tracegrid/ExecutionRecords';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import { PIPELINE_STEPS } from '@/components/tracegrid/data/emptyCollections';
import SignalValidationQueue from '@/components/tracegrid/components/validation/SignalValidationQueue';
import LiveSignalTriage from '@/components/tracegrid/components/validation/LiveSignalTriage';
import SignalDeduplicationQueue from '@/components/tracegrid/components/validation/SignalDeduplicationQueue';

const ValidationPipeline = () => {
  return (
    <div className="space-y-6">
      <header className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-2">Validation Pipeline</h1>
        <p className="text-slate-400 text-sm">Automated evidence verification and corroboration stages.</p>
      </header>

      <ExecutionRecords qa />
      <ValidationAssessments />
      <p className="text-xs text-slate-500">Collected evidence requires validation. Completion of a tool call does not establish factual accuracy.</p>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {PIPELINE_STEPS.map((step, i) => (
            <GlassPanel key={step.id} className={`p-4 flex items-center gap-4 ${step.status === 'active' ? 'border-cyan-500/50 bg-cyan-900/10' : ''}`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                step.status === 'completed' ? 'bg-green-500/20 text-green-400' :
                step.status === 'active' ? 'bg-cyan-500/20 text-cyan-400' : 'bg-slate-800 text-slate-500'
              }`}>
                {step.status === 'completed' ? <SafeIcon name="Check" size={16} /> :
                 step.status === 'active' ? <SafeIcon name="Loader" size={16} className="animate-spin" /> :
                 <span className="text-xs">{step.id}</span>}
              </div>

              <div className="flex-1">
                <div className="flex justify-between mb-1">
                  <h4 className={`text-sm font-medium ${step.status === 'pending' ? 'text-slate-500' : 'text-white'}`}>{step.name}</h4>
                  <span className="text-xs text-slate-500">{step.duration}</span>
                </div>
                {step.status === 'active' && (
                  <div className="w-full bg-slate-800 rounded-full h-1 mt-2">
                    <div className="bg-cyan-500 h-1 rounded-full transition-all duration-500" style={{ width: `${step.progress}%` }}></div>
                  </div>
                )}
              </div>

              <div className="w-32 hidden md:flex items-center gap-2 text-xs text-slate-500 border-l border-slate-700 pl-4">
                <SafeIcon name="Cpu" size={12} />
                <span className="truncate">{step.agent}</span>
              </div>
            </GlassPanel>
          ))}
        </div>

        <div className="space-y-6">
          <GlassPanel className="p-6">
            <h3 className="text-sm font-medium text-white mb-4">Current Processing Item</h3>
            <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 mb-4">
              <p className="text-sm text-slate-500">No validation task is currently processing.</p>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between text-xs"><span className="text-slate-400">Confidence Model</span><span className="text-slate-500">Not configured</span></div>
              <div className="flex justify-between text-xs"><span className="text-slate-400">Base Score</span><span className="text-slate-500">Not measured</span></div>
              <div className="flex justify-between text-xs"><span className="text-slate-400">Corroboration</span><span className="text-slate-500">Awaiting evidence</span></div>
            </div>
          </GlassPanel>

          <LiveSignalTriage />
          <SignalDeduplicationQueue />
          <SignalValidationQueue />
        </div>
      </div>
    </div>
  );
};

export default ValidationPipeline;
