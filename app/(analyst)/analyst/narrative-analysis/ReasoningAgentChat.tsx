'use client';

import { useState, type KeyboardEvent } from 'react';
import { Quote, Send, Terminal } from 'lucide-react';
import type { ChatMessage, Scope } from '@/lib/tracegrid/narrative-analysis/types';
import { scopeLabel } from '@/lib/tracegrid/narrative-analysis/data';
import { matchPalette } from '@/lib/tracegrid/narrative-analysis/commands';

export function ReasoningAgentChat({ scope, messages, onSend, onOpenGroundTruth }: {
  scope: Scope;
  messages: ChatMessage[];
  onSend: (text: string) => void;
  onOpenGroundTruth: (id: string) => void;
}) {
  const [value, setValue] = useState('');
  const suggestions = matchPalette(value);

  const submit = () => {
    if (!value.trim()) return;
    onSend(value);
    setValue('');
  };
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="flex h-full min-h-[520px] flex-col rounded-xl border border-[#252530] bg-[#0c0c13]">
      <div className="flex items-center gap-2 border-b border-[#252530] px-4 py-3">
        <span className="grid size-7 place-items-center rounded-md bg-violet-500/15 text-violet-300"><Terminal className="size-4" /></span>
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-[#e7e7ef]">Reasoning agent</div>
          <div className="truncate text-[11px] text-[#626272]">Anchored to {scopeLabel(scope)}</div>
        </div>
      </div>

      <div role="log" aria-live="polite" className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map(message => (
          <div key={message.id} className={`rounded-2xl border p-3 text-[13px] leading-6 ${message.role === 'user' ? 'ml-6 border-violet-500/20 bg-violet-500/10 text-slate-100' : 'mr-4 border-slate-700/40 bg-white/[0.025] text-slate-300'}`}>
            <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-widest text-violet-300">{message.role === 'user' ? 'Your request' : 'TraceGrid agent'}</span>
            <span className="whitespace-pre-wrap break-words">{message.content}</span>
            {message.claims && message.claims.length > 0 && (
              <div className="mt-2.5 flex flex-col gap-1.5 border-t border-slate-700/40 pt-2.5">
                <span className="text-[10px] uppercase tracking-wider text-[#626272]">Claims · click for ground truth</span>
                {message.claims.map(claim => (
                  <button key={claim.id} type="button" onClick={() => onOpenGroundTruth(claim.groundTruthId)} className="group flex items-start gap-1.5 text-left text-[12px] leading-5 text-violet-200 hover:text-violet-100">
                    <Quote className="mt-0.5 size-3 shrink-0 text-violet-400/70" />
                    <span className="underline decoration-dotted decoration-violet-500/40 underline-offset-2 group-hover:decoration-violet-300">{claim.text}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {suggestions.length > 0 && (
        <div className="border-t border-[#252530] px-3 py-2">
          {suggestions.map(suggestion => (
            <button key={suggestion.name} type="button" onClick={() => setValue(suggestion.name + ' ')} className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-white/[0.03]">
              <span className="font-mono text-[12px] text-violet-300">{suggestion.name}</span>
              <span className="text-[11px] text-[#626272]">{suggestion.arg}</span>
              <span className="truncate text-[11px] text-[#8d8d9b]">{suggestion.summary}</span>
            </button>
          ))}
        </div>
      )}

      <div className="border-t border-[#252530] p-3">
        <div className="overflow-hidden rounded-xl border border-slate-700/60 bg-white/[0.02] focus-within:border-violet-400/60">
          <textarea
            value={value}
            onChange={event => setValue(event.target.value)}
            onKeyDown={onKey}
            rows={2}
            aria-label="Message the reasoning agent"
            placeholder="Ask the agent, or type / for commands…"
            className="w-full resize-none bg-transparent px-3 pt-2.5 text-[13px] leading-6 text-white outline-none placeholder:text-slate-600"
          />
          <div className="flex items-center justify-between gap-2 px-3 pb-2">
            <span className="font-mono text-[10px] text-[#626272]">/test-narrative · /check-ads · /theater-diff</span>
            <button type="button" onClick={submit} disabled={!value.trim()} aria-label="Send" className="grid size-8 place-items-center rounded-full bg-violet-600 text-white hover:bg-violet-500 disabled:opacity-40"><Send className="size-4" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
