'use client';
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { SearchTarget } from '@/lib/tracegrid/search-hints';
import { targetEntityFields, targetResolvable } from '@/lib/tracegrid/intake/mission-entity-resolution';

/*
 * Confirm-entity for a mission search target (owner direction, 2026-10-16: the mission subject is the Mission input, and
 * prefill quotes these targets from it). For a target the system-embedded people/business base can resolve, the analyst
 * asks for candidates (one cheap search at most, no billed call) and confirms one; the confirmation travels with the
 * target and is enriched once at the start of execution. "Resolve" is explicit: nothing is sent until it is pressed.
 */
type Confirmed = NonNullable<SearchTarget['confirmed']>;
type Candidate = Confirmed & { detail?: string };
type Resolution = { applicable: boolean; searched: boolean; candidates: Candidate[]; notice: string };
type State = { status: 'idle' } | { status: 'resolving' } | { status: 'choose'; resolution: Resolution } | { status: 'failed'; message: string };

export function TargetConfirm({ target, onConfirm }: { target: SearchTarget; onConfirm: (confirmed: Confirmed | undefined) => void }) {
  const [state, setState] = useState<State>({ status: 'idle' });
  useEffect(() => { setState({ status: 'idle' }); }, [target.kind, target.value]);
  if (!targetResolvable(target)) return null;
  if (target.confirmed) {
    return <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-emerald-200"><span>Confirmed: {target.confirmed.label}</span><button type="button" onClick={() => onConfirm(undefined)} className="text-slate-400 underline underline-offset-2 hover:text-white">Clear</button></p>;
  }
  async function resolve() {
    setState({ status: 'resolving' });
    try {
      const response = await fetch('/api/intake/resolve-entity', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(targetEntityFields(target)) });
      if (!response.ok) throw new Error('The people/business base could not be reached.');
      const resolution = await response.json() as Resolution;
      if (!resolution.applicable || !resolution.candidates.length) { setState({ status: 'failed', message: resolution.notice }); return; }
      setState({ status: 'choose', resolution });
    } catch (error) { setState({ status: 'failed', message: error instanceof Error ? error.message : 'The people/business base could not be reached.' }); }
  }
  if (state.status === 'idle') return <button type="button" onClick={() => { void resolve(); }} className="mt-2 text-xs text-violet-300 underline underline-offset-2 hover:text-white">Resolve against the people/business base</button>;
  if (state.status === 'resolving') return <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-400"><Loader2 className="h-3 w-3 animate-spin" />Resolving…</p>;
  if (state.status === 'failed') return <p className="mt-2 text-xs text-slate-400">{state.message} <button type="button" onClick={() => setState({ status: 'idle' })} className="underline underline-offset-2 hover:text-white">Try again</button></p>;
  return (
    <div className="mt-2 space-y-1.5" aria-label={`Confirm ${target.value}`}>
      <p className="text-xs text-slate-400">{state.resolution.notice}</p>
      <ul className="space-y-1">
        {state.resolution.candidates.map((candidate, index) => (
          <li key={index}>
            <button type="button" onClick={() => onConfirm({ kind: candidate.kind, label: candidate.label, reference: candidate.reference })} className="w-full rounded-md border border-slate-600 px-2 py-1.5 text-left text-xs text-slate-100 hover:border-violet-400">
              <span className="font-semibold">{candidate.label}</span>{candidate.detail && <span className="block text-slate-400">{candidate.detail}</span>}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setState({ status: 'idle' })} className="text-xs text-slate-400 underline underline-offset-2 hover:text-white">None of these</button>
    </div>
  );
}
