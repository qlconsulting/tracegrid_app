'use client';
import { useEffect, useState } from 'react';
import { readApiJson } from '@/lib/tracegrid/api-response';

type Candidate = { runId: string; requestId: string; operation: string; startedAt: string; expiredAt: string; preparationStatus: string };
export function IntakeRecovery() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  async function load() {
    const result = await readApiJson<{ candidates: Candidate[] }>(await fetch('/api/intake-recovery', { cache: 'no-store' }), 'Intake recovery status is unavailable.');
    setCandidates(result.candidates); setError('');
  }
  useEffect(() => { void load().catch(failure => setError(failure.message)); }, []);
  async function recover(candidate: Candidate) {
    setBusy(true); setError(''); setNotice('');
    try {
      await readApiJson(await fetch('/api/intake-recovery', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ runId: candidate.runId, reason }) }), 'Recovery could not be confirmed. Refresh the saved status.');
      await load(); setReason(''); setNotice('Expired reservation released. The original result remains unconfirmed. Return to intake and explicitly retry the blocked source review or intake preparation.');
      window.dispatchEvent(new Event('tracegrid-runtime-updated'));
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Recovery is unavailable.'); }
    finally { setBusy(false); }
  }
  return <section id="intake-recovery" aria-label="Intake recovery" className="scroll-mt-6 space-y-3 rounded-xl border border-slate-800 p-5">
    <div className="flex items-center justify-between gap-4"><h2 className="font-medium text-white">Intake recovery</h2><button type="button" disabled={busy} onClick={() => void load().catch(failure => setError(failure.message))} className="text-xs text-cyan-300 underline disabled:opacity-50">Refresh intake recovery</button></div>
    <p className="text-xs leading-5 text-slate-400">An administrator can release an expired review reservation after its recovery window. Recovery preserves the original request and its unconfirmed outcome. It does not retry generation or start a mission.</p>
    {error && <p role="alert" className="text-sm text-amber-300">{error}</p>}{notice && <p role="status" className="text-sm text-cyan-200">{notice}</p>}
    {!error && !candidates.length && <p className="text-xs text-slate-500">No expired intake reservations are awaiting recovery.</p>}
    {candidates.length > 0 && <><label className="block text-xs text-slate-300">Administrator recovery reason<textarea aria-label="Administrator recovery reason" value={reason} onChange={event => setReason(event.target.value)} maxLength={1000} disabled={busy} className="mt-2 min-h-20 w-full rounded border border-slate-700 bg-slate-950 p-3 text-sm text-white" /></label>{candidates.map(candidate => <div key={candidate.runId} className="space-y-2 rounded border border-amber-500/30 p-3 text-xs text-amber-200"><p>{candidate.operation} · started {new Date(candidate.startedAt).toLocaleString()} · {candidate.preparationStatus}</p><p className="break-all text-slate-500">Request {candidate.requestId}</p><button type="button" disabled={busy || reason.trim().length < 12} onClick={() => void recover(candidate)} className="underline disabled:opacity-50">Release expired review</button></div>)}</>}
  </section>;
}
