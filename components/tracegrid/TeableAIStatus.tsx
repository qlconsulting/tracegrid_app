"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

type Status = { enabled?: boolean; billing?: string; modelLabel?: string; error?: string };

export function TraceGridAIStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/intelligence", { signal: controller.signal })
      .then(response => response.json())
      .then(setStatus)
      .catch(error => { if (error.name !== "AbortError") setStatus({ error: "Unable to check TraceGrid intelligence." }); });
    return () => controller.abort();
  }, [attempt]);
  const available = status?.enabled && status.billing === "tracegrid-axiomforge";

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 transition-colors hover:bg-slate-800/30">
      <div className="flex items-center gap-4">
        <span className={`h-2 w-2 rounded-full ${available ? 'bg-green-500' : 'bg-amber-500'}`} />
        <div>
          <span className="font-medium text-slate-200">TraceGrid intelligence</span>
          <p className="mt-1 text-xs text-slate-500">{status?.error || status?.modelLabel || "Checking AI availability…"}</p>
        </div>
      </div>
      <div className="flex items-center gap-6">
        <span className="text-sm text-slate-400">{available ? "AxiomForge" : "—"}</span>
        <span className={`rounded-sm border bg-slate-900 px-2 py-1 text-sm ${available ? 'border-green-500/30 text-green-400' : 'border-amber-500/30 text-amber-400'}`}>
          {available ? "Operational" : status ? "Unavailable" : "Checking"}
        </span>
        <button aria-label="Refresh TraceGrid intelligence status" onClick={() => { setStatus(null); setAttempt(value => value + 1); }} className="text-slate-500 hover:text-white"><RefreshCw size={16} className={!status ? "animate-spin" : ""} /></button>
      </div>
    </div>
  );
}
