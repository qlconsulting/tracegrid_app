'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Link2, Loader2, Mail, Search, Square } from 'lucide-react';
import { ReportDocument } from '@/components/tracegrid/ReportDocument';
import { RecipientsField, emailSummary } from '@/components/tracegrid/EmailReport';
import { DEPTH_LABELS, LANE_LABELS, LANES, MODE_LABELS, PLATFORM_LABELS, RESEARCH_DEPTHS, RESEARCH_PLATFORMS, RUN_CEILING_MS, SOCIAL_RESEARCH_RULES, SOURCE_LIMITS, platformOfUrl, publicUrl, type Lane, type ProgressEvent, type ResearchDepth, type ResearchMode, type ResearchPlatform } from '@/lib/tracegrid/analyst/social-research/contract';
import { recipientsProblem, splitRecipients, type DeliveryView } from '@/lib/tracegrid/report-delivery/contract';
import { cancelEmailedRun, dismissEmailedRun, queueEmailedRun, startRun, stopRun, updateDraft, useFollowDeliveries, useOpenDeliveries, useSocialResearchRun, type Draft } from './run-store';

const CEILING_MINUTES = Math.round(RUN_CEILING_MS / 60_000);
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const input = 'mt-2 w-full rounded-xl border border-slate-700/60 bg-white/[0.03] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50';
const select = 'mt-2 block w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200';
const LONG_RUN = 'A research run can take up to 30 minutes, deep runs the longest.';

