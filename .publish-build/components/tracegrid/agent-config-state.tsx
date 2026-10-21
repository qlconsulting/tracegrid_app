"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
export function useAgentConfiguration(section: string) {
  const [saved, setSaved] = useState<Record<string, unknown>>({}); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(""); const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try { const response = await fetch(`/api/agent-configuration?section=${encodeURIComponent(section)}`, { cache: "no-store" }); if (!response.ok) throw new Error("Agent configuration could not be loaded."); setSaved(await response.json()); setError(""); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Configuration is unavailable."); } finally { setLoading(false); }
  }, [section]);
  useEffect(() => { void load(); }, [load]);
  async function save(agentId: string, value: unknown) {
    setBusy(agentId);
    try { const response = await fetch("/api/agent-configuration", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agentId, section, value }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error?.message || "Configuration could not be saved."); setSaved(current => ({ ...current, [agentId]: result.value })); setError(""); toast.success("Agent configuration saved to TraceGrid."); }
    catch (failure) { const message = failure instanceof Error ? failure.message : "Configuration could not be saved."; setError(message); toast.error(message); } finally { setBusy(""); }
  }
  return { saved, loading, busy, error, save };
}
