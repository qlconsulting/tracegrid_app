'use client';
import type { ConductorRun } from '@/lib/tracegrid/conductor/contracts';
import { hasReviewedMissionResult } from '@/lib/tracegrid/conductor/outcome';
import { FormattedReportSections } from './FormattedReportSections';

export function MissionReport({run,name}:{run:ConductorRun;name?:string}) {
 const result=run.result;if(!result)return null;
 const complete=hasReviewedMissionResult(run);
 const citation=(id:string)=>{const evidence=result.evidence.find(item=>item.id===id);return evidence?.sourceUrl&&/^https?:\/\//.test(evidence.sourceUrl)?<a key={id} href={evidence.sourceUrl} target="_blank" rel="noreferrer" className="break-all text-xs text-violet-300 underline">{id} · {evidence.sourceUrl}</a>:<span key={id} className="break-all text-xs text-slate-500">Evidence {id}</span>;};
 const outputs=<div className="mt-5 space-y-5">{result.sections.map(section=><article key={section.feature}><h3 className="mb-2 font-medium text-cyan-200">{section.title}</h3><p className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-300">{section.content}</p><div className="mt-2 flex flex-wrap gap-3">{section.evidenceIds.map(citation)}</div></article>)}</div>;
 return <section aria-label="Saved mission report" className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/30 p-5 sm:p-8">
  {name&&<p className="mb-2 break-words text-sm text-slate-400">{name}</p>}<h2 className="text-lg font-semibold text-white">{complete?'Reviewed mission intelligence':'Draft intelligence · not completed'}</h2><p className="mt-2 text-xs text-slate-500">QA: {result.qa.status}{result.qa.reviewedAt?` · ${new Date(result.qa.reviewedAt).toLocaleString()}`:''} · Generated {new Date(result.generatedAt).toLocaleString()}</p>
  <p className="my-5 whitespace-pre-wrap break-words text-sm leading-7 text-slate-200">{result.summary}</p>
  {result.formattedReport?<><FormattedReportSections report={result.formattedReport} citation={citation}/><details className="mt-7 border-t border-slate-800 pt-4"><summary className="cursor-pointer text-sm text-slate-400">Requested intelligence outputs</summary>{outputs}</details></>:outputs}
  {result.gaps.length>0&&<div className="mt-6 border-t border-slate-800 pt-4"><h3 className="mb-2 text-sm font-medium text-amber-200">Coverage gaps and limitations</h3><ul className="list-disc space-y-2 pl-5 text-sm text-slate-400">{result.gaps.map((gap,index)=><li key={index}>{gap}</li>)}</ul></div>}
 </section>;
}
