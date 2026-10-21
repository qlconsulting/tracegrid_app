'use client';
import { useState } from 'react';
import type { SpecificationArtifacts } from '@/lib/tracegrid/conductor/specification-policy';
export function SpecificationOutputs({outputs}:{outputs:SpecificationArtifacts}){
 const [tab,setTab]=useState<'system'|'doctrine'|'spec'>('spec');
 return <section aria-label="Generated agent specification" className="min-w-0 space-y-4">
  <div role="tablist" aria-label="Axiom Forge outputs" className="flex flex-wrap gap-2">{([['spec','Agent specification'],['system','System prompt'],['doctrine','Behavioral doctrine']] as const).map(([key,label])=><button key={key} role="tab" aria-selected={tab===key} onClick={()=>setTab(key)} className={`rounded-lg border px-3 py-2 text-sm ${tab===key?'border-violet-400 bg-violet-500/15 text-violet-100':'border-slate-700 text-slate-300'}`}>{label}</button>)}</div>
  <pre role="tabpanel" tabIndex={0} className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-slate-700 bg-slate-950 p-5 font-sans text-sm leading-7 text-slate-200">{outputs[tab]}</pre>
 </section>;
}
