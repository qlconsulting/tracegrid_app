'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { requestIntelligence, useWorkspace } from '@/components/tracegrid/WorkspaceProvider';
import { missionSchema } from '@/lib/tracegrid/intelligence-types';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import { MissionSkills } from '@/components/tracegrid/MissionSkills';

const MissionIntake = () => {
  const router = useRouter();
  const { workspace, updateDraft, saveDraft, savePlan, ready, saving } = useWorkspace();
  const mission = workspace.draft;
  const confidence = mission.confidence;
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const updateField = (key, value) => updateDraft({ ...mission, [key]: value });

  const initializeCollection = async (event) => {
    event.preventDefault();
    if (isGenerating || !ready) return;
    const parsed = missionSchema.safeParse(mission);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setError('');
    setIsGenerating(true);
    try {
      const plan = await requestIntelligence('plan', parsed.data);
      await savePlan(plan);
      toast.success('Collection plan generated with Teable credits.');
      router.push('/planner');
    } catch (failure) {
      setError(failure.name === 'TimeoutError' ? 'Generation took too long. Please try again.' : failure.message);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <header className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-2">Initialize Mission</h1>
        <p className="text-slate-400 text-sm">Configure parameters for agent-driven intelligence collection.</p>
      </header>

      <GlassPanel className="p-8">
        <form className="space-y-8" onSubmit={initializeCollection}>
          {error && <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4 md:col-span-2">
              <label className="block text-sm font-medium text-slate-300">Mission Name</label>
              <input type="text" aria-label="Mission Name" maxLength={160} value={mission.name} onChange={(event) => updateField('name', event.target.value)} className="w-full bg-slate-900/50 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-hidden focus:border-cyan-500 transition-colors" placeholder="Enter a mission name" />
            </div>

            <div className="space-y-4 md:col-span-2">
              <label className="block text-sm font-medium text-slate-300">Mission Description</label>
              <textarea aria-label="Mission Description" maxLength={6000} value={mission.description} onChange={(event) => updateField('description', event.target.value)} className="w-full h-32 bg-slate-900/50 border border-slate-700 rounded-lg px-4 py-3 text-white focus:outline-hidden focus:border-cyan-500 transition-colors" placeholder="Define objective boundaries and specific intelligence requirements..." />
            </div>

            <div className="space-y-4">
              <label className="block text-sm font-medium text-slate-300">Priority Level</label>
              <select aria-label="Priority Level" value={mission.priority} onChange={(event) => updateField('priority', event.target.value)} className="w-full bg-slate-900/50 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-hidden focus:border-cyan-500 appearance-none">
                <option>Low</option>
                <option>Medium</option>
                <option>High</option>
                <option>Critical</option>
              </select>
            </div>

            <div className="space-y-4">
              <label className="block text-sm font-medium text-slate-300">Time Window</label>
              <div className="flex gap-2">
                <input type="date" aria-label="Start date" value={mission.startDate} onChange={(event) => updateField('startDate', event.target.value)} className="w-full bg-slate-900/50 border border-slate-700 rounded-lg px-3 py-2.5 text-slate-300 focus:outline-hidden focus:border-cyan-500" />
                <span className="flex items-center text-slate-500">to</span>
                <input type="date" aria-label="End date" value={mission.endDate} min={mission.startDate || undefined} onChange={(event) => updateField('endDate', event.target.value)} className="w-full bg-slate-900/50 border border-slate-700 rounded-lg px-3 py-2.5 text-slate-300 focus:outline-hidden focus:border-cyan-500" />
              </div>
            </div>

            <div className="space-y-4 md:col-span-2">
              <label className="block text-sm font-medium text-slate-300">Collection Focus</label>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {['News', 'Social Media', 'Government', 'Corporate', 'Academic', 'Dark Web', 'Documents', 'Images'].map(type => (
                  <label key={type} className="flex items-center gap-2 p-3 rounded-lg border border-slate-700/50 bg-slate-800/30 cursor-pointer hover:bg-slate-800/80 transition-colors">
                    <input type="checkbox" checked={mission.focus.includes(type)} onChange={(event) => updateField('focus', event.target.checked ? [...mission.focus, type] : mission.focus.filter((item) => item !== type))} className="rounded-sm border-slate-600 text-cyan-500 focus:ring-cyan-500/50 bg-slate-900" />
                    <span className="text-sm text-slate-300">{type}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-4 md:col-span-2">
              <label className="flex items-center justify-between text-sm font-medium text-slate-300">
                Required Confidence Threshold
                <span className="text-cyan-400 font-bold">{confidence}%</span>
              </label>
              <input
                type="range" min="50" max="100"
                aria-label="Required Confidence Threshold"
                value={confidence} onChange={(event) => updateField('confidence', Number(event.target.value))}
                className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
              />
              <div className="flex justify-between text-xs text-slate-500">
                <span>Broader Net (50%)</span>
                <span>High Certainty (100%)</span>
              </div>
            </div>
          </div>

          <MissionSkills value={mission.skillAssignments} onChange={value => updateField('skillAssignments', value)} disabled={!ready || isGenerating || saving} />

          <div className="pt-6 border-t border-slate-700/50 flex flex-wrap items-center justify-end gap-4">
            <p className="mr-auto max-w-xs text-xs text-slate-500">AI planning uses Teable credits. Collection requires connected sources and operator review.</p>
            <button type="button" disabled={!ready || saving || isGenerating} onClick={async () => { try { await saveDraft(); toast.success('Draft saved to TraceGrid.'); } catch (failure) { setError(failure.message); } }} className="px-6 py-2.5 rounded-lg font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors">
              Save Draft
            </button>
            <button type="submit" disabled={isGenerating || saving || !ready} className="px-6 py-2.5 rounded-lg font-medium bg-cyan-600 hover:bg-cyan-500 text-white shadow-[0_0_15px_rgba(139,92,246,0.3)] transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-wait">
              <SafeIcon name={isGenerating ? 'Loader' : 'Play'} size={16} className={isGenerating ? 'animate-spin' : ''} />
              {isGenerating ? 'Planning with Teable AI…' : 'Initialize Collection'}
            </button>
          </div>
        </form>
      </GlassPanel>
    </div>
  );
};

export default MissionIntake;
