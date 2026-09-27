"use client";

import { readableResult } from '@/lib/tracegrid/runtime/customer-view';
import { useState } from "react";
import { FormattedReportSections } from './FormattedReportSections';
import { RenderedToolResult } from './RenderedToolResult';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import type { SavedBriefing } from "@/lib/tracegrid/intelligence-types";

export function GeneratedBriefing({ briefing }: { briefing: SavedBriefing }) {
  const {registry}=useRuntimeRegistry();
  const cited=new Set([...briefing.result.findings,...(briefing.result.formattedReport?.sections??[])].flatMap(finding=>finding.evidenceIds));
  const evidenceRecords=registry.evidence.filter(item=>cited.has(item.id)).map(item=>({id:item.id,headline:registry.agents.find(agent=>agent.id===item.agentId)?.name??'Collected evidence',date:item.collectedAt,summary:readableResult(item.data)}));
  const [selectedId,setSelectedId]=useState('');
  const selectedEvidence=evidenceRecords.find(evidence=>evidence.id===selectedId);
  const report = briefing.result;
  return (
    <div className="relative min-h-[800px] rounded-xl bg-slate-900 p-8 text-slate-100 shadow-2xl md:p-12">
      <div className="mb-5 flex items-center justify-between gap-3 text-xs font-sans">
        <span className="font-semibold tracking-widest text-cyan-300">TRACEGRID INTELLIGENCE DRAFT</span>

      </div>
      <div className="mb-8 border-b-2 border-slate-700 pb-6">
        <h2 className="mb-3 font-serif text-3xl font-bold">{report.title}</h2>
        <p className="font-mono text-xs text-slate-400">Generated: {new Date(briefing.generatedAt).toLocaleString()} | TraceGrid intelligence</p>
        <p className="mt-2 text-xs text-slate-500">{briefing.modelLabel} · Cites {cited.size} recorded evidence items. Analyst review required.</p>
      </div>
      <div className="space-y-8 font-serif leading-relaxed">
        {report.formattedReport?<FormattedReportSections report={report.formattedReport} citation={id=><button key={id} onClick={()=>setSelectedId(id)} aria-label={`View generated evidence citation ${id}`} className="break-all rounded bg-violet-500/15 px-2 py-1 font-sans text-xs text-violet-300">{id}</button>}/>:<>
        <section>
          <h3 className="mb-3 text-xl font-bold text-slate-200">1. Executive Summary</h3>
          <p className="whitespace-pre-line">{report.summary}</p>
        </section>
        <section>
          <h3 className="mb-3 text-xl font-bold text-slate-200">2. Key Findings</h3>
          <ul className="list-disc space-y-4 pl-5">
            {report.findings.map((finding, index) => <li key={index}>
              {finding.claim}
              <span className="ml-2 font-sans text-xs text-slate-500">{finding.assessment}</span>
              {finding.evidenceIds.map(id => <button key={id} onClick={() => setSelectedId(id)} aria-label={`View generated evidence citation ${id}`} className="ml-1 inline-flex items-center justify-center rounded-sm bg-cyan-500/15 px-1.5 align-middle font-sans text-[10px] font-bold text-cyan-300 hover:bg-cyan-500/25">{id.toUpperCase()}</button>)}
            </li>)}
          </ul>
        </section>
        <section>
          <h3 className="mb-3 text-xl font-bold text-slate-200">3. Risk Assessment</h3>
          <p className="whitespace-pre-line border-l-4 border-amber-500 bg-slate-800/60 p-4">{report.riskAssessment}</p>
        </section>
        <section>
          <h3 className="mb-3 text-xl font-bold text-slate-200">4. Recommended Actions</h3>
          <ol className="list-decimal space-y-2 pl-5">{report.recommendedActions.map((action, index) => <li key={index}>{action}</li>)}</ol>
        </section>
        <section>
          <h3 className="mb-3 text-xl font-bold text-slate-200">5. Intelligence Gaps</h3>
          <ul className="list-disc space-y-2 pl-5">{report.gaps.map((gap, index) => <li key={index}>{gap}</li>)}</ul>
        </section>
        </>}
        {report.formattedReport&&report.gaps.length>0&&<section><h3 className="mb-3 text-lg font-bold text-amber-200">Recorded intelligence gaps</h3><ul className="list-disc space-y-2 pl-5">{report.gaps.map((gap,index)=><li key={index}>{gap}</li>)}</ul></section>}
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
