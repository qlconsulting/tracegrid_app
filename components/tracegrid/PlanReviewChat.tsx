'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { LoaderCircle, Send } from 'lucide-react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import { missionCommand } from '@/components/tracegrid/MissionConsole';
import type { MissionView } from '@/lib/tracegrid/conductor/interactive';

export function PlanReviewChat({ runId }: { runId?: string }) {
  const [view, setView] = useState<MissionView | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (!runId) { setView(null); return; }
    const response = await fetch(`/api/missions?runId=${encodeURIComponent(runId)}`, { cache: 'no-store' });
    const next = await response.json();
    if (!response.ok) throw new Error(next.error?.message ?? 'The collection plan could not be loaded.');
    setView(next as MissionView);
  }, [runId]);
  useEffect(() => {
    let stopped = false;
    void refresh().catch(failure => { if (!stopped) setError(failure instanceof Error ? failure.message : 'The collection plan could not be loaded.'); });
    const reload = () => { void refresh().catch(() => undefined); };
    window.addEventListener('tracegrid-runtime-updated', reload);
    return () => { stopped = true; window.removeEventListener('tracegrid-runtime-updated', reload); };
  }, [refresh]);
  const waiting = view?.execution === 'plan-review';
  async function send() {
    if (!runId || !waiting || busy || draft.trim().length < 1) return;
    setBusy(true); setError('');
    const message = draft.trim();
    try {
      setView(await missionCommand({ action: 'plan-message', runId, commandId: crypto.randomUUID(), message }));
      setDraft('');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The Mission Conductor could not review that change.'); }
    finally { setBusy(false); }
  }
  async function accept() {
    if (!runId || !waiting || busy) return;
    setBusy(true); setError('');
    try {
      let next = await missionCommand({ action: 'accept-plan', runId });
      setView(next);
      while (next.execution === 'ready') {
        next = await missionCommand({ action: 'advance', runId, commandId: crypto.randomUUID() });
        setView(next);
      }
      window.dispatchEvent(new Event('tracegrid-runtime-updated'));
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The collection plan could not be accepted.'); }
    finally { setBusy(false); }
  }
  return <GlassPanel className="border-l-4 border-l-violet-400 p-5">
    <h3 className="font-semibold text-white">Review the collection plan with the Mission Conductor</h3>
    <p className="mt-1 text-xs leading-5 text-slate-400">{waiting ? 'The planning agent drafted this plan and the Mission Conductor reviewed it. Chat about changes, then accept it. Agents are tasked only after you accept.' : runId ? 'This chat stays here for the active mission. It opens for changes when a collection plan is waiting for you.' : 'Start a mission to review its collection plan here before agents are tasked.'}</p>
    {!runId && <Link href="/mission" className="mt-3 inline-block text-sm text-cyan-300">Open mission intake</Link>}
    {view?.plan && <ul className="mt-4 space-y-2">{view.plan.tasks.map(task => <li key={`${task.agentId}:${task.toolId}:${task.task}`} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3 text-xs text-slate-300"><span className="font-medium text-white">{task.agentId}</span> · {task.sources.join(', ')}<p className="mt-1 leading-5">{task.task}</p></li>)}</ul>}
    {view?.plan?.gaps?.length ? <p className="mt-3 text-xs text-amber-200">{view.plan.gaps.join(' ')}</p> : null}
    <div className="mt-4 max-h-72 space-y-2 overflow-auto" aria-live="polite">
      {(view?.planChat ?? []).map((message, index) => <p key={`${message.at}:${index}`} className={`whitespace-pre-wrap rounded-lg border p-3 text-sm leading-6 ${message.role === 'user' ? 'border-violet-500/30 bg-violet-500/10 text-slate-100' : 'border-slate-800 text-slate-300'}`}><span className="mb-1 block text-[10px] font-semibold uppercase tracking-widest text-violet-300">{message.role === 'user' ? 'You' : 'Mission Conductor'}</span>{message.content}</p>)}
    </div>
    {error && <p role="alert" className="mt-3 text-sm text-amber-200">{error}</p>}
    <label className="mt-4 block text-xs text-slate-400" htmlFor="plan-review-message">Message the Mission Conductor</label>
    <textarea id="plan-review-message" value={draft} maxLength={4000} disabled={!waiting || busy} onChange={event => setDraft(event.target.value)} placeholder={waiting ? 'Ask for a source, agent, or task change…' : 'Chat opens when a plan is waiting for review.'} className="mt-2 min-h-24 w-full rounded-lg border border-slate-700 bg-slate-950/50 p-3 text-sm text-white outline-none placeholder:text-slate-600 disabled:opacity-60" />
    <div className="mt-3 flex flex-wrap gap-3">
      <button type="button" disabled={!waiting || busy || draft.trim().length < 1} onClick={() => void send()} className="inline-flex items-center gap-2 rounded-lg border border-violet-400/40 px-4 py-2 text-sm text-violet-200 disabled:opacity-50">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Send size={14} />}Send</button>
      <button type="button" disabled={!waiting || busy} onClick={() => void accept()} className="rounded-lg bg-cyan-600 px-4 py-2 text-sm text-white disabled:opacity-50">Accept collection plan</button>
    </div>
  </GlassPanel>;
}
