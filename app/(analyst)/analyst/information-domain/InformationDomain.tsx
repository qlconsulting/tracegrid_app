'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Loader2, Radio, Square } from 'lucide-react';
import { ReportDocument } from '@/components/tracegrid/ReportDocument';
import { CORE_AREAS, DECISION_TYPES, DEPTHS, INFORMATION_DOMAIN_RULES, OPTIONAL_FACETS, RECIPIENTS, RUN_CEILING_MS, expertScope, splitEntries, type InformationDomainEvent, type InformationDomainOutcome, type OptionalFacet, type ProgressEvent } from '@/lib/tracegrid/analyst/information-domain/contract';

const FACET_LABELS: Record<OptionalFacet, string> = { sentiment: 'Sentiment (GRIDICON)', 'information-integrity': 'Information integrity', recommendations: 'Recommendations' };
const TIMEFRAMES = [[7, 'Past week'], [30, 'Past 30 days'], [90, 'Past 90 days'], [365, 'Past year']] as const;
const CEILING_MINUTES = Math.round(RUN_CEILING_MS / 60_000);
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const input = 'mt-2 w-full rounded-xl border border-slate-700/60 bg-white/[0.03] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50';
const select = 'mt-2 block w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200';
const entries = splitEntries;
const split = (value: string) => entries(value).slice(0, 12);

function Interest({ legend, name, mode, setMode, names, setNames, placeholder }: { legend: string; name: string; mode: 'named' | 'discover'; setMode: (mode: 'named' | 'discover') => void; names: string; setNames: (value: string) => void; placeholder: string }) {
  return (
    <fieldset className="text-xs text-slate-300">
      <legend className="font-semibold">{legend}</legend>
      <div className="mt-2 flex gap-4">
        <label className="flex items-center gap-1.5"><input type="radio" name={name} checked={mode === 'discover'} onChange={() => setMode('discover')} />Discover from reporting</label>
        <label className="flex items-center gap-1.5"><input type="radio" name={name} checked={mode === 'named'} onChange={() => setMode('named')} />Name them</label>
      </div>
      {mode === 'named' && <input aria-label={`${legend} names`} value={names} onChange={event => setNames(event.target.value)} placeholder={placeholder} className={input} />}
    </fieldset>
  );
}

