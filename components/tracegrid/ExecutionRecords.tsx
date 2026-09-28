"use client";
import { RenderedToolResult } from './RenderedToolResult';
import { useRuntimeRegistry } from './runtime-state';
import { MissionReport } from './MissionReport';
import { customerText } from '@/lib/tracegrid/runtime/customer-view';

export function ExecutionRecords({ qa = false }: { qa?: boolean }) {
  const { registry, readiness, error } = useRuntimeRegistry();
  const agentName = (id: string) => registry.agents.find(agent => agent.id === id)?.name ?? 'Mission agent';
  return <section className="glass-panel rounded-xl p-5">
    <h2 className="mb-1 text-base font-medium text-white">{qa ? 'Agent Results · Validation & QA/QC' : 'Agent Execution Records'}</h2>
    <p className="mb-4 text-xs text-slate-500">Recorded activity links each result to its mission and participating agent.</p>
    {!readiness?.ready ? <p className="text-xs text-amber-300">{error || 'Saved execution records are unavailable. No collection or validation is being claimed.'}</p> : !registry.invocations.length ? <p className="text-xs text-slate-400">No collection task has run.</p> : <div className="space-y-3">
      {registry.invocations.slice(0, 25).map(run => {
        const handoff = registry.handoffs.find(item => item.invocationId === run.id);
        return <details key={run.id} className="rounded-lg border border-slate-800 bg-slate-950/30 p-3">
          <summary className="cursor-pointer text-sm text-slate-200">{agentName(run.agentId)} · {run.status}<span className="ml-2 text-xs text-slate-500">{run.durationMs == null ? 'Timing pending' : `${(run.durationMs / 1000).toFixed(1)} seconds`}</span></summary>
          <dl className="my-3 grid gap-2 text-xs text-slate-400 sm:grid-cols-2">
            <div><dt className="text-slate-500">Mission</dt><dd>{registry.missions.find(item => item.id === run.missionId)?.name ?? 'Saved mission'}</dd></div>
            <div><dt className="text-slate-500">Started</dt><dd>{new Date(run.startedAt).toLocaleString()}</dd></div>
            <div><dt className="text-slate-500">Finished</dt><dd>{run.finishedAt ? new Date(run.finishedAt).toLocaleString() : 'Awaiting outcome'}</dd></div>
            <div><dt className="text-slate-500">Validation handoff</dt><dd>{handoff?.stage || 'Pending'} · {handoff?.outcome || 'Not recorded'}</dd></div>
          </dl>
          {run.error && <p className="mb-3 text-xs text-amber-300">{customerText(run.error.message)}</p>}
          {run.result !== undefined && <RenderedToolResult value={run.result}/>}
          {registry.evidence.filter(item => item.invocationId === run.id).map(evidence => <p key={evidence.id} className="mt-3 break-all text-xs text-slate-500">Evidence {evidence.id} · {evidence.validation} validation</p>)}
        </details>;
      })}
    </div>}
    {Boolean(registry.conductorRuns?.length) && <div className="mt-5 space-y-3 border-t border-slate-800 pt-5"><h3 className="text-sm text-white">Mission Conductor records</h3>{registry.conductorRuns?.map(run => <details key={run.id} className="rounded border border-slate-800 p-3">
      <summary className="cursor-pointer break-words text-sm text-slate-200">{registry.missions.find(item => item.id === run.id)?.name ?? 'Saved mission'} · {run.status}</summary>
      <div className="mt-3 space-y-3 text-xs text-slate-400"><p>Updated {new Date(run.updatedAt).toLocaleString()}</p>{run.blockers.map((message,index) => <p key={index} className="text-amber-300">{customerText(message)}</p>)}
        <ul className="space-y-1">{run.stages.map(stage => <li key={stage.id}>{stage.label}: {stage.status}{stage.detail && <p className="ml-3 text-slate-500">{customerText(stage.detail)}</p>}</li>)}</ul>
        {run.agents.map(agent => <div key={agent.id} className="rounded border border-slate-800 p-2"><p className="text-slate-300">{agent.name} · {customerText(agent.status)}</p><p className="my-2 whitespace-pre-wrap">{customerText(agent.task)}</p></div>)}
        {run.result && <MissionReport run={run} name={registry.missions.find(item => item.id === run.id)?.name ?? 'Saved mission'}/>}
      </div>
    </details>)}</div>}
  </section>;
}
