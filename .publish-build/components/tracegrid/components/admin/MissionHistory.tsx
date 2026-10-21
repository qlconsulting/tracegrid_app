'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { History, RefreshCw } from 'lucide-react';

type SavedMission = { id: string; name: string; status: string; updatedAt: string };

export function MissionHistory() {
  const [missions, setMissions] = useState<SavedMission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    window.addEventListener('tracegrid-mission-updated', refresh);
    window.addEventListener('tracegrid-workspace-updated', refresh);
    return () => {
      window.removeEventListener('tracegrid-mission-updated', refresh);
      window.removeEventListener('tracegrid-workspace-updated', refresh);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void fetch('/api/missions', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || 'Mission history could not be loaded.');
        if (!controller.signal.aborted) setMissions(data.missions);
      })
      .catch(failure => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Mission history could not be loaded.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);

  return (
    <section aria-label="Mission history" className="rounded-3xl border border-slate-700/50 bg-slate-950/40 p-5 sm:p-6">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 font-medium text-white"><History className="h-4 w-4 text-violet-300" />Mission history</h2>
          <p className="mt-2 text-xs leading-5 text-slate-400">Cancelled missions are saved here with their inputs, agent output, and collected evidence. Open any saved mission to review it without changing the active workspace.</p>
        </div>
        <button type="button" aria-label="Refresh mission history" disabled={loading} onClick={() => setRevision(value => value + 1)} className="shrink-0 rounded-lg border border-slate-700 p-2 text-slate-400 hover:text-white disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
      {loading && <p role="status" className="text-sm text-slate-400">Loading saved missions…</p>}
      {error && <p role="alert" className="mb-3 text-sm text-amber-200">{error} Use Refresh to try again.</p>}
      {!loading && !error && missions.length === 0 && <p className="text-sm text-slate-500">No saved missions yet.</p>}
      <div className="space-y-2">
        {missions.map(run => (
          <Link key={run.id} href={`/mission?run=${encodeURIComponent(run.id)}`} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 p-3 text-left transition-colors hover:border-violet-500/40 hover:bg-violet-500/5">
            <span className="min-w-0 break-words text-sm text-slate-200">{run.name}</span>
            <span className="text-xs text-slate-400">{run.status} · {new Date(run.updatedAt).toLocaleString()}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