/** One emailed run: where it stands, and what reached its recipients. */
function EmailedRun({ delivery }: { delivery: DeliveryView }) {
  const [now, setNow] = useState(() => Date.now());
  const [problem, setProblem] = useState('');
  const ticking = delivery.status === 'running' || delivery.status === 'queued';
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  const to = delivery.recipients.join(', ');
  const researching = delivery.status === 'running' || (delivery.status === 'queued' && Boolean(delivery.startedAt));
  const line = researching ? `${delivery.cancelRequested ? 'Cancelling' : 'Researching on TraceGrid\'s servers'} · ${clock(Math.max(0, now - Date.parse(delivery.startedAt ?? delivery.createdAt)))} · ${LONG_RUN}`
    : delivery.status === 'queued' ? (now - Date.parse(delivery.createdAt) > 180_000 ? 'Waiting for TraceGrid\'s scheduler to start it. If it has not started within two hours, the recipients are told.' : 'Queued on TraceGrid\'s servers. It starts within a minute.')
    : delivery.status === 'sending' ? 'The report is issued and being emailed.'
    : delivery.status === 'sent' ? `${delivery.email ? emailSummary(delivery.email) : `Emailed to ${to}.`}${delivery.deckEmail ? (delivery.deckEmail.status === 'sent' ? ' The briefing deck went in a message of its own.' : ' The briefing deck could not be emailed.') : ''}`
    : delivery.status === 'cancelled' ? (delivery.error ?? 'Cancelled. Nothing was sent.')
    : delivery.error ?? 'The run did not finish. Nothing was sent.';
  const done = ['sent', 'failed', 'cancelled'].includes(delivery.status);
  return (
    <li className="rounded-xl border border-slate-700/50 bg-slate-950/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="break-words text-sm font-semibold text-white">{delivery.document?.title || delivery.title}</p>
          <p aria-live="polite" className={`flex items-start gap-2 text-xs leading-5 ${delivery.status === 'failed' ? 'text-amber-200' : delivery.status === 'sent' ? 'text-emerald-200' : 'text-violet-100'}`}>{!done && <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin" />}<span className="break-words">{line}</span></p>
          <p className="break-words text-xs text-slate-500">To {to}{delivery.document ? ` · Document ${delivery.document.documentId}` : ''}{delivery.deck ? ` · Deck ${delivery.deck.documentId}` : ''}</p>
          {(delivery.notices ?? []).map(note => <p key={note} className="break-words text-xs leading-5 text-slate-400">{note}</p>)}
        </div>
        {!done && delivery.status !== 'sending' && !delivery.cancelRequested
          ? <button type="button" onClick={() => { setProblem(''); cancelEmailedRun(delivery.id).catch(failure => setProblem(failure instanceof Error ? failure.message : 'The run could not be cancelled.')); }} className="flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-400"><Square className="h-3 w-3" />Cancel</button>
          : done && <button type="button" onClick={() => dismissEmailedRun(delivery.id)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-400 hover:text-white">Dismiss</button>}
      </div>
      {problem && <p role="status" className="mt-2 text-xs text-amber-200">{problem}</p>}
    </li>
  );
}

/** Each agent's lane with its latest line, so the analyst sees who is working on what while the run goes on. */
function LaneStatus({ progress }: { progress: ProgressEvent[] }) {
  const latest = new Map<Lane, ProgressEvent>();
  for (const event of progress) latest.set(event.lane, event);
  const shown = LANES.filter(lane => latest.has(lane) && lane !== 'run');
  if (shown.length < 2) return null;
  return (
    <dl className="mt-3 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[max-content_1fr]">
      {shown.map(lane => <div key={lane} className="contents"><dt className="font-semibold text-violet-200/90">{LANE_LABELS[lane]}</dt><dd className="break-words text-slate-400">{latest.get(lane)!.message}</dd></div>)}
    </dl>
  );
}

export function SocialResearch({ session, email }: { session: string; email: string }) {
  // The run and the form live outside the page, so leaving it for another tab or part of TraceGrid keeps both.
  const run = useSocialResearchRun(session, email);
  const { draft, busy, progress, notice, result, deliveries } = run;
  const field = <K extends keyof Draft>(key: K) => [draft[key], (value: Draft[K]) => updateDraft({ [key]: value } as Partial<Draft>)] as const;
  const [mode, setMode] = field('mode');
  const [platform, setPlatform] = field('platform');
  const [query, setQuery] = field('query');
  const [url, setUrl] = field('url');
  const [depth, setDepth] = field('depth');
  const [limit, setLimit] = field('limit');
  const [briefingDeck, setBriefingDeck] = field('briefingDeck');
  const [includeMedia, setIncludeMedia] = field('includeMedia');
  const [emailWhenDone, setEmailWhenDone] = field('emailWhenDone');
  const [emailTo, setEmailTo] = field('emailTo');
  const [queueing, setQueueing] = useState(false);
  const [queueNotice, setQueueNotice] = useState('');
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!busy) return;
    const tick = () => setElapsed(Date.now() - run.startedAt);
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [busy, run.startedAt]);
  useOpenDeliveries(session);
  useFollowDeliveries(deliveries);

  const address = publicUrl(url);
  const missing = [
    mode === 'discover' && query.trim().length < 2 && 'a discovery query',
    mode === 'collect-url' && !address && 'the public address of a post, profile, video or page',
    emailWhenDone && recipientsProblem(emailTo) && 'valid email addresses for the report',
  ].filter(Boolean) as string[];
  const action = mode === 'discover' ? 'Discover posts' : 'Collect content';

  async function research(event: FormEvent) {
    event.preventDefault();
    if (busy || queueing || missing.length) return;
    setQueueNotice('');
    const body = mode === 'discover' ? { mode, platform, query: query.trim(), depth, limit, briefingDeck, includeMedia } : { mode, url: url.trim(), depth, briefingDeck, includeMedia };
    const subject = mode === 'discover' ? query.trim() : url.trim();
    if (!emailWhenDone) { void startRun(body, subject); return; }
    setQueueing(true);
    try { await queueEmailedRun(body, splitRecipients(emailTo)); }
    catch (failure) { setQueueNotice(failure instanceof Error ? failure.message : 'The research could not be queued for email delivery.'); }
    finally { setQueueing(false); }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300/80">Analyst Workspace</p>
        <h1 className="mt-2 text-2xl font-bold text-white">Social Research</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">Collect a public post, profile, video or page, or discover public posts on a topic. The Research agent, the Browser Collector and the Signal Monitor run together; the Mission Conductor audits each batch as it arrives and keeps the report current; the result is issued as a protected TraceGrid PDF in the TraceGrid Report Standard.</p>
      </header>

      <form onSubmit={research} aria-label="Social Research request" className="space-y-5 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-white">Start research</h2>
        <div role="group" aria-label="Research type" className="flex flex-wrap gap-2">
          {(['collect-url', 'discover'] as ResearchMode[]).map(value => {
            const Icon = value === 'collect-url' ? Link2 : Search;
            return <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)} className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold ${mode === value ? 'border-violet-400/60 bg-violet-600 text-white' : 'border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white'}`}><Icon className="h-4 w-4" />{MODE_LABELS[value]}</button>;
          })}
        </div>

        {mode === 'collect-url' ? (
          <label className="block text-xs font-semibold text-slate-300">Public post, profile, video, or page URL
            <input type="url" inputMode="url" value={url} onChange={event => setUrl(event.target.value)} maxLength={500} placeholder="https://www.instagram.com/p/…" className={input} />
            <span className="mt-2 block font-normal leading-5 text-slate-400">{address ? `Read as ${PLATFORM_LABELS[platformOfUrl(url)]} content.` : 'Public addresses only: no logins, private groups or direct messages.'}</span>
          </label>
        ) : (
          <>
            <label className="block text-xs font-semibold text-slate-300 sm:max-w-xs">Platform
              <select value={platform} onChange={event => setPlatform(event.target.value as ResearchPlatform)} className={select}>{RESEARCH_PLATFORMS.map(value => <option key={value} value={value}>{PLATFORM_LABELS[value]}</option>)}</select>
            </label>
            <label className="block text-xs font-semibold text-slate-300">Discovery query
              <textarea value={query} onChange={event => setQuery(event.target.value)} maxLength={500} rows={3} placeholder="e.g. port strike Rotterdam published this week" className={input} />
              <span className="mt-2 block font-normal leading-5 text-slate-400">Public discovery uses TraceGrid&apos;s cloud search service. X uses an authenticated collector and reports when authorization is required.</span>
            </label>
            <label className="block text-xs font-semibold text-slate-300 sm:max-w-xs">Sources to collect
              <select value={limit} onChange={event => setLimit(Number(event.target.value))} className={select}>{SOURCE_LIMITS.map(value => <option key={value} value={value}>Up to {value}</option>)}</select>
            </label>
          </>
        )}

        <fieldset className="text-xs text-slate-300">
          <legend className="font-semibold">Research depth</legend>
          <div className="mt-2 flex flex-wrap gap-4">
            {RESEARCH_DEPTHS.map(value => <label key={value} className="flex items-center gap-1.5 text-sm"><input type="radio" name="depth" checked={depth === value} onChange={() => setDepth(value as ResearchDepth)} />{DEPTH_LABELS[value]}</label>)}
          </div>
          <span className="mt-2 block leading-5 text-slate-400">Deep adds up to two follow-up searches and a creative pass. It takes longer and uses more research credits; creative ideas are kept only where they bear on how the subject is messaged.</span>
        </fieldset>

        <label className="flex items-start gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={includeMedia} onChange={event => setIncludeMedia(event.target.checked)} className="mt-0.5" />
          <span><span className="font-semibold">Include media</span><span className="mt-1 block leading-5 text-slate-400">Off by default. When on, the Artifact Extraction agent pulls images, video and audio from the sources the Mission Conductor kept. Images appear in the report labelled as unverified; video and audio are listed by link. An image is never treated as confirmation.</span></span>
        </label>

        <label className="flex items-start gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={briefingDeck} onChange={event => setBriefingDeck(event.target.checked)} className="mt-0.5" />
          <span><span className="font-semibold">Briefing deck</span><span className="mt-1 block leading-5 text-slate-400">Off by default. When on, the finished run also issues a TraceGrid briefing deck as a protected PDF, to download beside the report. An emailed run sends it in a message of its own.</span></span>
        </label>

        <fieldset className="rounded-xl border border-slate-700/50 bg-white/[0.02] p-4">
          <legend className="px-1 text-xs font-semibold text-slate-300">Delivery</legend>
          <label className="flex items-start gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={emailWhenDone} onChange={event => setEmailWhenDone(event.target.checked)} className="mt-0.5" />
            <span><span className="font-semibold">Email the report when it is complete</span><span className="mt-1 block leading-5 text-slate-400">TraceGrid runs the research on its servers and emails the protected PDF, and the briefing deck when chosen, when it is complete, so you can close this window, use the rest of TraceGrid or sign out. {LONG_RUN} An emailed run&apos;s report goes by email only: it is not shown here.</span></span>
          </label>
          {emailWhenDone && <div className="mt-3 space-y-2 pl-5"><RecipientsField value={emailTo} onChange={setEmailTo} disabled={queueing} /></div>}
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-2xl text-xs leading-5 text-slate-500">{busy ? `${LONG_RUN} Switch tabs or use the rest of TraceGrid meanwhile; closing or reloading this window, or signing out, ends it.` : queueing ? 'Queueing the research on TraceGrid\'s servers.' : missing.length ? `Still needed: ${missing.join(', ')}.` : emailWhenDone ? `Ready. ${LONG_RUN} TraceGrid runs it on its servers and emails the report, so you can close this window.` : `Ready. ${LONG_RUN} You can switch tabs or use the rest of TraceGrid meanwhile; closing or reloading this window ends it unless you choose email delivery.`}</p>
          <button type="submit" disabled={busy || queueing || missing.length > 0} className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{busy || queueing ? <Loader2 className="h-4 w-4 animate-spin" /> : emailWhenDone ? <Mail className="h-4 w-4" /> : mode === 'discover' ? <Search className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}{emailWhenDone ? `${action} and email` : action}</button>
        </div>
      </form>

      {busy && (
        <section aria-label="Run progress" className="rounded-2xl border border-violet-400/20 bg-violet-500/5 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p aria-live="polite" className="flex min-w-0 items-start gap-2 text-sm text-violet-100"><Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" /><span className="break-words">{progress[progress.length - 1]?.message ?? 'Starting the research'}</span></p>
            <button type="button" onClick={stopRun} className="flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-400"><Square className="h-3 w-3" />Stop</button>
          </div>
          <p className="mt-1 text-xs leading-5 text-slate-400">{clock(elapsed)} of up to {CEILING_MINUTES}:00 · {run.subject ? `${run.subject} · ` : ''}{LONG_RUN} It keeps going while you switch tabs or use the rest of TraceGrid. Closing or reloading this window, signing out or pressing Stop ends it here; research already started is still charged.</p>
          <LaneStatus progress={progress} />
        </section>
      )}
      {queueNotice && <p role="status" className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm text-amber-200">{queueNotice}</p>}
      {deliveries.length > 0 && (
        <section aria-label="Emailed runs" className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">Emailed runs</h2>
          <ul className="space-y-2">{deliveries.map(delivery => <EmailedRun key={delivery.id} delivery={delivery} />)}</ul>
          <p className="text-xs text-slate-500">These run on TraceGrid&apos;s servers and are emailed when complete, whether or not this window stays open.</p>
        </section>
      )}
      {notice && <p role="status" className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm text-amber-200">{notice}</p>}
      {result && (
        <section aria-label="Social Research report" className="space-y-3 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5">
          <p className="text-xs text-slate-400">{PLATFORM_LABELS[result.summary.platform]} · {DEPTH_LABELS[result.summary.depth]} · {result.summary.sources} source{result.summary.sources === 1 ? '' : 's'} (research brief {result.summary.lanes.research}, records {result.summary.lanes.records ?? 0}, web {result.summary.lanes.browser}, social {result.summary.lanes.signals}{result.summary.lanes.media ? `, media from ${result.summary.lanes.media}` : ''}) · {result.summary.claims} claim{result.summary.claims === 1 ? '' : 's'}{result.summary.researchCompleted ? '' : ' · research brief did not complete'}{result.summary.analysts?.length ? ` · analysis: ${result.summary.analysts.map(run => `${run.name} (${run.findings})`).join(', ')}` : ''} · {clock(result.summary.durationMs)}</p>
          <p className="text-xs text-slate-500">Not saved to your workspace. Download the PDF to keep it; anyone you share it with can verify it.</p>
          {result.notices.length > 0 && (
            <div aria-label="Run notices" className="rounded-xl border border-slate-700/50 bg-slate-950/50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Run notices</p>
              <ul className="mt-1 space-y-1 text-xs leading-5 text-slate-300">{result.notices.map(item => <li key={item} className="break-words">• {item}</li>)}</ul>
              <p className="mt-1 text-[11px] text-slate-500">Shown here only: they describe how the run went and are not part of the report.</p>
            </div>
          )}
          <ReportDocument source={{ pdf: result.report }} revisionKey={result.report.documentId} />
          {result.deck && (
            <a
              href={`data:application/pdf;base64,${result.deck.base64}`}
              download={result.deck.filename}
              className="inline-flex items-center gap-2 self-start rounded-lg border border-violet-500/40 bg-violet-500/10 px-3 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/20"
            >
              Download presentation
            </a>
          )}
        </section>
      )}

      <ul className="space-y-1 text-xs leading-5 text-slate-500">{SOCIAL_RESEARCH_RULES.map(rule => <li key={rule}>• {rule}</li>)}</ul>
    </div>
  );
}
