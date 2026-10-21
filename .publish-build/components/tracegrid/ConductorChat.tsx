'use client';
import type { KeyboardEvent, ReactNode } from 'react';
import { Loader2, Send, WandSparkles } from 'lucide-react';
import { AxiomPromptStages } from './axiom-prompt-improvement';

type ChatMessage={role:'user'|'assistant';content:string;revision?:number};
type PromptImprovement={onClick:()=>void;disabled?:boolean;busy?:boolean;describedBy?:string;request?:string};
type Props={
 messages:ChatMessage[];value:string;onChange:(value:string)=>void;onSend:()=>void;
 disabled?:boolean;busy?:boolean;canSend:boolean;readOnly?:boolean;error?:string;
 introduction:ReactNode;thinking:string;placeholder:string;inputLabel:string;conversationLabel:string;
 inputId?:string;maxLength:number;counter:ReactNode;submitLabel?:string;
 promptImprovement?:PromptImprovement;afterMessages?:ReactNode;
};
/** Shared conversation presentation; callers retain draft, scope and approval authority. */
export function ConductorChat({messages,value,onChange,onSend,disabled=false,busy=false,canSend,readOnly=false,error,introduction,thinking,placeholder,inputLabel,conversationLabel,inputId,maxLength,counter,submitLabel='Send request',promptImprovement,afterMessages}:Props){
 const sendKeys=(event:KeyboardEvent<HTMLTextAreaElement>)=>{if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)&&!event.nativeEvent.isComposing){event.preventDefault();if(!disabled&&!busy&&canSend)onSend();}};
 const field=<textarea id={inputId} aria-label={inputLabel} value={value} maxLength={maxLength} disabled={disabled} onChange={event=>onChange(event.target.value)} onKeyDown={sendKeys} placeholder={placeholder} className={promptImprovement?'min-h-20 w-full resize-none bg-transparent px-2 pt-2 text-base leading-6 text-white outline-none placeholder:text-slate-500':'min-h-[110px] w-full resize-y bg-transparent p-4 text-sm leading-6 text-white outline-none placeholder:text-slate-600'} />;
 return <>
  <div role="log" aria-label={conversationLabel} aria-live="polite" className="max-h-[360px] space-y-4 overflow-y-auto pr-1">
   {!messages.length&&<div className="max-w-2xl rounded-2xl rounded-tl-sm border border-slate-700/40 bg-white/[0.025] p-4 text-sm leading-6 text-slate-300"><span className="mb-2 block text-[10px] font-semibold uppercase tracking-widest text-violet-300">TraceGrid</span>{introduction}</div>}
   {messages.map((message,index)=><div key={index} className={`whitespace-pre-wrap break-words rounded-2xl border p-4 text-sm leading-6 ${message.role==='user'?'ml-5 border-violet-500/20 bg-violet-500/10 text-slate-100 sm:ml-16':'mr-3 border-slate-700/40 bg-white/[0.025] text-slate-300 sm:mr-10'}`}><span className="mb-2 block text-[10px] font-semibold uppercase tracking-widest text-violet-300">{message.role==='user'?'Your request':'TraceGrid'}{message.revision!==undefined&&` · version ${message.revision}`}</span>{message.content}</div>)}
   {promptImprovement?.busy?<AxiomPromptStages request={promptImprovement.request??''}/>:busy&&<p role="status" className="flex items-center gap-2 text-xs text-violet-300"><Loader2 className="h-4 w-4 animate-spin" />{thinking}</p>}
   {afterMessages}
  </div>
  {!readOnly&&(promptImprovement?<div className="rounded-2xl border border-transparent p-2 shadow-[0_2px_6px_-1px_rgb(0_0_0/18%),0_1px_3px_-1px_rgb(0_0_0/16%)] [background:linear-gradient(rgb(20_27_45/88%),rgb(20_27_45/88%))_padding-box,linear-gradient(115deg,#332b45,#6d28d9_28%,#a78bfa_50%,#6d28d9_72%,#332b45)_border-box]">{field}<div className="px-2 pb-2 text-xs leading-5 text-[#a5a0b3]">{counter}</div><div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#a78bfa]/30 px-1 pt-2"><button type="button" onClick={promptImprovement.onClick} disabled={disabled||promptImprovement.disabled||promptImprovement.busy} aria-describedby={promptImprovement.describedBy} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#332b45] bg-[#15121f] px-3 py-1.5 text-xs text-[#a5a0b3] transition-colors hover:border-[#a78bfa] hover:text-[#F5F7FB] disabled:cursor-not-allowed disabled:opacity-50">{promptImprovement.busy?<Loader2 className="size-3.5 animate-spin"/>:<WandSparkles className="size-3.5"/>}{promptImprovement.busy?'Preparing prompt…':'Prompt Improvement'}</button><button type="button" onClick={onSend} disabled={disabled||busy||!canSend} aria-label={submitLabel} title={submitLabel} className="grid size-9 shrink-0 place-items-center rounded-full bg-[#a78bfa] text-white hover:bg-[#c4b5fd] disabled:opacity-40"><Send className="size-4" /></button></div></div>:<div className="overflow-hidden rounded-2xl border border-slate-700/60 bg-white/[0.02] focus-within:border-violet-400/60">{field}<div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-3">{counter}<button type="button" onClick={onSend} disabled={disabled||busy||!canSend} className="flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40"><Send className="h-3.5 w-3.5" />{submitLabel}</button></div></div>)}
  {error&&<p role="alert" className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-5 text-amber-200">{error}</p>}
 </>;
}
