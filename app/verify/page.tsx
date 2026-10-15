'use client';
import { useState } from 'react';
import { AuthorizationFrame } from '@/components/tracegrid/authorization-screen';

/*
 * Verify a TraceGrid document. Public: anyone who receives a TraceGrid PDF can confirm TraceGrid issued it and that it
 * has not changed since. The file is sent only to be fingerprinted and is not stored.
 */

type Result = { genuine: true; documentId: string; surface: string; issuedAt: string; signed: boolean; userWritten: boolean; fingerprint: string } | { genuine: false; fingerprint: string };
const SURFACES: Record<string, string> = {
  'mission-report': 'mission report', 'workspace-briefing': 'workspace briefing', 'information-domain': 'Information Domain Analysis',
  'intelligence-information-report': 'Intelligence Information Report', 'grid-media-review': 'Grid media review', 'writing-studio': 'Writing Studio document',
};

export default function VerifyPage() {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');

  async function check(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError(''); setResult(null); setName(file.name);
    try {
      // TraceGrid issues documents of up to 24 MB, the largest file the check accepts.
      if (file.size > 24 * 1024 * 1024) throw new Error('Choose a PDF of 24 MB or less.');
      const response = await fetch('/api/reports/verify', { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file, cache: 'no-store' });
      const data = await response.json() as Result & { error?: { message?: string } };
      if (!response.ok) throw new Error(data.error?.message ?? 'The document could not be checked.');
      setResult(data);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The document could not be checked.');
    } finally { setBusy(false); }
  }

  return <AuthorizationFrame description="Verify a TraceGrid document">
    <div className="space-y-4 text-sm text-slate-300">
      <p>Choose a PDF to confirm that TraceGrid issued it and that it has not been changed since. The file is checked by its fingerprint and is not stored.</p>
      <label className="block cursor-pointer rounded-lg border border-dashed border-violet-500/40 bg-violet-500/5 p-4 text-center hover:bg-violet-500/10">
        <span className="font-medium text-violet-200">{busy ? 'Checking…' : 'Choose a PDF'}</span>
        <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={busy} onChange={event => { void check(event.target.files?.[0]); event.target.value = ''; }} />
      </label>
      <div aria-live="polite" className="space-y-2">
        {error && <p role="alert" className="text-amber-200">{error}</p>}
        {result?.genuine && <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-emerald-100">
          <p className="font-semibold">Genuine and unaltered</p>
          <p>{name} is TraceGrid document {result.documentId}, {result.userWritten ? 'a' : 'a TraceGrid-generated'} {SURFACES[result.surface] ?? 'TraceGrid document'}{result.userWritten ? ' composed by a TraceGrid user and issued by TraceGrid' : ', issued'} {result.issuedAt} UTC{result.signed ? ' and certified with the TraceGrid signing certificate' : ''}. It has not been changed since.</p>
          {result.userWritten && <p>TraceGrid did not write or verify what this document says; it certifies only that the file is exactly as issued.</p>}
        </div>}
        {result && !result.genuine && <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-red-100">
          <p className="font-semibold">Not a TraceGrid document as issued</p>
          <p>{name} does not match any document TraceGrid issued. It may have been edited or re-saved, or it did not come from TraceGrid.</p>
        </div>}
      </div>
    </div>
  </AuthorizationFrame>;
}
