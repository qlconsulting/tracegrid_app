"use client";

import { useCallback, useEffect, useState } from "react";
import type { Registry } from "@/lib/tracegrid/runtime/contracts";

type Readiness = { ready: boolean; canConfigure: boolean; canExecute: boolean; dependencies: { id: string; status: string; message: string }[]; providerSmokeTest?: string };
const emptyRegistry: Registry = { connections: [], tools: [], grants: [], agents: [], missions: [], tasks: [], invocations: [], evidence: [], handoffs: [] };

export async function runtimeCommand(command: unknown) {
  const response = await fetch("/api/runtime", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message ?? "The runtime operation is unavailable.");
  return data;
}
export function useRuntimeRegistry() {
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [registry, setRegistry] = useState<Registry>(emptyRegistry);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/runtime", { cache: "no-store" });
      if (!response.ok) throw new Error("Runtime availability could not be checked.");
      const availability = await response.json() as Readiness;
      setReadiness(availability);
      if (availability.ready) {
        const state = await fetch("/api/runtime?view=registry", { cache: "no-store" });
        const result = await state.json();
        if (!state.ok) throw new Error(result.error?.message ?? "The durable registry is unavailable.");
        setRegistry(result);
      } else { setRegistry(emptyRegistry); }
      setError("");
    } catch (failure) {
      setRegistry(emptyRegistry);
      setReadiness(null);
      setError(failure instanceof Error ? failure.message : "The runtime is unavailable.");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  return { readiness, registry, error, loading, refresh };
}
export function RuntimeDependencyNotice({ readiness, error }: { readiness: Readiness | null; error?: string }) {
  if (readiness?.ready && !error) return null;
  return (
    <div role="status" className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-4 text-xs text-slate-400">
      <p className="mb-2 font-medium text-amber-300">{error || "Agent execution is unavailable until its dependencies are connected."}</p>
      <ul className="list-disc space-y-1 pl-4">{readiness?.dependencies.map(item => <li key={item.id}>{item.message}</li>)}</ul>
    </div>
  );
}
