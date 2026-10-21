'use client';
import { useEffect, useState } from 'react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { readApiJson } from '@/lib/tracegrid/api-response';
import { specificationSteps } from '@/lib/tracegrid/conductor/specification-contract';
import type { AgentMissionDetails } from '@/lib/tracegrid/agent-mission-details.types';

const sections = [['spec', 'Agent specification'], ['doctrine', 'Behavioral doctrine'], ['system', 'System prompt']] as const;
const contentClass = 'max-h-64 overflow-auto whitespace-pre-wrap break-words font-sans text-sm leading-6 text-slate-200';

export function AgentSpecificationPanel({ missionId, agent, historical = false, onClose }: { missionId: string | null; agent: { id: string; name: string } | null; historical?: boolean; onClose: () => void }) {
  const agentId = agent?.id;
  const requestKey = `${missionId ?? ''}:${agentId ?? ''}:${historical}`;
  const [snapshot, setSnapshot] = useState<{ key: string; details: AgentMissionDetails | null; error: string } | null>(null);
  useEffect(() => {
    if (!agentId || !missionId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false, queued = false, ended = false, notifiedEnd = false;
    const schedule = () => { if (!controller.signal.aborted && !ended) timer = setTimeout(() => void load(), 5000); };
    async function load() {
      if (controller.signal.aborted) return;
      if (busy) { queued = true; return; }
      clearTimeout(timer);
      if (document.visibilityState === 'hidden') { schedule(); return; }
      busy = true;
      try {
        const response = await fetch(`/api/agent-mission-details?missionId=${encodeURIComponent(missionId!)}&agentId=${encodeURIComponent(agentId!)}`, { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]) });
        const details = await readApiJson<AgentMissionDetails>(response, 'Mission agent details are unavailable.');
        if (details.mission.id !== missionId || details.agent.id !== agentId) throw new Error('The returned agent details do not match the selected mission.');
        if (controller.signal.aborted) return;
        ended = details.mission.ended;
        setSnapshot({ key: requestKey, details, error: '' });
        if (ended && !historical && !notifiedEnd) { notifiedEnd = true; window.dispatchEvent(new Event('tracegrid-runtime-updated')); }
      } catch (failure) {
        if (!controller.signal.aborted) setSnapshot({ key: requestKey, details: null, error: failure instanceof Error ? failure.message : 'The saved agent details could not be loaded.' });
      } finally {
        busy = false;
        if (!controller.signal.aborted) {
          if (queued) { queued = false; void load(); }
          else schedule();
        }
      }
    }
    const reload = () => { if (!ended) void load(); };
    void load();
    window.addEventListener('focus', reload);
    window.addEventListener('tracegrid-runtime-updated', reload);
    document.addEventListener('visibilitychange', reload);
    return () => { controller.abort(); clearTimeout(timer); window.removeEventListener('focus', reload); window.removeEventListener('tracegrid-runtime-updated', reload); document.removeEventListener('visibilitychange', reload); };
  }, [missionId, agentId, historical, requestKey]);

  const current = snapshot?.key === requestKey ? snapshot : null;
  const noMission = !missionId || Boolean(!historical && current?.details?.mission.ended);
  const details = noMission ? null : current?.details;
  const specification = details?.specification;
  const loading = Boolean(missionId && agentId && !current);
  return <Sheet open={Boolean(agent)} onOpenChange={open => { if (!open) onClose(); }}>
    <SheetContent className="w-full overflow-y-auto border-slate-800 bg-slate-950 text-slate-100 sm:max-w-2xl">
      <SheetHeader><SheetTitle className="text-white">{agent?.name} · Agent details</SheetTitle><SheetDescription className="text-slate-400">{details ? `${historical ? 'Saved mission' : 'Current mission'}: ${details.mission.name}` : 'Configuration and tasks for the selected mission.'}</SheetDescription></SheetHeader>
      <div className="space-y-5 p-5 pt-0">
        {noMission ? <p className="text-sm text-slate-400">No mission is active in this view. Select a saved mission to review its recorded configuration.</p> : loading ? <p role="status" className="text-sm text-slate-400">Loading saved mission details…</p> : current?.error ? <p role="alert" className="text-sm text-amber-200">{current.error}</p> : !details?.agent.assigned ? <p className="text-sm text-slate-400">This agent is not assigned to the selected mission.</p> : <><p className="text-xs text-violet-300">{details.agent.status}</p>{specification && <p className="text-xs text-violet-300">{specification.mode === 'manual' ? 'Inherited from your accepted mission configuration' : 'Standard mission configuration'}</p>}</>}
        {sections.map(([key, label]) => <section key={key} aria-label={label} className="min-w-0 rounded-lg border border-slate-800 p-4"><h3 className="mb-3 text-sm font-semibold text-violet-200">{label}</h3>{specification?.outputs[key] ? <div className={contentClass}>{specification.outputs[key]}</div> : <p className="text-sm text-slate-500">—</p>}</section>)}
        <section aria-label="RAG" className="min-w-0 rounded-lg border border-slate-800 p-4"><h3 className="mb-3 text-sm font-semibold text-violet-200">RAG</h3>
          {!details?.agent.assigned ? <p className="text-sm text-slate-500">—</p> : !details.knowledge ? <p className="text-sm text-slate-500">{historical || details.mission.ended ? 'No RAG snapshot was recorded for this mission.' : 'No RAG snapshot has been recorded for this agent yet.'}</p> : <div className="space-y-3">
            <p className="text-xs text-slate-500">Mission snapshot · {new Date(details.knowledge.capturedAt).toLocaleString()}</p>
            {details.knowledge.protectedReference && <div className="text-sm text-slate-300"><p>{details.knowledge.protectedReference.title} · Version {details.knowledge.protectedReference.version}</p><p className="mt-1 text-xs text-slate-400">Applied server-side. Protected foundation text remains in Admin.</p></div>}
            {details.knowledge.document && <div className={contentClass}>{details.knowledge.document}</div>}
            {details.knowledge.attachments.map((attachment, index) => <details key={`${attachment.name}:${index}`} className="rounded border border-slate-800 p-3"><summary className="cursor-pointer break-words text-sm text-slate-200">{attachment.name}</summary><div className={`mt-3 ${contentClass}`}>{attachment.content}</div></details>)}
            {!details.knowledge.document && !details.knowledge.attachments.length && !details.knowledge.protectedReference && <p className="text-sm text-slate-500">No additional RAG was supplied for this mission.</p>}
          </div>}
        </section>
        <section aria-label="Current mission tasks" className="min-w-0 rounded-lg border border-slate-800 p-4"><h3 className="mb-3 text-sm font-semibold text-violet-200">Current mission tasks</h3>
          {!details?.agent.assigned ? <p className="text-sm text-slate-500">—</p> : <div className="space-y-4">
            {historical && <p className="text-xs text-slate-500">Recorded tasks for {details.mission.name}.</p>}
            <p className="whitespace-pre-wrap break-words text-sm text-slate-200">{details.agent.task || 'No task description recorded.'}</p>
            {details.tasks.length ? <ul className="max-h-80 space-y-3 overflow-y-auto">{details.tasks.map(task => <li key={task.id} className="rounded border border-slate-800 p-3"><p className="whitespace-pre-wrap break-words text-sm text-slate-200">{task.description}</p><p className="mt-1 text-xs capitalize text-violet-300">{task.status}</p>{task.startedAt && <p className="mt-1 text-xs text-slate-500">Started {new Date(task.startedAt).toLocaleString()}{task.finishedAt ? ` · Finished ${new Date(task.finishedAt).toLocaleString()}` : ''}</p>}</li>)}</ul> : <p className="text-xs text-slate-500">No execution tasks have been recorded yet.</p>}
          </div>}
        </section>
        {specification?.state && <details className="rounded-lg border border-slate-700 p-4"><summary className="cursor-pointer text-sm text-slate-200">Applied configuration selections</summary><div className="mt-4 space-y-5">{specificationSteps.map(section => <section key={section.key}><h3 className="mb-2 text-sm font-medium text-violet-300">{section.label}</h3><dl className="space-y-2">{section.fields.map(field => { const value = (specification.state![section.key] as Record<string, unknown>)[field.key]; return <div key={field.key}><dt className="text-xs text-slate-500">{field.label}</dt><dd className="whitespace-pre-wrap break-words text-sm text-slate-200">{Array.isArray(value) ? value.join(', ') : String(value || '—')}</dd></div>; })}</dl></section>)}</div></details>}
      </div>
    </SheetContent>
  </Sheet>;
}
