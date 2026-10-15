'use client';
import type { ConductorRun } from '@/lib/tracegrid/conductor/contracts';
import { hasReviewedMissionResult } from '@/lib/tracegrid/conductor/outcome';
import { ReportDocument } from './ReportDocument';

export function MissionReport({run,name}:{run:ConductorRun;name?:string}) {
 const result=run.result;if(!result)return null;
 const complete=hasReviewedMissionResult(run);
 const citation=(id:string)=>{const evidence=result.evidence.find(item=>item.id===id);return evidence?.sourceUrl&&/^https?:\/\//.test(evidence.sourceUrl)?<a key={id} href={evidence.sourceUrl} target="_blank" rel="noreferrer" className="break-all text-xs text-violet-300 underline">{id} · {evidence.sourceUrl}</a>:<span key={id} className="break-all text-xs text-slate-500">Evidence {id}</span>;};
 return <section aria-label="Saved mission report" className="min-w-0 space-y-4">
  <div>{name&&<p className="mb-1 break-words text-sm text-slate-400">{name}</p>}<h2 className="text-lg font-semibold text-white">{complete?'Reviewed mission intelligence':'Draft intelligence · not completed'}</h2><p className="mt-1 text-xs text-slate-500">QA: {result.qa.status}{result.qa.reviewedAt?` · ${new Date(result.qa.reviewedAt).toLocaleString()}`:''} · Generated {new Date(result.generatedAt).toLocaleString()}</p></div>
  <ReportDocument source={{runId:run.id}} revisionKey={`${result.generatedAt}|${result.qa.status}|${result.qa.reviewedAt??''}|${run.status}`}/>
  {result.formattedReport&&<details className="rounded-xl border border-slate-800 bg-slate-950/30 p-4"><summary className="cursor-pointer text-sm text-slate-400">Requested intelligence outputs</summary><div className="mt-5 space-y-5">{result.sections.map(section=><article key={section.feature}><h3 className="mb-2 font-medium text-cyan-200">{section.title}</h3><p className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-300">{section.content}</p><div className="mt-2 flex flex-wrap gap-3">{section.evidenceIds.map(citation)}</div></article>)}</div></details>}
 </section>;
}
