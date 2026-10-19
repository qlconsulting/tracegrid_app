'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Loader2, Mail, Radio, Square } from 'lucide-react';
import { ReportDocument } from '@/components/tracegrid/ReportDocument';
import { RecipientsField, emailSummary } from '@/components/tracegrid/EmailReport';
import { countriesByRegion, regions } from '@/vendor/axiom-forge/app/axiom/store/agentState';
import { CORE_AREAS, DECISION_TYPES, DEPTHS, INFORMATION_DOMAIN_SUMMARY, OPTIONAL_FACETS, RECIPIENTS, RUN_CEILING_MS, expertScope, publicHttps, splitEntries, type OptionalFacet, type PremiseStatus } from '@/lib/tracegrid/analyst/information-domain/contract';
import { EMAILED_RUN_CEILING_MS, MAX_EMAILED_PDF_BYTES, recipientsProblem, splitRecipients, type DeliveryView } from '@/lib/tracegrid/report-delivery/contract';
import { cancelEmailedRun, dismissEmailedRun, editIntake, queueEmailedRun, runAsClaim, startRun, stopRun, updateDraft, useFollowDeliveries, useInformationDomainRun, useOpenDeliveries, type Draft, type StoppedRun } from './run-store';

const FACET_LABELS: Record<OptionalFacet, string> = { sentiment: 'Sentiment (GRIDICON)', 'information-integrity': 'Information integrity', recommendations: 'Recommendations' };
const TIMEFRAMES = [[7, 'Past week'], [30, 'Past 30 days'], [90, 'Past 90 days'], [365, 'Past year']] as const;
const CEILING_MINUTES = Math.round(RUN_CEILING_MS / 60_000), EMAILED_MINUTES = Math.round(EMAILED_RUN_CEILING_MS / 60_000);
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const input = 'mt-2 w-full rounded-xl border border-slate-700/60 bg-white/[0.03] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50';
const select = 'mt-2 block w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200';
type GeoOption = { value: string; label: string };
const regionOptions = regions as GeoOption[];
const countriesByRegionOptions = countriesByRegion as Record<string, GeoOption[]>;
/** Country choices from Axiom Forge Geographic Context. With no region, every country option stays available so a country-only request can still be sent. */
function countryOptions(region: string): GeoOption[] {
  const matched = region ? countriesByRegionOptions[region] : undefined;
  if (matched) return matched;
  const seen = new Set<string>(['']);
  const options: GeoOption[] = [{ value: '', label: '-- Select Country --' }];
  for (const list of Object.values(countriesByRegionOptions)) for (const option of list) {
    if (seen.has(option.value)) continue;
    seen.add(option.value);
    options.push(option);
  }
  return options;
}
/** Keeps a draft value that is not in the list visible, so the control shows the string that will be submitted. */
function optionsWithCurrent(options: GeoOption[], current: string): GeoOption[] {
  return current && !options.some(option => option.value === current) ? [...options, { value: current, label: current }] : options;
}
/** An "Other …" country option already on the Geographic Context lists, such as "Other European Country". */
function isOtherCountryOption(option: GeoOption): boolean {
  return option.value.startsWith('Other ') || option.label.startsWith('Other ');
}
/** Restores the dropdown from a saved country: a listed value, or a typed name under that region's Other option. */
function initialCountryChoice(region: string, country: string): { option: string; other: string } {
  const options = countryOptions(region);
  if (options.some(option => option.value === country && !isOtherCountryOption(option))) return { option: country, other: '' };
  const other = options.find(isOtherCountryOption);
  if (other && (country === other.value || country.trim())) return { option: other.value, other: country === other.value ? '' : country };
  return { option: country, other: '' };
}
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

