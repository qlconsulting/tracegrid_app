"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { type Mission, type SavedBriefing, type SavedPlan } from "@/lib/tracegrid/intelligence-types";
import { initialWorkspace, workspaceSchema, type Workspace } from "@/lib/tracegrid/runtime/persistence-types";
import { RuntimeRegistryProvider } from "./runtime-state";
const Context = createContext<{ workspace: Workspace; ready: boolean; saving: boolean; updateDraft(draft: Mission): void; saveDraft(): Promise<void>; savePlan(plan: SavedPlan): Promise<void>; saveBriefing(briefing: SavedBriefing | null): Promise<void> } | null>(null);
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [workspace, setWorkspace] = useState<Workspace>(initialWorkspace);
  const [ready, setReady] = useState(false); const [saving, setSaving] = useState(false); const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try { const response = await fetch("/api/workspace", { cache: "no-store", signal: controller.signal }); if (!response.ok) throw new Error("The saved workspace could not be loaded. Reload to try again."); setWorkspace(workspaceSchema.parse(await response.json()) as Workspace); setReady(true); }
      catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "The saved workspace is unavailable."); }
    })(); return () => controller.abort();
  }, []);
  async function persist(patch: Partial<Workspace>) {
    if (!ready) throw new Error("Wait for the saved workspace to load."); setSaving(true);
    try {
      const response = await fetch("/api/workspace", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error?.message || "The workspace could not be saved.");
      workspaceSchema.parse(result); setWorkspace(current => ({ ...current, ...patch })); setError(""); window.dispatchEvent(new Event("tracegrid-runtime-updated"));
    } catch (failure) { setError(failure instanceof Error ? failure.message : "The workspace could not be saved."); throw failure; } finally { setSaving(false); }
  }
  return <Context.Provider value={{ workspace, ready, saving, updateDraft: draft => setWorkspace(current => ({ ...current, draft })), saveDraft: () => persist({ draft: workspace.draft }), savePlan: plan => persist({ plan, draft: plan.mission, briefing: null }), saveBriefing: briefing => persist({ briefing }) }}><RuntimeRegistryProvider>{error && <div role="alert" className="fixed right-4 top-4 z-50 max-w-sm rounded-lg border border-red-500/30 bg-slate-950 p-3 text-sm text-red-300">{error}</div>}{children}</RuntimeRegistryProvider></Context.Provider>;
}
export function useWorkspace() { const value = useContext(Context); if (!value) throw new Error("TraceGrid workspace is unavailable."); return value; }
export async function requestIntelligence<T>(operation: "plan" | "briefing", mission?: Mission): Promise<T> {
  const response = await fetch("/api/intelligence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operation, mission }), signal: AbortSignal.timeout(110000) });
  const result = await response.json(); if (!response.ok) throw new Error(result.error ?? "TraceGrid intelligence could not complete the request."); return result;
}
