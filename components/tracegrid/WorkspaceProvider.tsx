"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { z } from "zod";
import { briefingSchema, emptyMission, missionDraftSchema, missionSchema, planSchema, type Mission, type SavedBriefing, type SavedPlan } from "@/lib/tracegrid/intelligence-types";

const metadataSchema = {
  generatedAt: z.string(), modelLabel: z.string(), billing: z.literal("teable-credits"),
};
const workspaceSchema = z.object({
  draft: missionDraftSchema,
  plan: z.object({ ...metadataSchema, result: planSchema, mission: missionSchema }).nullable(),
  briefing: z.object({ ...metadataSchema, result: briefingSchema, missionName: z.string(), evidenceMode: z.literal("supplied-demo") }).nullable(),
});
type Workspace = z.infer<typeof workspaceSchema>;
const initialWorkspace: Workspace = { draft: emptyMission, plan: null, briefing: null };
const storageKey = "tracegrid-workspace-v1";
const WorkspaceContext = createContext<{
  workspace: Workspace;
  ready: boolean;
  updateDraft: (draft: Mission) => void;
  savePlan: (plan: SavedPlan) => void;
  saveBriefing: (briefing: SavedBriefing | null) => void;
} | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [workspace, setWorkspace] = useState<Workspace>(initialWorkspace);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = workspaceSchema.safeParse(JSON.parse(saved));
        if (parsed.success) setWorkspace(parsed.data);
      }
    } catch { /* The workspace remains usable when browser storage is unavailable. */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(storageKey, JSON.stringify(workspace)); }
    catch { /* Keep working in memory when storage is unavailable or full. */ }
  }, [workspace, ready]);

  return (
    <WorkspaceContext.Provider value={{
      workspace, ready,
      updateDraft: draft => setWorkspace(current => ({ ...current, draft })),
      savePlan: plan => setWorkspace(current => ({ ...current, plan, draft: plan.mission, briefing: null })),
      saveBriefing: briefing => setWorkspace(current => ({ ...current, briefing })),
    }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("TraceGrid workspace is unavailable.");
  return context;
}

export async function requestIntelligence<T>(operation: "plan" | "briefing", mission?: Mission): Promise<T> {
  const response = await fetch("/api/intelligence", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operation, mission }),
    signal: AbortSignal.timeout(110000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Teable AI could not complete the request.");
  return result;
}
