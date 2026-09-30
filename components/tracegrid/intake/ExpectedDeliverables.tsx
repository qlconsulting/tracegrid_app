'use client';
import { FileText } from 'lucide-react';
import { deliverableFormats, deliverableLabel, deliverableProfiles, type ExpectedDeliverable } from '@/lib/tracegrid/deliverables';

export function ExpectedDeliverables({value,onChange}:{value?:ExpectedDeliverable;onChange:(value:ExpectedDeliverable|undefined)=>void}) {
 const profile=value?deliverableProfiles[value.format]:undefined;
 return <section aria-labelledby="expected-deliverables-heading" className="mt-8 border-t border-slate-700/50 pt-8">
  <div className="mb-5 flex items-start gap-3"><FileText className="mt-0.5 h-5 w-5 shrink-0 text-violet-300"/><div><h3 id="expected-deliverables-heading" className="text-xs font-black uppercase tracking-[0.2em] text-white">Expected Deliverables</h3><p className="mt-2 text-xs leading-5 text-slate-400">Choose how the Mission Conductor presents the selected intelligence outputs in Reports.</p></div></div>
  <div className="space-y-5">
   <div><label htmlFor="deliverable-format" className="mb-2 block text-xs font-medium text-slate-300">Expected deliverable format</label><select id="deliverable-format" value={value?.format??''} onChange={event=>onChange(event.target.value?{specifics:value?.specifics??'',format:event.target.value as ExpectedDeliverable['format']}:undefined)} className="w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-white outline-none focus:border-violet-400"><option value="">{value?'Clear deliverable':'No format selected'}</option>{deliverableFormats.map(format=><option key={format} value={format}>{deliverableLabel(format)}</option>)}</select><p className="mt-2 text-xs leading-5 text-slate-500">Choose a format or let the Mission Conductor suggest one from your request.</p></div>
   <div><label htmlFor="deliverable-specifics" className="mb-2 block text-xs font-medium text-slate-300">Deliverable specifics <span className="font-normal text-slate-500">(optional)</span></label><textarea id="deliverable-specifics" value={value?.specifics??''} maxLength={2000} rows={3} onChange={event=>onChange({...value,format:value?.format??'General',specifics:event.target.value})} placeholder="Audience, length, emphasis, or additional presentation requirements…" className="w-full resize-y rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400"/></div>
   {profile&&<div className="rounded-xl border border-violet-500/15 bg-violet-500/5 p-4"><p className="text-[10px] font-bold uppercase tracking-widest text-violet-300">Report structure</p><p className="mt-2 text-xs leading-6 text-slate-300">{profile.headings.join(' · ')}</p><p className="mt-2 text-xs leading-5 text-slate-500">Evidence citations, limitations and review status remain visible in every format.</p></div>}
  </div>
 </section>;
}
