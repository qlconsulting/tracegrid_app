"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, ListChecks, Sparkles } from "lucide-react";
import type { SavedPlan } from "@/lib/tracegrid/intelligence-types";
import { BUILT_IN_SKILLS } from '@/lib/tracegrid/skills';

export function GeneratedPlan({ plan }: { plan: SavedPlan }) {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="mb-2 text-2xl font-bold text-white">Information Collection Planner</h1>
          <p className="text-sm text-slate-400">Mission requirements and collection priorities prepared for operator review.</p>
        </div>
        <Link href="/mission" className="rounded-lg bg-cyan-600 px-4 py-2 text-sm text-white">Run with Mission Conductor <ArrowRight className="ml-1 inline" size={14} /></Link>
      </header>
      <p className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-4 text-sm text-amber-200">Plan only · This document is not a mission result. Start execution in Mission Conductor to see agent specifications, live collection and reviewed intelligence.</p>
      <div className="grid items-start gap-6 lg:grid-cols-4">
        <aside className="space-y-4 lg:col-span-1">
          <div className="glass-panel rounded-xl p-5">
            <h2 className="mb-2 font-semibold text-white">{plan.mission.name}</h2>
            <p className="mb-4 text-xs leading-5 text-slate-400">{plan.mission.description}</p>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-slate-300"><span>Collection Phase</span><span className="text-cyan-400">Plan ready</span></div>
              <div className="flex justify-between text-slate-300"><span>Requirements</span><span className="text-white">{plan.result.requirements.length} defined</span></div>
              <div className="flex justify-between text-slate-300"><span>Priority</span><span className="text-white">{plan.mission.priority??'Not set'}</span></div>
              <div className="flex justify-between text-slate-300"><span>Confidence target</span><span className="text-white">{plan.mission.confidence===null?'Not set':`${plan.mission.confidence}%`}</span></div>
            </div>
            <div className="mt-5 border-t border-slate-800 pt-4 text-xs text-slate-500">The Conductor selects agents and connected tools for each mission. Fixed per-agent tool setup is not required.</div>
          </div>
          <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium text-cyan-300"><Sparkles size={14} /> TraceGrid intelligence</div>
            <p className="text-xs text-slate-400">Mission Conductor</p>
            <p className="mt-1 text-xs text-slate-500">{new Date(plan.generatedAt).toLocaleString()}</p>
          </div>
          <Link href="/mission" className="block text-sm text-cyan-400 hover:text-cyan-300">Edit mission parameters <ArrowRight className="ml-1 inline" size={14} /></Link>
        </aside>
        <div className="space-y-6 lg:col-span-3">
          <div className="glass-panel rounded-xl p-6">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-medium text-white"><ListChecks size={19} className="text-cyan-400" /> Collection Strategy</h2>
            <p className="whitespace-pre-line text-sm leading-6 text-slate-300">{plan.result.overview}</p>
          </div>
          <div className="glass-panel rounded-xl p-6">
            <h2 className="mb-5 text-lg font-medium text-white">Information Requirements</h2>
            <div className="space-y-4">
              {plan.result.requirements.map((requirement, index) => (
                <div key={`${requirement.id}-${index}`} className="rounded-lg border border-slate-800 bg-slate-950/40 p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs text-cyan-400">{requirement.id}</span>
                    <span className="text-xs text-purple-300">Suggested agent: {requirement.suggestedAgent}</span>
                  </div>
                  <h3 className="text-sm font-medium leading-6 text-white">{requirement.objective}</h3>
                  {Boolean(requirement.suggestedSkills?.length) && <p className="mt-2 text-xs text-purple-300">Assigned skills: {requirement.suggestedSkills!.map(id => BUILT_IN_SKILLS.find(skill => skill.id === id)?.name).join(', ')}</p>}
                  <div className="my-3 flex flex-wrap gap-2">{requirement.sourceTypes.map((source, sourceIndex) => <span key={sourceIndex} className="rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-400">{source}</span>)}</div>
                  <p className="text-xs leading-5 text-slate-400"><CheckCircle2 size={13} className="mr-1 inline text-green-400" /> Completion gate: {requirement.completionCriteria}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="glass-panel rounded-xl p-5">
              <h2 className="mb-4 font-medium text-white">Collection Phases</h2>
              <ol className="list-decimal space-y-3 pl-5 text-sm leading-6 text-slate-300">{plan.result.phases.map((phase, index) => <li key={index}>{phase}</li>)}</ol>
            </div>
            <div className="glass-panel rounded-xl p-5">
              <h2 className="mb-4 font-medium text-white">Source Gaps & Dependencies</h2>
              <ul className="list-disc space-y-3 pl-5 text-sm leading-6 text-slate-400">{plan.result.gaps.map((gap, index) => <li key={index}>{gap}</li>)}</ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
