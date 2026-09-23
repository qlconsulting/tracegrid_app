"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Registry } from "@/lib/tracegrid/runtime/contracts";
type Readiness = { ready: boolean; canConfigure: boolean; canExecute: boolean; dependencies: { id: string; status: string; message: string }[]; providerSmokeTest?: string };
const emptyRegistry: Registry = { connections: [], tools: [], grants: [], agents: [], missions: [], tasks: [], invocations: [], evidence: [], handoffs: [] };
type State = { readiness: Readiness | null; registry: Registry; error: string; loading: boolean; refresh: () => Promise<void> };
const Context = createContext<State>({ readiness: null, registry: emptyRegistry, error: "", loading: true, refresh: async () => undefined });
export async function runtimeCommand(command: unknown) {
  const response = await fetch("/api/runtime", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) });
  const data = await response.json(); if (!response.ok) throw new Error(data.error?.message ?? "The runtime operation is unavailable.");
  window.dispatchEvent(new Event("tracegrid-runtime-updated")); return data;
}
export function RuntimeRegistryProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<State, "refresh">>({ readiness: null, registry: emptyRegistry, error: "", loading: true });
  const pending = useRef<Promise<void> | null>(null);
  const refresh = useCallback(() => {
    if (pending.current) return pending.current;
    pending.current = (async () => {
      setState(current => ({ ...current, loading: true }));
      try {
        const response = await fetch("/api/runtime?view=registry", { cache: "no-store" });
        if (!response.ok) throw new Error("The durable runtime registry could not be loaded.");
        const result = await response.json();
        setState({ readiness: result.readiness, registry: result.registry, error: "", loading: false });
      } catch (failure) { setState({ readiness: null, registry: emptyRegistry, error: failure instanceof Error ? failure.message : "The runtime is unavailable.", loading: false }); }
    })().finally(() => { pending.current = null; });
    return pending.current;
  }, []);
  useEffect(() => { void refresh(); const reload = () => { void refresh(); }; window.addEventListener("tracegrid-runtime-updated", reload); return () => window.removeEventListener("tracegrid-runtime-updated", reload); }, [refresh]);
  return <Context.Provider value={{ ...state, refresh }}>{children}</Context.Provider>;
}
export function useRuntimeRegistry() { return useContext(Context); }
export function RuntimeDependencyNotice({ readiness, error }: { readiness: Readiness | null; error?: string }) {
  if (readiness?.ready && !error) return null;
  return <div role="status" className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-4 text-xs text-slate-400"><p className="mb-2 font-medium text-amber-300">{error || "Loading the durable agent workspace…"}</p><ul className="list-disc space-y-1 pl-4">{readiness?.dependencies.map(item => <li key={item.id}>{item.message}</li>)}</ul></div>;
}
