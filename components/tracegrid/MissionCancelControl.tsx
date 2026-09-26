'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { LoaderCircle, Square } from 'lucide-react';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import type { MissionView } from '@/lib/tracegrid/conductor/interactive';
import { missionCommand } from './mission-command';

export function MissionCancelControl({view,onRequested,onSaved}:{view:MissionView;onRequested?:()=>void;onSaved:(view:MissionView)=>void}) {
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  if(!view.canCancel)return null;
  async function cancel(){
    if(busy)return;setBusy(true);setError('');onRequested?.();
    try{
      const next=await missionCommand({action:'cancel',runId:view.run.id});onSaved(next);setOpen(false);
      if(next.run.status==='cancelled')toast.success('Mission cancelled. Evidence and history preserved.');
      else if(next.cancellation&&!next.lifecycle?.ended)toast.info('Cancellation requested. Waiting for the current outcome.');
      else toast.info('This mission has already ended. Its saved outcome is unchanged.');
      window.dispatchEvent(new Event('tracegrid-mission-updated'));
      window.dispatchEvent(new Event('tracegrid-workspace-updated'));
      window.dispatchEvent(new Event('tracegrid-runtime-updated'));
    }catch(failure){setError(`${failure instanceof Error?failure.message:'Cancellation could not be confirmed.'} Refresh the saved status before continuing the mission.`);}
    finally{setBusy(false);}
  }
  if(view.cancellation)return <p role="status" className="flex items-center gap-2 text-sm text-amber-200"><Square size={14}/>Cancellation requested</p>;
  return <AlertDialog open={open} onOpenChange={value=>{if(!busy)setOpen(value);}}>
    <AlertDialogTrigger asChild><button type="button" className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 px-3 py-2 text-sm text-amber-200 hover:bg-amber-500/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"><Square size={14}/>Cancel mission</button></AlertDialogTrigger>
    <AlertDialogContent className="border-slate-700 bg-slate-950 text-slate-200">
      <AlertDialogHeader><AlertDialogTitle className="text-white">Cancel this mission?</AlertDialogTitle><AlertDialogDescription className="break-words text-slate-300">{view.name}</AlertDialogDescription></AlertDialogHeader>
      <p className="text-sm leading-6 text-slate-300">No further execution steps will start once cancellation is saved. An active step is allowed to finish and save its outcome. Uncertain operations must be reconciled before the workspace can be cleared.</p>
      <p className="text-sm leading-6 text-slate-400">Collected evidence, agent output and mission history are retained. Completed external actions cannot be undone.</p>
      {error&&<p role="alert" className="text-sm text-amber-200">{error}</p>}
      <AlertDialogFooter><AlertDialogCancel disabled={busy} className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white">Keep mission</AlertDialogCancel><button type="button" onClick={()=>void cancel()} disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-amber-300 disabled:opacity-50">{busy&&<LoaderCircle size={15} className="animate-spin"/>}{busy?'Saving cancellation…':'Confirm cancellation'}</button></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
