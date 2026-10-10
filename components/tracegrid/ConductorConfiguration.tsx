'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, LoaderCircle, Settings2, SlidersHorizontal } from 'lucide-react';
import type { MissionView } from '@/lib/tracegrid/conductor/interactive';
import type { SpecificationCommand } from '@/lib/tracegrid/conductor/specification-store';
import { missionCommand } from './mission-command';
const RUN_ID=/^conductor_[0-9a-f-]{36}$/i;
export function ConductorConfiguration({view,onSaved,onStandard,refresh}:{view:MissionView;onSaved:(view:MissionView)=>void;onStandard:()=>Promise<void>;refresh:()=>Promise<MissionView>}){
 const setup=view.specificationSetup!;
 const [selected,setSelected]=useState<'standard'|'manual'>('standard');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');const sending=useRef(false);
 const forgeHref=RUN_ID.test(view.run.id)?`/axiom-forge?run=${encodeURIComponent(view.run.id)}`:'';
 useEffect(()=>{
  if(setup.mode!=='manual'||setup.status==='accepted'||!forgeHref||window.location.pathname.startsWith('/axiom-forge'))return;
  window.location.assign(forgeHref);
 },[setup.mode,setup.status,forgeHref]);
 async function send(command:SpecificationCommand){
  if(sending.current)return;sending.current=true;setBusy(true);setError('');
  try{const next=await missionCommand({action:'configure-conductor',runId:view.run.id,commandId:crypto.randomUUID(),revision:setup.revision,command});onSaved(next);if(command.action==='choose-conductor'&&command.mode==='standard')await onStandard();if(command.action==='choose-conductor'&&command.mode==='manual'&&forgeHref)window.location.assign(forgeHref);window.dispatchEvent(new Event('tracegrid-runtime-updated'));}
  catch(failure){setError(failure instanceof Error?failure.message:'The specification command could not be confirmed. Check its saved state.');try{await refresh();}catch{/* Retain the current inputs and original mission. */}}
  finally{sending.current=false;setBusy(false);}
 }
 const button='inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-5 py-3 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-50';
 if(setup.mode==='choice')return <section aria-label="Mission Conductor configuration" className="rounded-xl border border-violet-500/30 bg-slate-950/60 p-5 sm:p-7">
  <h2 className="text-xl font-semibold text-white">How would you like to configure this mission?</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">Choose the Mission Conductor’s configuration before planning begins. The standard configuration is selected by default.</p>
  <div className="my-6 grid gap-4 md:grid-cols-2">{([['standard','Standard configuration','Use the current Mission Conductor configuration and let it tailor the other agents.',Settings2],['manual','Configure with Axiom Forge','Choose the Conductor’s specification. Specialists inherit your selections, with only their objectives, deliverable specifics and capabilities tailored.',SlidersHorizontal]] as const).map(([mode,title,description,Icon])=><label key={mode} className={`cursor-pointer rounded-xl border p-5 ${selected===mode?'border-violet-400 bg-violet-500/10':'border-slate-700 bg-slate-900/40'}`}><span className="flex items-center gap-3"><input type="radio" name="conductor-mode" value={mode} checked={selected===mode} onChange={()=>setSelected(mode)} disabled={busy}/><Icon size={18} className="text-violet-300"/><span className="font-medium text-white">{title}</span></span><span className="mt-3 block text-sm leading-6 text-slate-400">{description}</span></label>)}</div>
  {error&&<p role="alert" className="mb-4 text-sm text-amber-200">{error}</p>}<button disabled={busy} className={button} onClick={()=>void send({action:'choose-conductor',mode:selected})}>{busy?<LoaderCircle size={16} className="animate-spin"/>:<ArrowRight size={16}/>} {selected==='standard'?'Use standard configuration':'Start Axiom Forge'}</button>
 </section>;
 if(setup.mode!=='manual'||setup.status==='accepted')return null;
 return <section aria-label="Axiom Forge Agent Specification" className="rounded-xl border border-violet-500/30 bg-slate-950/50 p-5 sm:p-7">
  <p className="text-xs font-medium uppercase tracking-widest text-violet-300">Axiom Forge · Agent Specification</p>
  <h2 className="mt-2 text-xl font-semibold text-white">Opening Axiom Forge for this mission</h2>
  <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">This mission stays locked. Axiom Forge tailors the agent against it. Accept Agent Specifications assigns the outputs and returns you here.</p>
  {forgeHref&&<a href={forgeHref} className={`${button} mt-6`}>Continue in Axiom Forge</a>}
  {error&&<p role="alert" className="mt-4 text-sm text-amber-200">{error}</p>}
 </section>;
}