const PREMISE_LABEL: Record<PremiseStatus, string> = { contradicted: 'Contradicted by public sources', unverified: 'Not confirmed by public sources', corroborated: 'Corroborated', 'not-checked': 'Not checked' };
/** The Mission Conductor stopped the run on its intake: what did not hold up, and the two ways on. */
function IntakeStop({ stopped, working, onEdit, onClaim }: { stopped: StoppedRun; working: boolean; onEdit: () => void; onClaim: () => void }) {
  // The stop takes focus when it appears, so a keyboard or screen-reader user lands on the decision.
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { panel.current?.focus(); }, [stopped]);
  return (
    <section ref={panel} tabIndex={-1} role="alert" aria-label="Intake review" className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 outline-none">
      <p className="text-sm font-semibold text-amber-100">The Mission Conductor stopped the run before the analysis: public sources contradict the intake.</p>
      <ul className="space-y-2">
        {stopped.review.findings.map(finding => (
          <li key={finding.statement} className="rounded-lg border border-slate-700/50 bg-slate-950/40 p-3 text-xs leading-5">
            <p className="break-words text-slate-100">“{finding.statement}”</p>
            <p className={`break-words ${finding.status === 'contradicted' ? 'text-amber-200' : 'text-slate-400'}`}><span className="font-semibold">{PREMISE_LABEL[finding.status]}.</span> {finding.note}</p>
            {finding.sources.length > 0 && <ul className="mt-1 space-y-0.5">{finding.sources.map(source => <li key={source.url} className="break-words text-slate-400">{publicHttps(source.url) ? <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-violet-200 underline hover:text-violet-100">{source.title || source.publisher}</a> : source.title}{source.publisher ? <span className="text-slate-500"> · {source.publisher}</span> : null}</li>)}</ul>}
          </li>
        ))}
      </ul>
      <p className="text-xs leading-5 text-slate-300">Edit the intake, or run it as an analysis of the claim: the report then treats it as a refuted or unconfirmed claim, never as fact, including in its title.{stopped.recipients ? ' The run is then emailed when complete.' : ''}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onEdit} disabled={working} className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:border-slate-400 disabled:opacity-40">Edit the intake</button>
        <button type="button" onClick={onClaim} disabled={working} className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{working && <Loader2 className="h-3 w-3 animate-spin" />}Run as an analysis of the claim</button>
      </div>
    </section>
  );
}

/** One emailed run: where it stands, and what reached its recipients. */
function EmailedRun({ delivery, notes = [] }: { delivery: DeliveryView; notes?: string[] }) {
  const [now, setNow] = useState(() => Date.now());
  const [problem, setProblem] = useState('');
  const ticking = delivery.status === 'running' || delivery.status === 'queued';
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  const to = delivery.recipients.join(', ');
  const waited = now - Date.parse(delivery.createdAt);
  const line = delivery.status === 'queued' ? (waited > 180_000 ? 'Waiting for TraceGrid\'s scheduler to start it. If it has not started within two hours, the recipients are told.' : 'Queued on TraceGrid\'s servers. It starts within a minute.')
    : delivery.status === 'running' ? `${delivery.cancelRequested ? 'Cancelling' : 'Running on TraceGrid\'s servers'} · ${clock(Math.max(0, now - Date.parse(delivery.startedAt ?? delivery.createdAt)))} of up to ${EMAILED_MINUTES}:00${delivery.attempts > 1 ? ' · second attempt' : ''}`
    : delivery.status === 'sending' ? 'The report is issued and being emailed.'
    : delivery.status === 'sent' ? (delivery.email ? emailSummary(delivery.email) : `Emailed to ${to}.`)
    : delivery.status === 'cancelled' ? (delivery.error ?? 'Cancelled. Nothing was sent.')
    : delivery.error ?? 'The run did not finish. Nothing was sent.';
  const done = ['sent', 'failed', 'cancelled'].includes(delivery.status);
  return (
    <li className="rounded-xl border border-slate-700/50 bg-slate-950/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="break-words text-sm font-semibold text-white">{delivery.document?.title || delivery.title}</p>
          <p aria-live="polite" className={`flex items-start gap-2 text-xs leading-5 ${delivery.status === 'failed' ? 'text-amber-200' : delivery.status === 'sent' ? 'text-emerald-200' : 'text-violet-100'}`}>{!done && <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin" />}<span className="break-words">{line}</span></p>
          <p className="break-words text-xs text-slate-500">To {to}{delivery.document ? ` · Document ${delivery.document.documentId}` : ''}</p>
          {[...new Set([...notes, ...(delivery.notices ?? [])])].map(note => <p key={note} className="break-words text-xs leading-5 text-slate-400">{note}</p>)}
        </div>
        {!done && delivery.status !== 'sending' && !delivery.cancelRequested
          ? <button type="button" onClick={() => { setProblem(''); cancelEmailedRun(delivery.id).catch(failure => setProblem(failure instanceof Error ? failure.message : 'The run could not be cancelled.')); }} className="flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-400"><Square className="h-3 w-3" />Cancel</button>
          : done && <button type="button" onClick={() => dismissEmailedRun(delivery.id)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-400 hover:text-white">Dismiss</button>}
      </div>
      {problem && <p role="status" className="mt-2 text-xs text-amber-200">{problem}</p>}
    </li>
  );
}

export function InformationDomain({ session, email }: { session: string; email: string }) {
  // The run and the form live outside the page, so leaving it for another part of TraceGrid keeps both.
  const run = useInformationDomainRun(session, email);
  const { draft, busy, progress, notice, result, deliveries, stopped, deliveryNotes } = run;
  const field = <K extends keyof Draft>(key: K) => [draft[key], (value: Draft[K]) => updateDraft({ [key]: value } as Partial<Draft>)] as const;
  const [subject, setSubject] = field('subject');
  const [region, setRegion] = field('region');
  const [country, setCountry] = field('country');
  const [locality, setLocality] = field('locality');
  const startingCountry = initialCountryChoice(region, country);
  const [countryOption, setCountryOption] = useState(startingCountry.option);
  const [otherCountry, setOtherCountry] = useState(startingCountry.other);
  const countryChoices = countryOptions(region);
  const otherSelected = countryChoices.some(option => option.value === countryOption && isOtherCountryOption(option));
  const submittedCountry = (otherSelected ? otherCountry : countryOption).trim();
  useEffect(() => {
    if (country.trim() !== submittedCountry) updateDraft({ country: submittedCountry });
  }, [country, submittedCountry]);
  const chooseRegion = (next: string) => {
    const allowed = new Set(countryOptions(next).map(option => option.value));
    if (countryOption && !allowed.has(countryOption)) {
      setCountryOption('');
      setOtherCountry('');
      updateDraft({ region: next, country: '' });
    } else setRegion(next);
  };
  const chooseCountry = (next: string) => {
    setCountryOption(next);
    const option = countryOptions(region).find(item => item.value === next);
    if (option && isOtherCountryOption(option)) setCountry(otherCountry.trim());
    else {
      setOtherCountry('');
      setCountry(next);
    }
  };
  const [purpose, setPurpose] = field('purpose');
  const [decisionType, setDecisionType] = field('decisionType');
  const [recipient, setRecipient] = field('recipient');
  const [depth, setDepth] = field('depth');
  const [languages, setLanguages] = field('languages');
  const [actorMode, setActorMode] = field('actorMode');
  const [actorNames, setActorNames] = field('actorNames');
  const [audienceMode, setAudienceMode] = field('audienceMode');
  const [audienceNames, setAudienceNames] = field('audienceNames');
  const [sourceMode, setSourceMode] = field('sourceMode');
  const [include, setInclude] = field('include');
  const [exclude, setExclude] = field('exclude');
  const [facets, setFacets] = field('facets');
  const [timeframeDays, setTimeframeDays] = field('timeframeDays');
  const [verifyExpertContext, setVerifyExpertContext] = field('verifyExpertContext');
  const [includeImages, setIncludeImages] = field('includeImages');
  const [briefingDeck, setBriefingDeck] = field('briefingDeck');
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
  const toggle = (facet: OptionalFacet) => setFacets(facets.includes(facet) ? facets.filter(item => item !== facet) : [...facets, facet]);
  const scope = useMemo(() => expertScope({ region, country: submittedCountry, locality }), [region, submittedCountry, locality]);
  const missing = [
    subject.trim().length < 2 && 'a subject',
    !scope && 'a region, country or locality',
    !!locality.trim() && !submittedCountry && 'the country the locality is in',
    [region, submittedCountry, locality].some(value => value.trim().length === 1) && 'place names of at least two characters',
    split(languages).some(value => value.length < 2 || value.length > 60) && 'languages of 2 to 60 characters',
    [actorNames, audienceNames].some(value => split(value).some(name => name.length > 160)) && 'names of at most 160 characters',
    [include, exclude].some(value => split(value).some(name => name.length > 500)) && 'sources of at most 500 characters',
    purpose.trim().length < 10 && 'the purpose and desired output',
    actorMode === 'named' && !split(actorNames).length && 'the actors of interest',
    audienceMode === 'named' && !split(audienceNames).length && 'the audiences of interest',
    sourceMode === 'restricted' && !split(include).length && 'the sources to use',
    emailWhenDone && recipientsProblem(emailTo) && 'valid email addresses for the report',
  ].filter(Boolean) as string[];

  async function analyze(event: FormEvent) {
    event.preventDefault();
    if (busy || queueing || missing.length) return;
    setQueueNotice('');
    const body = {
      subject: subject.trim(), region: region.trim() || undefined, country: submittedCountry || undefined, locality: locality.trim() || undefined,
      purpose: purpose.trim(), decisionType, recipient, depth, languages: split(languages).slice(0, 6),
      actors: { mode: actorMode, names: actorMode === 'named' ? split(actorNames) : [] },
      audiences: { mode: audienceMode, names: audienceMode === 'named' ? split(audienceNames) : [] },
      sources: { mode: sourceMode, include: sourceMode === 'restricted' ? split(include) : [], exclude: split(exclude) },
      facets, timeframeDays, verifyExpertContext, includeImages, briefingDeck: briefingDeck && !emailWhenDone,
    };
    if (!emailWhenDone) { void startRun(body, subject.trim()); return; }
    // Email delivery: TraceGrid runs it on its servers, so this page, the tab and the sign-in may all close. The Mission
    // Conductor reviews the intake before it is queued.
    setQueueing(true);
    try { await queueEmailedRun(body, splitRecipients(emailTo), subject.trim()); }
    catch (failure) { setQueueNotice(failure instanceof Error ? failure.message : 'The analysis could not be queued for email delivery.'); }
    finally { setQueueing(false); }
  }
  /** After a stop: back to the form, or the same request as an analysis of the claim. */
  function edit() { editIntake(); document.getElementById('ida-subject')?.focus(); }
  async function asClaim() {
    setQueueNotice('');
    setQueueing(true);
    try { await runAsClaim(); }
    catch (failure) { setQueueNotice(failure instanceof Error ? failure.message : 'The analysis could not be queued for email delivery.'); }
    finally { setQueueing(false); }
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
          <input id="ida-subject" value={subject} onChange={event => setSubject(event.target.value)} maxLength={300} placeholder="A country, organization, event or topic" className={input} />
        </label>

        <fieldset>
          <legend className="text-xs font-semibold text-slate-300">Geography</legend>
          <div className="mt-1 grid gap-3 sm:grid-cols-3">
            <label className="block text-xs text-slate-400">Region<select value={region} onChange={event => chooseRegion(event.target.value)} className={select}>{optionsWithCurrent(regionOptions, region).map(option => <option key={`${option.value}:${option.label}`} value={option.value}>{option.label}</option>)}</select></label>
            <label className="block text-xs text-slate-400">Country<select value={countryOption} onChange={event => chooseCountry(event.target.value)} className={select}>{optionsWithCurrent(countryChoices, countryOption).map(option => <option key={`${option.value}:${option.label}`} value={option.value}>{option.label}</option>)}</select></label>
            <label className="block text-xs text-slate-400">Locality<input value={locality} onChange={event => setLocality(event.target.value)} maxLength={160} placeholder="e.g. Luang Prabang Province" className={input} /></label>
          </div>
          {otherSelected && <label className="mt-3 block text-xs text-slate-400">Country name<input aria-label="Country name" value={otherCountry} onChange={event => { const next = event.target.value; setOtherCountry(next); setCountry(next.trim()); }} maxLength={100} placeholder="Country name" className={input} /></label>}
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

        <label className="flex items-start gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={briefingDeck} onChange={event => setBriefingDeck(event.target.checked)} className="mt-0.5" />
          <span><span className="font-semibold">Briefing deck</span><span className="mt-1 block leading-5 text-slate-400">Off by default. When on, the finished run also issues a TraceGrid briefing deck as a protected PDF, to download beside the report. Not available for emailed runs.</span></span>
        </label>

        <fieldset className="rounded-xl border border-slate-700/50 bg-white/[0.02] p-4">
          <legend className="px-1 text-xs font-semibold text-slate-300">Delivery</legend>
          <label className="flex items-start gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={emailWhenDone} onChange={event => setEmailWhenDone(event.target.checked)} className="mt-0.5" />
            <span><span className="font-semibold">Email the report when it is complete</span><span className="mt-1 block leading-5 text-slate-400">TraceGrid runs the analysis on its servers and emails the protected PDF when it is complete, so you can close this tab, use the rest of TraceGrid or sign out. An emailed run has up to {EMAILED_MINUTES} minutes, and its report goes by email only: it is not shown here.</span></span>
          </label>
          {emailWhenDone && <div className="mt-3 space-y-2 pl-5">
            <RecipientsField value={emailTo} onChange={setEmailTo} disabled={queueing} />
            {includeImages && <p className="text-xs leading-5 text-amber-200/90">With images on, a report can grow past the {(MAX_EMAILED_PDF_BYTES / 1024 / 1024).toFixed(1)} MB an email can carry; the recipients are then told it was issued, without the PDF.</p>}
          </div>}
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-slate-500">{busy ? `The analyst reads in rounds for up to ${CEILING_MINUTES} minutes. You can use the rest of TraceGrid meanwhile; the run ends if you reload the page or sign out.` : queueing ? 'The Mission Conductor is reviewing the intake against public sources before it is queued. This takes up to a minute.' : missing.length ? `Still needed: ${missing.join(', ')}.` : emailWhenDone ? `Ready. TraceGrid runs it for up to ${EMAILED_MINUTES} minutes and emails the report.` : `Ready. A run reads in rounds for up to ${CEILING_MINUTES} minutes; you can use the rest of TraceGrid meanwhile.`}</p>
          <button type="submit" disabled={busy || queueing || missing.length > 0} className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{busy || queueing ? <Loader2 className="h-4 w-4 animate-spin" /> : emailWhenDone ? <Mail className="h-4 w-4" /> : <Radio className="h-4 w-4" />}{emailWhenDone ? 'Analyze and email' : 'Analyze'}</button>
        </div>
      </form>

      {busy && (
        <section aria-label="Run progress" className="rounded-2xl border border-violet-400/20 bg-violet-500/5 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p aria-live="polite" className="flex min-w-0 items-start gap-2 text-sm text-violet-100"><Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" /><span className="break-words">{progress[progress.length - 1]?.message ?? 'Starting the run'}</span></p>
            <button type="button" onClick={stopRun} className="flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-400"><Square className="h-3 w-3" />Stop</button>
          </div>
          <p className="mt-1 text-xs text-slate-400">{clock(elapsed)} of up to {CEILING_MINUTES}:00 · {run.subject ? `${run.subject} · ` : ''}it keeps going while you use the rest of TraceGrid. Reloading the page, signing out or pressing Stop ends it; credits already used are not returned.</p>
          {progress.length > 1 && <ol className="mt-3 space-y-1 text-xs text-slate-400">{progress.slice(0, -1).map((event, index) => <li key={`${index}-${event.message}`} className="break-words">✓ {event.message}</li>)}</ol>}
        </section>
      )}
      {stopped && <IntakeStop stopped={stopped} working={busy || queueing} onEdit={edit} onClaim={() => { void asClaim(); }} />}
      {queueNotice && <p role="status" className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm text-amber-200">{queueNotice}</p>}
      {deliveries.length > 0 && (
        <section aria-label="Emailed runs" className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">Emailed runs</h2>
          <ul className="space-y-2">{deliveries.map(delivery => <EmailedRun key={delivery.id} delivery={delivery} notes={deliveryNotes[delivery.id]} />)}</ul>
          <p className="text-xs text-slate-500">These run on TraceGrid&apos;s servers and are emailed when complete, whether or not this page stays open.</p>
        </section>
      )}
      {notice && <p role="status" className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm text-amber-200">{notice}</p>}
      {result && (
        <section aria-label="Information domain analysis" className="space-y-3 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5">
          {(() => { const rounds = result.run.rounds.filter(round => round.analysed !== false).length; return <p className="text-xs text-slate-400">{rounds} round{rounds === 1 ? '' : 's'} · {result.sources} source{result.sources === 1 ? '' : 's'}, {result.readInFull} read in full · {clock(result.run.durationMs)}{result.run.stop ? ` · ${result.run.stop.detail}` : ''}</p>; })()}
          <p className="text-xs text-slate-500">Not saved to your workspace. Download the PDF to keep it; anyone you share it with can verify it.</p>
          {(result.notices ?? []).length > 0 && (
            <div aria-label="Run notices" className="rounded-xl border border-slate-700/50 bg-slate-950/50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Run notices</p>
              <ul className="mt-1 space-y-1 text-xs leading-5 text-slate-300">{(result.notices ?? []).map(item => <li key={item} className="break-words">• {item}</li>)}</ul>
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

      <p className="text-xs leading-5 text-slate-500">{INFORMATION_DOMAIN_SUMMARY}</p>
    </div>
  );
}
