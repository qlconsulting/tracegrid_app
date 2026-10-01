'use client';
import { useEffect, useRef, useState } from 'react';
import type { MissionView } from '@/lib/tracegrid/conductor/interactive';
import { ConductorChat } from './ConductorChat';
import { missionCommand } from './mission-command';
export function MissionQuestions({view,onSaved}:{view:MissionView;onSaved:(view:MissionView)=>void}){
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const pending=useRef<{id:string;message:string}|null>(null);
  const [now,setNow]=useState(()=>Date.now());const hasPending=view.questions?.some(item=>item.status==='pending');
  useEffect(()=>{if(!hasPending)return;const timer=setInterval(()=>setNow(Date.now()),15000);return()=>clearInterval(timer);},[hasPending]);
  const messages=(view.questions??[]).flatMap(item=>[{role:'user' as const,content:item.question},...(item.answer?[{role:'assistant' as const,content:item.answer}]:item.status==='indeterminate'||now-Date.parse(item.at)>90000?[{role:'assistant' as const,content:'The answer could not be confirmed. Your question is saved and will not be repeated automatically. This does not change mission execution.'}]:[])]);
  async function send(){
    const text=message.trim();if(!text||busy)return;
    if(!pending.current||pending.current.message!==text)pending.current={id:crypto.randomUUID(),message:text};
    setBusy(true);setError('');
    try{
      const next=await missionCommand({action:'ask-mission',runId:view.run.id,commandId:pending.current.id,message:text});
      onSaved(next);setMessage('');pending.current=null;
    }catch(failure){setError(`${failure instanceof Error?failure.message:'The reply could not be confirmed.'} Refresh status to read the saved conversation. Reusing this question keeps its original request.`);}
    finally{setBusy(false);}
  }
  return <section aria-label="Mission questions" className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/30 p-5"><div><h2 className="font-semibold text-white">Ask the Mission Conductor</h2><p className="mt-1 text-xs leading-5 text-slate-400">Ask about scope, agent responsibilities, progress or emerging findings while the mission runs.</p></div><ConductorChat messages={messages} value={message} onChange={setMessage} onSend={()=>void send()} busy={busy} canSend={Boolean(message.trim())} error={error} introduction="I can explain this mission’s saved plan and current progress. Questions do not pause or restart execution." thinking="Reading the saved mission and progress…" placeholder="What are the agents collecting, and what is ready so far?" inputLabel="Question for the Mission Conductor" conversationLabel="Mission conversation" maxLength={2000} counter={<span className="text-xs text-slate-500">Questions do not change the approved plan.</span>} submitLabel="Ask Conductor"/></section>;
}
