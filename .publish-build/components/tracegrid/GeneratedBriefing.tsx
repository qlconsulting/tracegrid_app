"use client";

import { readableResult } from '@/lib/tracegrid/runtime/customer-view';
import { useState } from "react";
import { ReportDocument } from './ReportDocument';
import { RenderedToolResult } from './RenderedToolResult';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import type { SavedBriefing } from "@/lib/tracegrid/intelligence-types";

export function GeneratedBriefing({ briefing }: { briefing: SavedBriefing }) {
  const {registry}=useRuntimeRegistry();
  const cited=new Set([...briefing.result.findings,...(briefing.result.formattedReport?.sections??[])].flatMap(finding=>finding.evidenceIds).concat((briefing.result.formattedReport?.sections??[]).flatMap(section=>(section.visuals??[]).flatMap(visual=>[...(visual.evidenceIds??[]),...(visual.evidenceId?[visual.evidenceId]:[])]))));
  const evidenceRecords=registry.evidence.filter(item=>cited.has(item.id)).map(item=>({id:item.id,headline:registry.agents.find(agent=>agent.id===item.agentId)?.name??'Collected evidence',date:item.collectedAt,summary:readableResult(item.data)}));
  const [selectedId,setSelectedId]=useState('');
  const selectedEvidence=evidenceRecords.find(evidence=>evidence.id===selectedId);
  return (
    <div className="relative min-h-[800px] rounded-xl bg-slate-900 p-8 text-slate-100 shadow-2xl md:p-12">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 text-xs font-sans">
        <span className="font-semibold tracking-widest text-cyan-300">TRACEGRID INTELLIGENCE DRAFT</span>
        <span className="text-slate-500">{briefing.modelLabel} · Generated {new Date(briefing.generatedAt).toLocaleString()} · Cites {cited.size} recorded evidence items. Analyst review required.</span>
      </div>
      <ReportDocument source={{ workspace: true }} revisionKey={briefing.generatedAt} />
      <div className="mt-8 space-y-8 font-serif leading-relaxed">
        <section className="border-t border-slate-700 pt-6">
          <h3 className="mb-3 text-xl font-bold text-slate-200">Evidence Citations</h3>
          <div className="grid gap-3">
            {evidenceRecords.map(evidence => <button key={evidence.id} onClick={() => setSelectedId(evidence.id)} className={`w-full rounded-lg border p-4 text-left transition-colors ${selectedId === evidence.id ? 'border-cyan-400 bg-cyan-500/10' : 'border-slate-700 bg-slate-800/60 hover:bg-slate-800'}`}>
              <span className="font-mono text-xs font-bold text-cyan-300">{evidence.id.toUpperCase()}</span>
              <span className="ml-3 font-bold text-slate-200">{evidence.headline}</span>
            </button>)}
          </div>
          {selectedEvidence && <div className="mt-4 rounded-xl border border-slate-700 bg-slate-900 p-4">
            <p className="mb-2 font-mono text-xs text-cyan-400">{selectedEvidence.headline} · {selectedEvidence.date}</p>
            <RenderedToolResult value={registry.evidence.find(item => item.id === selectedEvidence.id)?.data} />
          </div>}
        </section>
      </div>
    </div>
  );
}
