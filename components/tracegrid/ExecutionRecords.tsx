"use client";

import { useRuntimeRegistry } from "./runtime-state";

export function ExecutionRecords({ qa = false }: { qa?: boolean }) {
  const { registry, readiness, error } = useRuntimeRegistry();
  return (
    <section className="glass-panel rounded-xl p-5">
      <h2 className="mb-1 text-base font-medium text-white">{qa ? "Agent Results · Validation & QA/QC" : "Agent Execution Records"}</h2>
      <p className="mb-4 text-xs text-slate-500">Every result retains its mission, task, assigned agent, connection, tool, and execution reference.</p>
      {!readiness?.ready ? <p className="text-xs text-amber-300">{error || "Durable execution records are unavailable. No external collection or validation is being claimed."}</p> : !registry.invocations.length ? <p className="text-xs text-slate-400">No provider or MCP task has run.</p> : <div className="space-y-3">
        {registry.invocations.slice(0, 25).map(run => {
          const handoff = registry.handoffs.find(item => item.invocationId === run.id);
          return <details key={run.id} className="rounded-lg border border-slate-800 bg-slate-950/30 p-3">
            <summary className="cursor-pointer text-sm text-slate-200">{run.taskId} · {run.status} <span className="ml-2 text-xs text-slate-500">{run.agentId} · {run.durationMs == null ? 'Timing pending' : `${run.durationMs}ms`}</span></summary>
            <dl className="my-3 grid gap-2 text-xs text-slate-400 sm:grid-cols-2">
              <div><dt className="text-slate-500">Mission</dt><dd>{run.missionId}</dd></div><div><dt className="text-slate-500">Connection / tool</dt><dd className="break-all">{run.connectionId} / {run.toolId}</dd></div>
              <div><dt className="text-slate-500">Invocation</dt><dd className="break-all">{run.id}</dd></div><div><dt className="text-slate-500">External reference</dt><dd>{run.externalRequestReference || 'Not supplied by provider'}</dd></div>
              <div><dt className="text-slate-500">Started / finished</dt><dd>{run.startedAt} / {run.finishedAt || 'In progress'}</dd></div><div><dt className="text-slate-500">Validation / QA handoff</dt><dd>{handoff?.stage || 'Pending'} · {handoff?.outcome || 'Not recorded'}</dd></div>
            </dl>
            {run.learningReview && <div className="mb-3 rounded border border-purple-500/20 p-3 text-xs text-slate-400"><p className="text-purple-300">Mandatory learning review completed</p><p className="mt-1">{new Date(run.learningReview.reviewedAt).toLocaleString()} · {run.learningReview.successCount} successful and {run.learningReview.failureCount} failed methods reviewed</p><p>{run.learningReview.reusedSuccessKey ? 'Matched a proven success template.' : 'No exact success template matched.'}</p>{run.conductorReview && <p>Mission Conductor oversight reviewed.</p>}<p className="break-all">Method: {run.learningReview.methodKey}</p></div>}
            {run.error && <p className="mb-3 text-xs text-red-300">{run.error.code}: {run.error.message}</p>}
            {run.result !== undefined && <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md bg-slate-900 p-3 text-xs text-slate-300">{JSON.stringify(run.result, null, 2)}</pre>}
            {registry.evidence.filter(item => item.invocationId === run.id).map(evidence => <p key={evidence.id} className="mt-3 break-all text-xs text-slate-500">Evidence {evidence.id} · {evidence.validation} validation · SHA-256 {evidence.digest}</p>)}
          </details>;
        })}
      </div>}
      {Boolean(registry.conductorRuns?.length) && <div className="mt-5 space-y-3 border-t border-slate-800 pt-5"><h3 className="text-sm text-white">Mission Conductor records</h3><p className="text-xs text-slate-500">TraceGrid stores missions started here or received from StratSight, including evidence, diagnostics and learning.</p>{registry.conductorRuns?.map(run => <details key={run.id} className="rounded border border-slate-800 p-3"><summary className="cursor-pointer break-all text-sm text-slate-200">{run.id} · {run.status}</summary><div className="mt-3 space-y-3 text-xs text-slate-400"><p>Created {run.createdAt} · Updated {run.updatedAt}</p><p className="break-all">Request: {run.requestId}</p>{run.blockers.map((message,index)=><p key={index} className="text-amber-300">{message}</p>)}<ul className="space-y-1">{run.stages.map(stage=><li key={stage.id}>{stage.label}: {stage.status}{stage.detail&&<p className="ml-3 text-slate-500">{stage.detail}</p>}</li>)}</ul>{run.agents.map(agent=><details key={agent.id} className="rounded border border-slate-800 p-2"><summary className="cursor-pointer text-slate-300">{agent.name} · {agent.status}</summary><p className="my-2 whitespace-pre-wrap">{agent.task}</p><p className="break-all">Tools: {agent.toolIds.join(', ') || 'Cognitive stage only'}</p>{agent.artifacts&&<pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(agent.artifacts,null,2)}</pre>}</details>)}{run.result&&<><p>QA/QC: {run.result.qa.status} · {run.result.qa.reviewedAt || 'Not reviewed'}</p><pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-900 p-3">{JSON.stringify(run.result,null,2)}</pre></>}</div></details>)}</div>}
      {!qa && Boolean(registry.cognitiveRuns?.length) && <div className="mt-5 space-y-3 border-t border-slate-800 pt-5"><h3 className="text-sm text-white">Agent reasoning & generation runs</h3>{registry.cognitiveRuns.map(run => <details key={run.id} className="rounded border border-slate-800 p-3"><summary className="cursor-pointer text-sm text-slate-200">{registry.agents.find(agent => agent.id === run.agentId)?.name ?? run.agentId} · {run.status}</summary><div className="mt-3 space-y-2 text-xs text-slate-400"><p>{run.method.approach}</p><p>Reviewed {run.review.successCount} successful and {run.review.failureCount} failed methods before execution.</p><p className="break-all">Run: {run.id} · Method: {run.review.methodKey}</p>{run.error && <p className="text-red-300">{run.error}</p>}</div></details>)}</div>}
    </section>
  );
}