export function InformationDomain() {
  const [subject, setSubject] = useState('');
  const [region, setRegion] = useState('');
  const [country, setCountry] = useState('');
  const [locality, setLocality] = useState('');
  const [purpose, setPurpose] = useState('');
  const [decisionType, setDecisionType] = useState<keyof typeof DECISION_TYPES>('situational-awareness');
  const [recipient, setRecipient] = useState<keyof typeof RECIPIENTS>('analyst');
  const [depth, setDepth] = useState<keyof typeof DEPTHS>('standard');
  const [languages, setLanguages] = useState('');
  const [actorMode, setActorMode] = useState<'named' | 'discover'>('discover');
  const [actorNames, setActorNames] = useState('');
  const [audienceMode, setAudienceMode] = useState<'named' | 'discover'>('discover');
  const [audienceNames, setAudienceNames] = useState('');
  const [sourceMode, setSourceMode] = useState<'open' | 'restricted'>('open');
  const [include, setInclude] = useState('');
  const [exclude, setExclude] = useState('');
  const [facets, setFacets] = useState<OptionalFacet[]>(['recommendations']);
  const [timeframeDays, setTimeframeDays] = useState(30);
  const [verifyExpertContext, setVerifyExpertContext] = useState(true);
  const [includeImages, setIncludeImages] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ProgressEvent[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const started = useRef(0);
  const run = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => setElapsed(Date.now() - started.current), 1000);
    return () => clearInterval(timer);
  }, [busy]);
  useEffect(() => () => run.current?.abort(), []);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<InformationDomainOutcome | null>(null);
  const toggle = (facet: OptionalFacet) => setFacets(current => current.includes(facet) ? current.filter(item => item !== facet) : [...current, facet]);
  const scope = useMemo(() => expertScope({ region, country, locality }), [region, country, locality]);
  const missing = [
    subject.trim().length < 2 && 'a subject',
    !scope && 'a region, country or locality',
    !!locality.trim() && !country.trim() && 'the country the locality is in',
    [region, country, locality].some(value => value.trim().length === 1) && 'place names of at least two characters',
    split(languages).some(value => value.length < 2 || value.length > 60) && 'languages of 2 to 60 characters',
    [actorNames, audienceNames].some(value => split(value).some(name => name.length > 160)) && 'names of at most 160 characters',
    [include, exclude].some(value => split(value).some(name => name.length > 500)) && 'sources of at most 500 characters',
    purpose.trim().length < 10 && 'the purpose and desired output',
    actorMode === 'named' && !split(actorNames).length && 'the actors of interest',
    audienceMode === 'named' && !split(audienceNames).length && 'the audiences of interest',
    sourceMode === 'restricted' && !split(include).length && 'the sources to use',
  ].filter(Boolean) as string[];

  async function analyze(event: FormEvent) {
    event.preventDefault();
    if (busy || missing.length) return;
    const controller = new AbortController();
    run.current = controller; started.current = Date.now();
    setBusy(true); setNotice(''); setResult(null); setProgress([]); setElapsed(0);
    try {
      const body = {
        subject: subject.trim(), region: region.trim() || undefined, country: country.trim() || undefined, locality: locality.trim() || undefined,
        purpose: purpose.trim(), decisionType, recipient, depth, languages: split(languages).slice(0, 6),
        actors: { mode: actorMode, names: actorMode === 'named' ? split(actorNames) : [] },
        audiences: { mode: audienceMode, names: audienceMode === 'named' ? split(audienceNames) : [] },
        sources: { mode: sourceMode, include: sourceMode === 'restricted' ? split(include) : [], exclude: split(exclude) },
        facets, timeframeDays, verifyExpertContext, includeImages,
      };
      const response = await fetch('/api/analyst/information-domain', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson, application/json' }, body: JSON.stringify(body), signal: controller.signal });
      // Request errors answer as JSON; a started run streams progress lines, then one result or error line.
      if (!(response.headers.get('content-type') ?? '').includes('ndjson') || !response.body) {
        const data = await response.json().catch(() => null);
        if (!response.ok || !data || data.error) throw new Error(data?.error?.message ?? 'The analysis could not be completed.');
        setResult(data as InformationDomainOutcome);
        return;
      }
      const outcome: { result: InformationDomainOutcome | null; error: string } = { result: null, error: '' };
      const handle = (line: string) => {
        let event: InformationDomainEvent;
        try { event = JSON.parse(line) as InformationDomainEvent; } catch { return; }
        if (event.type === 'progress') setProgress(list => list.length && list[list.length - 1].message === event.message ? [...list.slice(0, -1), event] : [...list, event].slice(-16));
        else if (event.type === 'result') outcome.result = event.result;
        else if (event.type === 'error') outcome.error = event.error?.message || 'The analysis could not be completed.';
      };
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        for (let index = buffer.indexOf('\n'); index >= 0; index = buffer.indexOf('\n')) { const line = buffer.slice(0, index).trim(); buffer = buffer.slice(index + 1); if (line) handle(line); }
      }
      buffer += decoder.decode();
      if (buffer.trim()) handle(buffer.trim());
      if (outcome.error) throw new Error(outcome.error);
      if (!outcome.result) throw new Error('The connection closed before the analysis finished. Keep this tab open while a run works.');
      setResult(outcome.result);
    } catch (failure) {
      setNotice(controller.signal.aborted ? 'The run was stopped. Nothing was kept, and credits already used are not returned.' : failure instanceof Error ? failure.message : 'The analysis could not be completed.');
    } finally { setBusy(false); run.current = null; }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300/80">Analyst Workspace</p>
        <h1 className="mt-2 text-2xl font-bold text-white">Information Domain Analysis</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">Map narratives, actors, channels and audiences in the information environment around a subject. The assessment is issued as a protected TraceGrid PDF in the TraceGrid Report Standard.</p>
      </header>

      <form onSubmit={analyze} aria-label="Information domain request" className="space-y-5 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5 sm:p-6">
        <label className="block text-xs font-semibold text-slate-300">Subject
          <input value={subject} onChange={event => setSubject(event.target.value)} maxLength={300} placeholder="A country, organization, event or topic" className={input} />
        </label>

        <fieldset>
          <legend className="text-xs font-semibold text-slate-300">Geography</legend>
          <div className="mt-1 grid gap-3 sm:grid-cols-3">
            <label className="block text-xs text-slate-400">Region<input value={region} onChange={event => setRegion(event.target.value)} maxLength={120} placeholder="e.g. Southeast Asia" className={input} /></label>
            <label className="block text-xs text-slate-400">Country<input value={country} onChange={event => setCountry(event.target.value)} maxLength={100} placeholder="e.g. Laos" className={input} /></label>
            <label className="block text-xs text-slate-400">Locality<input value={locality} onChange={event => setLocality(event.target.value)} maxLength={160} placeholder="e.g. Luang Prabang Province" className={input} /></label>
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-400">{scope ? <>The analyst will be a <span className="text-violet-200">{scope.label.toLowerCase().replace(/:.*/, '')}</span> on <span className="text-violet-200">{scope.focus}</span>{scope.within.length ? <> (context: {scope.within.join(', ')})</> : null}.</> : 'Enter at least one. The analyst is an expert at the most specific level you give.'} A locality needs its country, and a named country also loads its latest PMESII reference.</p>
        </fieldset>

        <label className="block text-xs font-semibold text-slate-300">Purpose and desired output
          <textarea value={purpose} onChange={event => setPurpose(event.target.value)} maxLength={1500} rows={3} placeholder="What decision this supports and what you need back, e.g. recommend lawful messaging approaches to counter PRC narratives among displaced communities; include charts of the figures reported" className={input} />
        </label>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-semibold text-slate-300">Decision supported<select value={decisionType} onChange={event => setDecisionType(event.target.value as keyof typeof DECISION_TYPES)} className={select}>{Object.entries(DECISION_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="block text-xs font-semibold text-slate-300">Recipient<select value={recipient} onChange={event => setRecipient(event.target.value as keyof typeof RECIPIENTS)} className={select}>{Object.entries(RECIPIENTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="block text-xs font-semibold text-slate-300">Depth<select value={depth} onChange={event => setDepth(event.target.value as keyof typeof DEPTHS)} className={select}>{Object.entries(DEPTHS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="block text-xs font-semibold text-slate-300">Time window<select value={timeframeDays} onChange={event => setTimeframeDays(Number(event.target.value))} className={select}>{TIMEFRAMES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </div>

        <label className="block text-xs font-semibold text-slate-300">Languages (optional)
          <input value={languages} onChange={event => setLanguages(event.target.value)} placeholder="e.g. Lao, Thai, English" className={input} />
          <span className="mt-2 block font-normal leading-5 text-slate-400">Leave blank and the analyst reads the languages used where you set its expertise. English plus up to two languages you name are searched where the public news index has an edition; others are listed as not searched.</span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <Interest legend="Actors of interest" name="actors" mode={actorMode} setMode={setActorMode} names={actorNames} setNames={setActorNames} placeholder="e.g. PRC, Vietnam, Lao People's Revolutionary Party" />
          <Interest legend="Audiences of interest" name="audiences" mode={audienceMode} setMode={setAudienceMode} names={audienceNames} setNames={setAudienceNames} placeholder="e.g. Hmong communities, urban youth" />
        </div>

        <fieldset className="text-xs text-slate-300">
          <legend className="font-semibold">Sources</legend>
          <div className="mt-2 flex gap-4">
            <label className="flex items-center gap-1.5"><input type="radio" name="sources" checked={sourceMode === 'open'} onChange={() => setSourceMode('open')} />Open coverage</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="sources" checked={sourceMode === 'restricted'} onChange={() => setSourceMode('restricted')} />Only these sources</label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {sourceMode === 'restricted' && <label className="block text-slate-400">Use only
              <textarea value={include} onChange={event => setInclude(event.target.value)} rows={3} placeholder={'One per line: outlet names, domains or page links, e.g.\nlaotiantimes.com\nhttps://www.example.org/report'} className={input} />
              <span className="mt-1 block leading-5 text-slate-500">{entries(include).length ? `${Math.min(12, entries(include).length)} source${Math.min(12, entries(include).length) === 1 ? '' : 's'}${entries(include).length > 12 ? '; only the first 12 are used' : ''}. ` : ''}Separate sources with new lines or commas. Page links are read in full; domains and outlet names limit the searches.</span>
            </label>}
            <label className="block text-slate-400">Exclude (optional)
              <textarea value={exclude} onChange={event => setExclude(event.target.value)} rows={sourceMode === 'restricted' ? 3 : 2} placeholder="Outlet names or domains, one per line" className={input} />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-xs font-semibold text-slate-300">Coverage</legend>
          <p className="mt-2 text-xs leading-5 text-slate-400">Every run covers these areas where they bear on your purpose and the sources support them: {CORE_AREAS.join(', ')}, with the people and entities involved. An area without enough support is left out and named as a gap; accuracy comes before depth.</p>
          <p className="mt-3 text-xs font-semibold text-slate-300">Also include</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {OPTIONAL_FACETS.map(facet => <button key={facet} type="button" aria-pressed={facets.includes(facet)} onClick={() => toggle(facet)} className={`rounded-lg border px-3 py-1.5 text-xs ${facets.includes(facet) ? 'border-violet-400/50 bg-violet-500/15 text-violet-100' : 'border-slate-700 text-slate-400 hover:text-white'}`}>{FACET_LABELS[facet]}</button>)}
          </div>
        </fieldset>

        <label className="flex items-start gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={verifyExpertContext} onChange={event => setVerifyExpertContext(event.target.checked)} className="mt-0.5" />
          <span><span className="font-semibold">Check expert context against public sources</span><span className="mt-1 block leading-5 text-slate-400">On by default. Each entry that rests on the analyst's own knowledge is searched, the top result is read, and the analyst marks it corroborated, contradicted or unverified.</span></span>
        </label>

        <label className="flex items-start gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={includeImages} onChange={event => setIncludeImages(event.target.checked)} className="mt-0.5" />
          <span><span className="font-semibold">Include images</span><span className="mt-1 block leading-5 text-slate-400">Off by default. When on, the report can show images the cited sources carry, including social media images of events, labelled as unverified. An image is never treated as confirmation.</span></span>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-slate-500">{busy ? `The analyst reads in rounds for up to ${CEILING_MINUTES} minutes. Keep this tab open.` : missing.length ? `Still needed: ${missing.join(', ')}.` : `Ready. A run reads in rounds for up to ${CEILING_MINUTES} minutes with this tab open.`}</p>
          <button type="submit" disabled={busy || missing.length > 0} className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />}Analyze</button>
        </div>
      </form>

      {busy && (
        <section aria-label="Run progress" className="rounded-2xl border border-violet-400/20 bg-violet-500/5 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p aria-live="polite" className="flex min-w-0 items-start gap-2 text-sm text-violet-100"><Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" /><span className="break-words">{progress[progress.length - 1]?.message ?? 'Starting the run'}</span></p>
            <button type="button" onClick={() => run.current?.abort()} className="flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-400"><Square className="h-3 w-3" />Stop</button>
          </div>
          <p className="mt-1 text-xs text-slate-400">{clock(elapsed)} of up to {CEILING_MINUTES}:00 · closing this tab or pressing Stop ends the run; credits already used are not returned.</p>
          {progress.length > 1 && <ol className="mt-3 space-y-1 text-xs text-slate-400">{progress.slice(0, -1).map((event, index) => <li key={`${index}-${event.message}`} className="break-words">✓ {event.message}</li>)}</ol>}
        </section>
      )}
      {notice && <p role="status" className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm text-amber-200">{notice}</p>}
      {result && (
        <section aria-label="Information domain analysis" className="space-y-3 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5">
          {(() => { const rounds = result.run.rounds.filter(round => round.analysed !== false).length; return <p className="text-xs text-slate-400">{rounds} round{rounds === 1 ? '' : 's'} · {result.sources} source{result.sources === 1 ? '' : 's'}, {result.readInFull} read in full · {clock(result.run.durationMs)}{result.run.stop ? ` · ${result.run.stop.detail}` : ''}</p>; })()}
          <p className="text-xs text-slate-500">Not saved to your workspace. Download the PDF to keep it; anyone you share it with can verify it.</p>
          <ReportDocument source={{ pdf: result.report }} revisionKey={result.report.documentId} />
        </section>
      )}

      <ul className="space-y-1 text-xs leading-5 text-slate-500">{INFORMATION_DOMAIN_RULES.map(rule => <li key={rule}>• {rule}</li>)}</ul>
    </div>
  );
}
