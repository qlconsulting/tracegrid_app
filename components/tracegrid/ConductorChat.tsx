'use client';
import type { ReactNode } from 'react';
import { Loader2,Send } from 'lucide-react';

type ChatMessage={role:'user'|'assistant';content:string;revision?:number};
type Props={
 messages:ChatMessage[];value:string;onChange:(value:string)=>void;onSend:()=>void;
 disabled?:boolean;busy?:boolean;canSend:boolean;readOnly?:boolean;error?:string;
 introduction:ReactNode;thinking:string;placeholder:string;inputLabel:string;conversationLabel:string;
 inputId?:string;maxLength:number;counter:ReactNode;submitLabel?:string;
};
/** Shared conversation presentation; callers retain draft, scope and approval authority. */
export function ConductorChat({messages,value,onChange,onSend,disabled=false,busy=false,canSend,readOnly=false,error,introduction,thinking,placeholder,inputLabel,conversationLabel,inputId,maxLength,counter,submitLabel='Send request'}:Props){
 return <>
  <div role="log" aria-label={conversationLabel} aria-live="polite" className="max-h-[360px] space-y-4 overflow-y-auto pr-1">
   {!messages.length&&<div className="max-w-2xl rounded-2xl rounded-tl-sm border border-slate-700/40 bg-white/[0.025] p-4 text-sm leading-6 text-slate-300"><span className="mb-2 block text-[10px] font-semibold uppercase tracking-widest text-violet-300">TraceGrid</span>{introduction}</div>}
   {messages.map((message,index)=><div key={index} className={`whitespace-pre-wrap break-words rounded-2xl border p-4 text-sm leading-6 ${message.role==='user'?'ml-5 border-violet-500/20 bg-violet-500/10 text-slate-100 sm:ml-16':'mr-3 border-slate-700/40 bg-white/[0.025] text-slate-300 sm:mr-10'}`}><span className="mb-2 block text-[10px] font-semibold uppercase tracking-widest text-violet-300">{message.role==='user'?'Your request':'TraceGrid'}{message.revision!==undefined&&` · version ${message.revision}`}</span>{message.content}</div>)}
   {busy&&<p role="status" className="flex items-center gap-2 text-xs text-violet-300"><Loader2 className="h-4 w-4 animate-spin" />{thinking}</p>}
  </div>
  {!readOnly&&<div className="overflow-hidden rounded-2xl border border-slate-700/60 bg-white/[0.02] focus-within:border-violet-400/60"><textarea id={inputId} aria-label={inputLabel} value={value} maxLength={maxLength} disabled={disabled} onChange={event=>onChange(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)&&!event.nativeEvent.isComposing){event.preventDefault();if(!disabled&&!busy&&canSend)onSend();}}} placeholder={placeholder} className="min-h-[110px] w-full resize-y bg-transparent p-4 text-sm leading-6 text-white outline-none placeholder:text-slate-600" /><div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-3">{counter}<button type="button" onClick={onSend} disabled={disabled||busy||!canSend} className="flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40"><Send className="h-3.5 w-3.5" />{submitLabel}</button></div></div>}
  {error&&<p role="alert" className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-5 text-amber-200">{error}</p>}
 </>;
}
