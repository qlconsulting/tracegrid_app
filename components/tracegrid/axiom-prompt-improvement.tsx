'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2, Sparkles } from 'lucide-react';

/**
 * Ordered work inside generateAxiomPrompt (lib/tracegrid/intake/axiom.ts)
 * and the organic call it makes. That call returns once, with no per-step events.
 * 1. currentSearchHintsSchema.parse
 * 2. grounded-request gate
 * 3. missionRequestText
 * 4. boundedPromptSource(sourceText)
 * 5. intent, source, scope, reasoning, and constraints
 * 6. runOrganicAxiom: allowed final/prompt call and configured generator
 * 7. generateAi: selectTeableCreditModel
 * 8. generateAi: final prompt contract (master, task, rubric) and the model call
 * 9. sanitize and promptArtifactSchema
 */
export const AXIOM_PROMPT_GENERATOR_STAGES = [
  'Checking current search hints',
  'Requiring a grounded request',
  'Reading the mission request',
  'Bounding the source passage',
  'Assembling intent, source, scope, and constraints',
  'Checking the organic prompt generator',
  'Selecting the credit model',
  'Synthesizing the master prompt, task, and rubric',
  'Validating the prompt artifact',
] as const;

/** Elapsed time on this request when each earlier stage gives way to the next. The last stage is not in this list, so it stays in progress until the generator returns. */
const STAGE_ADVANCE_AT_MS = [1_500, 3_000, 4_800, 6_800, 9_200, 12_000, 16_000, 36_000] as const;

function stageIndex(elapsed: number) {
  let index = 0;
  while (index < STAGE_ADVANCE_AT_MS.length && elapsed >= STAGE_ADVANCE_AT_MS[index]) index += 1;
  return index;
}

/** Sparkles mark already used on Axiom Forge optimize. */
export function AxiomForgeMark() {
  return <span role="img" aria-label="Axiom Forge" className="grid size-8 shrink-0 place-items-center rounded-lg border border-violet-400/40 bg-violet-500/10 text-violet-200"><Sparkles className="size-4" aria-hidden /></span>;
}

export function AxiomPromptStages({ request }: { request: string }) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const started = performance.now();
    setActive(0);
    const timer = window.setInterval(() => {
      const next = stageIndex(performance.now() - started);
      setActive(current => current === next ? current : next);
    }, 200);
    return () => window.clearInterval(timer);
  }, [request]);
  return <div role="status" aria-busy="true" aria-label="Axiom Forge prompt generation" className="mr-3 rounded-2xl border border-slate-700/40 bg-white/[0.025] p-4 text-slate-300 sm:mr-10">
    <div className="flex items-center gap-2"><AxiomForgeMark /><div><p className="text-sm font-semibold text-white">Axiom Forge</p><p className="text-[10px] font-semibold uppercase tracking-widest text-violet-300">Prompt generation</p></div></div>
    <p className="mt-3 text-xs leading-5 text-slate-400">Working through this request. The last step stays open until Axiom Forge returns.</p>
    {request.trim() && <p className="mt-2 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-6 text-slate-200">{request}</p>}
    <ol className="mt-3 space-y-1">
      {AXIOM_PROMPT_GENERATOR_STAGES.map((stage, index) => {
        const state = index < active ? 'complete' : index === active ? 'current' : 'waiting';
        return <li key={stage} aria-current={state === 'current' ? 'step' : undefined} data-stage-state={state} className={`flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-xs leading-5 ${state === 'current' ? 'bg-violet-500/10 text-white' : state === 'complete' ? 'text-violet-200' : 'text-slate-500'}`}>
          <span className={`mt-0.5 grid size-4 shrink-0 place-items-center ${state === 'waiting' ? 'text-[10px] font-semibold text-slate-600' : 'text-violet-300'}`} aria-hidden="true">{state === 'complete' ? <Check className="size-3.5" /> : state === 'current' ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> : index + 1}</span>
          <span>{stage}</span>
        </li>;
      })}
    </ol>
  </div>;
}

export function AxiomPromptApproval({ original, revised, task, rubric, onAccept, onDismiss, onRevisedChange, embedded = false, acceptLabel = 'Accept revised prompt' }: {
  original: string; revised: string; task?: string; rubric?: string; onAccept: () => void; onDismiss: () => void; onRevisedChange?: (value: string) => void; embedded?: boolean; acceptLabel?: string;
}) {
  return <article aria-label="Revised prompt" className={`${embedded ? '' : 'mr-3 sm:mr-10'} rounded-2xl border border-violet-400/30 bg-[#12101c] p-4 text-sm leading-6 text-slate-300`}>
    <div className="mb-3 flex items-center gap-2"><AxiomForgeMark /><div><p className="text-sm font-semibold text-white">Review the revised prompt</p><p className="text-[10px] font-semibold uppercase tracking-widest text-violet-300">Axiom Forge</p></div></div>
    <div className="grid gap-3 md:grid-cols-2">
      <section aria-label="Original request" className="rounded-xl border border-slate-700/60 bg-slate-950/50 p-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Original request</h3>
        <p className="mt-2 whitespace-pre-wrap break-words text-slate-300">{original.trim() || 'The original wording was not kept with this review.'}</p>
      </section>
      <section aria-label={onRevisedChange ? undefined : 'Revised prompt text'} className="rounded-xl border border-violet-400/30 bg-violet-500/5 p-3">
        <h3 className="text-[10px] font-semibold uppercase tracking-widest text-violet-300">Revised prompt</h3>
        {onRevisedChange ? <textarea aria-label="Revised prompt editor" value={revised} onChange={event => onRevisedChange(event.target.value)} className="mt-2 min-h-36 w-full resize-y rounded-lg border border-[#332b45] bg-[#12101c] p-3 text-sm leading-6 text-[#F5F7FB] outline-none" /> : <p className="mt-2 whitespace-pre-wrap break-words text-slate-100">{revised}</p>}
      </section>
    </div>
    {task && <p className="mt-3 text-xs leading-5 text-slate-400">Task: {task}</p>}
    {rubric && <p className="mt-1 text-xs leading-5 text-slate-400">Rubric: {rubric}</p>}
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" onClick={onAccept} className="rounded-full bg-[#a78bfa] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#c4b5fd]">{acceptLabel}</button>
      <button type="button" onClick={onDismiss} className="rounded-full border border-[#332b45] px-3 py-1.5 text-xs text-[#a5a0b3] hover:border-[#a78bfa] hover:text-[#F5F7FB]">Dismiss</button>
    </div>
  </article>;
}
