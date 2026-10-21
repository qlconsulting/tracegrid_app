'use client';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Mail } from 'lucide-react';
import { MAX_EMAILED_PDF_BYTES, MAX_RECIPIENTS, recipientsProblem, splitRecipients, type EmailOutcome } from '@/lib/tracegrid/report-delivery/contract';
import type { ReportPdf } from '@/lib/tracegrid/report-file';

/*
 * Email a copy of a TraceGrid report (owner request, 2026-10-15). The server emails the protected PDF exactly as
 * TraceGrid issued it to this account, to up to three addresses, each in a message of its own.
 */

const field = 'mt-1.5 w-full rounded-lg border border-slate-700/70 bg-white/[0.03] px-3 py-2 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50';
const size = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** The signed-in account's address and whether reports can be emailed here, asked when it is needed. */
export function useEmailAccount(active: boolean) {
  const [account, setAccount] = useState<{ email: string; configured: boolean } | null>(null);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    fetch('/api/report-deliveries', { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!controller.signal.aborted && data?.account) setAccount(data.account); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [active]);
  return account;
}

/** The addresses field used wherever TraceGrid emails a report. */
export function RecipientsField({ value, onChange, disabled, label = 'Email to' }: { value: string; onChange: (value: string) => void; disabled?: boolean; label?: string }) {
  const id = useId();
  const problem = value.trim() ? recipientsProblem(value) : '';
  return <div>
    <label htmlFor={id} className="block text-xs font-semibold text-slate-300">{label}</label>
    <input id={id} type="text" inputMode="email" autoComplete="email" value={value} disabled={disabled} onChange={event => onChange(event.target.value)} placeholder="name@example.org, colleague@example.org" aria-invalid={Boolean(problem)} aria-describedby={`${id}-help`} className={field} />
    <p id={`${id}-help`} className={`mt-1.5 text-xs leading-5 ${problem ? 'text-amber-200' : 'text-slate-500'}`}>{problem || `Up to ${MAX_RECIPIENTS} addresses, separated by commas. Each gets a message of its own with the protected PDF attached, so no recipient sees another's address.`}</p>
  </div>;
}

/** What one email attempt did, in a sentence. */
export function emailSummary(email: EmailOutcome) {
  const sent = email.sent.join(', '), missed = email.notSent.join(', ');
  if (email.status === 'sent') return `Sent to ${sent}.${missed ? ` Not sent to ${missed}${email.message ? `: ${email.message}` : '.'}` : ''}`;
  if (email.status === 'too-large') return `The report was too large to attach; ${sent} ${email.sent.length === 1 ? 'was' : 'were'} told it was issued.`;
  if (email.status === 'uncertain') return `The email service did not confirm the message${email.notSent.length === 1 ? '' : 's'}; ${missed} may or may not have received it.`;
  return email.message ? `Not sent: ${email.message}` : 'The email was not sent.';
}

/**
 * "Email a copy": a button that opens a small form beside it. `report` is the PDF already issued; `prepare` issues it
 * when the page holds only its content (a composed document), and runs when the form is sent.
 */
export function EmailReport({ report, prepare, disabled, className = '', buttonClassName, iconOnly = false, align = 'left' }: {
  report?: ReportPdf | null; prepare?: () => Promise<ReportPdf>; disabled?: boolean; className?: string;
  /** The button's look where it sits among another surface's controls. */
  buttonClassName?: string; iconOnly?: boolean; align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const account = useEmailAccount(open);
  const filled = useRef(false), panel = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (account?.email && !filled.current && !to) { filled.current = true; setTo(account.email); } }, [account, to]);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) setOpen(false); };
    const outside = (event: PointerEvent) => { if (!busy && panel.current && !panel.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', outside);
    return () => { document.removeEventListener('keydown', close); document.removeEventListener('pointerdown', outside); };
  }, [open, busy]);
  const problem = recipientsProblem(to);
  const tooLarge = report && report.blob.size > MAX_EMAILED_PDF_BYTES;

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy || problem) return;
    setBusy(true); setStatus(null);
    try {
      const pdf = report ?? await prepare?.();
      if (!pdf) throw new Error('The report is not ready yet.');
      if (pdf.blob.size > MAX_EMAILED_PDF_BYTES) throw new Error(`This report is ${size(pdf.blob.size)}; an email can carry ${size(MAX_EMAILED_PDF_BYTES)}. Download it instead.`);
      const form = new FormData();
      form.set('file', new File([pdf.blob], pdf.filename, { type: 'application/pdf' }));
      form.set('recipients', splitRecipients(to).join(','));
      form.set('title', pdf.title);
      const response = await fetch('/api/report-deliveries', { method: 'POST', body: form, cache: 'no-store' });
      const data = await response.json().catch(() => null) as { email?: EmailOutcome; error?: { message?: string } } | null;
      if (data?.email) setStatus({ tone: data.email.status === 'sent' && !data.email.notSent.length ? 'ok' : 'warn', text: emailSummary(data.email) });
      else throw new Error(data?.error?.message ?? 'The report could not be emailed. Nothing was sent.');
    } catch (failure) {
      setStatus({ tone: 'warn', text: failure instanceof Error ? failure.message : 'The report could not be emailed. Nothing was sent.' });
    } finally { setBusy(false); }
  }

  return <div ref={panel} className={`relative inline-block ${className}`}>
    <button type="button" onClick={() => { setOpen(value => !value); setStatus(null); }} disabled={disabled} aria-expanded={open} aria-haspopup="dialog" aria-label={iconOnly ? 'Email a copy' : undefined} title={iconOnly ? 'Email a copy' : undefined}
      className={buttonClassName ?? 'inline-flex items-center gap-1.5 rounded-lg border border-violet-500/30 px-3 py-1.5 text-xs text-violet-200 hover:border-violet-400/60 disabled:opacity-50'}>
      <Mail className={iconOnly ? 'size-4' : 'h-3.5 w-3.5'} />{iconOnly ? null : 'Email a copy'}
    </button>
    {open && <form onSubmit={send} role="dialog" aria-label="Email this report" className={`absolute top-full z-50 mt-2 w-[min(26rem,calc(100vw-2rem))] space-y-3 rounded-xl border border-slate-700/70 bg-[#0d0c14] p-4 text-left font-sans shadow-2xl shadow-black/50 ${align === 'right' ? 'right-0' : 'left-0'}`}>
      <p className="text-sm font-semibold text-white">Email a copy</p>
      <RecipientsField value={to} onChange={setTo} disabled={busy} />
      {tooLarge && <p className="text-xs text-amber-200">This report is {size(report.blob.size)}; an email can carry {size(MAX_EMAILED_PDF_BYTES)}. Download it instead.</p>}
      {account && !account.configured && <p className="text-xs text-amber-200">Email delivery is not set up for this deployment yet, so reports cannot be emailed.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy || Boolean(problem) || Boolean(tooLarge) || account?.configured === false} className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{busy ? 'Sending…' : 'Send'}</button>
        <button type="button" onClick={() => setOpen(false)} disabled={busy} className="rounded-lg border border-slate-600 px-3 py-2 text-xs text-slate-300 hover:border-slate-400 disabled:opacity-40">Close</button>
      </div>
      {status && <p role="status" className={`text-xs leading-5 ${status.tone === 'ok' ? 'text-emerald-200' : 'text-amber-200'}`}>{status.text}</p>}
    </form>}
  </div>;
}
