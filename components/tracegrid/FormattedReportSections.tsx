'use client';
import type { ReactNode } from 'react';
import { deliverableLabel, type FormattedReport } from '@/lib/tracegrid/deliverables';
export function FormattedReportSections({report,citation}:{report:FormattedReport;citation:(id:string)=>ReactNode}) {
 const points=report.format==='Talking Points'||report.format==='Briefing';
 return <div aria-label={`${deliverableLabel(report.format)} report`} className="space-y-7">
  <p className="text-xs font-semibold uppercase tracking-widest text-violet-300">{deliverableLabel(report.format)}</p>
  {report.sections.map((section,index)=><section key={section.title} className="min-w-0 break-words"><h3 className="mb-3 text-lg font-semibold text-slate-100">{index+1}. {section.title}</h3>{points?<ul className="list-disc space-y-2 pl-5 text-sm leading-7 text-slate-300">{section.content.split('\n').map(line=>line.trim()).filter(Boolean).map((line,i)=><li key={i}>{line.replace(/^[-•]\s*/, '')}</li>)}</ul>:<p className="whitespace-pre-wrap text-sm leading-7 text-slate-300">{section.content}</p>}<div className="mt-3 flex flex-wrap gap-2">{section.evidenceIds.map(id=>citation(id))}</div></section>)}
 </div>;
}
