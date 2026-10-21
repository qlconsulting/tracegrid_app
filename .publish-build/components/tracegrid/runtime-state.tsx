"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Registry } from "@/lib/tracegrid/runtime/contracts";
import { activeConductorRun, conductorIsLive } from "@/lib/tracegrid/conductor-surface";
import { TraceGridLogo } from "./brand";
import { isStorageRateLimitMessage, readApiJson } from '@/lib/tracegrid/api-response';
type Readiness = { ready: boolean; canConfigure: boolean; canExecute: boolean; dependencies: { id: string; status: string; message: string }[]; providerSmokeTest?: string };
const emptyRegistry: Registry = { connections: [], tools: [], grants: [], agents: [], missions: [], tasks: [], invocations: [], evidence: [], handoffs: [] };
type State = { readiness: Readiness | null; registry: Registry; error: string; loading: boolean; refresh: () => Promise<void> };
const Context = createContext<State & { viewScope: string }>({ readiness: null, registry: emptyRegistry, error: "", loading: true, refresh: async () => undefined, viewScope: 'active' });
export async function runtimeCommand(command: unknown) {
  const response = await fetch("/api/runtime", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) });
  const data = await readApiJson(response, 'The runtime operation is unavailable.');
  window.dispatchEvent(new Event("tracegrid-runtime-updated")); return data;
}
export function RuntimeRegistryProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<State, "refresh">>({ readiness: null, registry: emptyRegistry, error: "", loading: true });
  const [scope,setScope]=useState('active');
  const pending = useRef<Promise<void> | null>(null);
  const refreshRef = useRef<() => Promise<void>>(async () => undefined);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const refresh = useCallback(() => {
    if (pending.current) return pending.current;
    pending.current = (async () => {
      setState(current => current.readiness ? current : { ...current, loading: true });
      try {
        const response = await fetch("/api/runtime?view=registry", { cache: "no-store" });
        const result = await readApiJson(response, 'The durable runtime registry could not be loaded.');
        setState({ readiness: result.readiness, registry: result.registry, error: "", loading: false });
      } catch (failure) {
        const message = failure instanceof Error ? failure.message : "The runtime is unavailable.";
        setState({ readiness: null, registry: emptyRegistry, error: message, loading: false });
        // A tight reload keeps the storage limit closed. Wait, then read once.
        if (isStorageRateLimitMessage(message)) { clearTimeout(retryTimer.current); retryTimer.current = setTimeout(() => { void refreshRef.current(); }, 8000); }
      }
    })().finally(() => { pending.current = null; });
    return pending.current;
  }, []);
  useEffect(() => { refreshRef.current = refresh; }, [refresh]);
  useEffect(() => () => clearTimeout(retryTimer.current), []);
  useEffect(() => { void refresh(); const reload = () => { void refresh(); }; window.addEventListener("tracegrid-runtime-updated", reload); return () => window.removeEventListener("tracegrid-runtime-updated", reload); }, [refresh]);
  useEffect(() => { if (!conductorIsLive(activeConductorRun(state.registry))) return; const timer = setTimeout(() => { void refresh(); }, 3000); return () => clearTimeout(timer); }, [state.registry, refresh]);
  useEffect(()=>{setScope('active');},[state.registry.activeMissionId]);
  const missionId=scope==='active'?state.registry.activeMissionId:scope;
  const matches=(item:{missionId:string})=>item.missionId===missionId;
  const registry=scope==='history'?state.registry:{...state.registry,activeMissionId:missionId??null,missions:state.registry.missions.filter(item=>item.id===missionId),tasks:state.registry.tasks.filter(matches),invocations:state.registry.invocations.filter(matches),evidence:state.registry.evidence.filter(matches),handoffs:state.registry.handoffs.filter(matches),cognitiveRuns:state.registry.cognitiveRuns?.filter(matches),conductorRuns:state.registry.conductorRuns?.filter(item=>item.id===missionId)};
  return <Context.Provider value={{ ...state,registry, refresh, viewScope: scope }}>
    <div className="mb-5 flex items-center gap-3 rounded-[10px] border border-[#252530] bg-[rgba(7,7,11,0.92)] px-4 py-3 text-xs text-slate-400 backdrop-blur-[18px]">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
        <label className="font-mono text-[9px] uppercase tracking-[0.17em] text-[#777789]">Viewing <select aria-label="Mission data view" value={scope} onChange={event=>setScope(event.target.value)} className="ml-2 max-w-64 rounded-md border border-[#30303a] bg-[#111118] p-1.5 font-sans text-xs normal-case tracking-normal text-slate-200"><option value="active">Current session</option><option value="history">All saved records</option>{state.registry.missions.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <span>{scope==='active'?(state.registry.activeMissionId?'Only this session’s mission is shown.':'No mission selected. Start a new mission or choose a saved mission to reference.'):'Saved mission view · your current workspace is unchanged.'}</span>
      </div>
      <TraceGridLogo transparent priority className="ml-auto w-10 sm:w-12" />
    </div>
    {state.error&&<p role="alert" className="mb-4 rounded-lg border border-amber-500/30 p-3 text-sm text-amber-200">{state.error} Records are unavailable in this view; previously saved data has not been deleted.</p>}
    {children}
  </Context.Provider>;
}
export function useRuntimeRegistry() { return useContext(Context); }
export function RuntimeDependencyNotice({ readiness, error }: { readiness: Readiness | null; error?: string }) {
  if (readiness?.ready && !error) return null;
  return <div role="status" className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-4 text-xs text-slate-400"><p className="mb-2 font-medium text-amber-300">{error || "Loading the durable agent workspace…"}</p><ul className="list-disc space-y-1 pl-4">{readiness?.dependencies.map(item => <li key={item.id}>{item.message}</li>)}</ul></div>;
}
