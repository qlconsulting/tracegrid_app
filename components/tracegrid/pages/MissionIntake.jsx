'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { requestIntelligence, useWorkspace } from '@/components/tracegrid/WorkspaceProvider';
import { missionSchema } from '@/lib/tracegrid/intelligence-types';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import { MissionSkills } from '@/components/tracegrid/MissionSkills';
import { MissionConsole, missionCommand } from '@/components/tracegrid/MissionConsole';
import { defaultMissionFeatures } from '@/lib/tracegrid/conductor/local-input';
import { featureIds } from '@/lib/tracegrid/conductor/contracts';

const MissionIntake = () => {
  const router = useRouter();
  const { workspace, updateDraft, saveDraft, savePlan, ready, saving } = useWorkspace();
  const mission = workspace.draft;
  const confidence = mission.confidence;
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [runId, setRunId] = useState('');
  const [autoStart, setAutoStart] = useState(false);
  const [history, setHistory] = useState([]);
  const [preflight, setPreflight] = useState(null);
  useEffect(() => { setRunId(new URL(window.location.href).searchParams.get('run') || ''); }, []);
  useEffect(() => {
    if (runId) return;
    let cancelled = false;
    fetch('/api/missions', { cache: 'no-store' }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error?.message || 'Saved missions could not be loaded.'); if (!cancelled) { setHistory(data.missions); setPreflight(data.capabilities); } }).catch(failure => { if (!cancelled) setError(failure.message); });
    return () => { cancelled = true; };
  }, [runId]);
  const openRun = (id, start = false) => { setAutoStart(start); setRunId(id); window.history.replaceState(null, '', id ? `/mission?run=${encodeURIComponent(id)}` : '/mission'); };
  const updateField = (key, value) => updateDraft({ ...mission, [key]: value });

  const initializeCollection = async (event, planOnly = false) => {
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
      if (planOnly) {
        const plan = await requestIntelligence('plan', parsed.data);
        await savePlan(plan);
        toast.success('Plan ready. Collection has not started.');
        router.push('/planner');
      } else {
        const started = await missionCommand({ action: 'start', requestId: crypto.randomUUID(), mission: parsed.data });
        openRun(started.run.id, true);
      }
    } catch (failure) {
      setError(failure.name === 'TimeoutError' ? 'The response timed out. Check saved missions before starting again; an operation may already have been accepted.' : failure.message);
    } finally {
      setIsGenerating(false);
    }
  };

  if (runId) return <MissionConsole key={runId} runId={runId} autoStart={autoStart} onClose={() => openRun('')} />;

  return (
    <div className="max-w-4xl mx-auto">
      <header className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-2">Mission Conductor</h1>
        <p className="text-slate-400 text-sm">Run a mission directly in TraceGrid. The Conductor selects agents and tools, applies individual AxiomForge specifications, and returns reviewed intelligence.</p>
      </header>

      {history.length > 0 && <section className="mb-6 rounded-xl border border-slate-800 p-5"><h2 className="mb-3 font-medium text-white">Saved missions</h2><div className="space-y-2">{history.map(run => <button key={run.id} type="button" onClick={() => openRun(run.id)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 p-3 text-left"><span className="text-sm text-slate-200">{run.name}</span><span className="text-xs text-slate-400">{run.status} · {new Date(run.updatedAt).toLocaleString()}</span></button>)}</div></section>}
      {preflight?.blockers?.length > 0 && <div role="status" className="mb-5 rounded-lg border border-amber-500/30 p-4 text-sm text-amber-200">{preflight.blockers.map((blocker, index) => <p key={index}>{blocker}</p>)}</div>}
      <GlassPanel className="p-8">
        <form className="space-y-8" onSubmit={event => initializeCollection(event)}>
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

          <div className="space-y-5">
            <label className="block text-sm text-slate-300">Time zone<input aria-label="Mission time zone" value={mission.timeZone || 'America/Los_Angeles'} onChange={event => updateField('timeZone', event.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900/50 px-4 py-2.5 text-white" /><span className="mt-1 block text-xs text-slate-500">Calendar dates use this time zone, including daylight saving time.</span></label>
            <fieldset><legend className="mb-3 text-sm font-medium text-slate-300">Requested intelligence outputs</legend><div className="grid grid-cols-2 gap-3 md:grid-cols-3">{featureIds.filter(id => id !== 'export').map(id => <label key={id} className="flex items-center gap-2 rounded-lg border border-slate-700/50 p-3 text-sm capitalize text-slate-300"><input type="checkbox" checked={Boolean((mission.features || defaultMissionFeatures)[id])} onChange={event => updateField('features', { ...(mission.features || defaultMissionFeatures), [id]: event.target.checked })} />{id}</label>)}</div></fieldset>
            <label className="block text-sm text-slate-300">Supporting material <span className="text-slate-500">(optional)</span><textarea aria-label="Supporting material" value={mission.supportingMaterial || ''} onChange={event => updateField('supportingMaterial', event.target.value)} maxLength={60000} rows={4} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900/50 px-4 py-3 text-white" placeholder="Source text or context for the agents. Supporting material is not a substitute for collected evidence." /></label>
          </div>

          <MissionSkills value={mission.skillAssignments} onChange={value => updateField('skillAssignments', value)} disabled={!ready || isGenerating || saving} />

          <div className="pt-6 border-t border-slate-700/50 flex flex-wrap items-center justify-end gap-4">
            <p className="mr-auto max-w-xs text-xs text-slate-500">Analysis and agent specifications use Teable credits. Tools are assigned per mission. Tasks with write or unknown effects pause for exact approval.</p>
            <button type="button" disabled={!ready || saving || isGenerating} onClick={async () => { try { await saveDraft(); toast.success('Draft saved to TraceGrid.'); } catch (failure) { setError(failure.message); } }} className="px-6 py-2.5 rounded-lg font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors">
              Save Draft
            </button>
            <button type="button" disabled={isGenerating || saving || !ready} onClick={event => initializeCollection(event, true)} className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-300 disabled:opacity-50">Generate plan only</button>
            <button type="submit" disabled={isGenerating || saving || !ready} className="px-6 py-2.5 rounded-lg font-medium bg-cyan-600 hover:bg-cyan-500 text-white shadow-[0_0_15px_rgba(139,92,246,0.3)] transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-wait">
              <SafeIcon name={isGenerating ? 'Loader' : 'Play'} size={16} className={isGenerating ? 'animate-spin' : ''} />
              {isGenerating ? 'Preparing mission…' : 'Run mission'}
            </button>
          </div>
        </form>
      </GlassPanel>
    </div>
  );
};

export default MissionIntake;
