'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Loader2, Mail, Radio, Square } from 'lucide-react';
import { ReportDocument } from '@/components/tracegrid/ReportDocument';
import { RecipientsField, emailSummary } from '@/components/tracegrid/EmailReport';
import { DECISION_TYPES, DEEP_FACETS, DEPTHS, ENTITY_SEARCH_RULES, ENTITY_TYPES, OPTIONAL_FACETS, RECIPIENTS, RUN_CEILING_MS, STATUS_SCOPED_TYPES, SUBJECT_STATUSES, deepLayersAllowed, entityScope, publicHttps, splitEntries, type EntityType, type OptionalFacet, type PremiseStatus, type SubjectStatus } from '@/lib/tracegrid/analyst/entity-search/contract';
import { EMAILED_RUN_CEILING_MS, MAX_EMAILED_PDF_BYTES, recipientsProblem, splitRecipients, type DeliveryView } from '@/lib/tracegrid/report-delivery/contract';
import { sourceIds, sourceScopeGroups } from '@/lib/tracegrid/source-governance';
import { cancelEmailedRun, dismissEmailedRun, editIntake, queueEmailedRun, runAsClaim, startRun, stopRun, updateDraft, useFollowDeliveries, useEntitySearchRun, useOpenDeliveries, type Draft, type StoppedRun } from './run-store';

const FACET_LABELS: Record<OptionalFacet, string> = { sentiment: 'Sentiment (GRIDICON)', 'decision-profile': 'Decision-making profile', influence: 'Influence exposure & susceptibility', sphere: 'Sphere of influence', recommendations: 'Recommendations' };
const TIMEFRAMES = [[7, 'Past week'], [30, 'Past 30 days'], [90, 'Past 90 days'], [365, 'Past year']] as const;
// The mission intake's social platforms, in the same order as its source buttons.
const SOCIAL_SITES = [...sourceScopeGroups[0].items].sort(([left], [right]) => sourceIds.indexOf(left) - sourceIds.indexOf(right));
const CEILING_MINUTES = Math.round(RUN_CEILING_MS / 60_000), EMAILED_MINUTES = Math.round(EMAILED_RUN_CEILING_MS / 60_000);
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const input = 'mt-2 w-full rounded-xl border border-slate-700/60 bg-white/[0.03] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50';
const select = 'mt-2 block w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200';
const entries = splitEntries;
const split = (value: string) => entries(value).slice(0, 16);

/**
 * Axiom Forge Geographic Context options. Labels and values are copied from
 * `vendor/axiom-forge/app/axiom/store/agentState.js` (`regions`, `countriesByRegion`)
 * and the empty country state in `AgentStep1_Identity.jsx`.
 */
const LOCATION_REGIONS = [
  { value: '', label: '-- Select Region --' },
  { value: 'North America', label: 'North America' },
  { value: 'Europe', label: 'Europe' },
  { value: 'Asia-Pacific', label: 'Asia-Pacific' },
  { value: 'Middle East', label: 'Middle East' },
  { value: 'Africa', label: 'Africa' },
  { value: 'Latin America', label: 'Latin America' },
  { value: 'Global/Multi-Regional', label: 'Global / Multi-Regional' },
] as const;
const COUNTRIES_BY_REGION: Record<string, readonly { value: string; label: string }[]> = {
  'North America': [
    { value: '', label: '-- Select Country --' },
    { value: 'United States', label: 'United States' },
    { value: 'Canada', label: 'Canada' },
    { value: 'Mexico', label: 'Mexico' },
  ],
  Europe: [
    { value: '', label: '-- Select Country --' },
    { value: 'United Kingdom', label: 'United Kingdom' },
    { value: 'Germany', label: 'Germany' },
    { value: 'France', label: 'France' },
    { value: 'Italy', label: 'Italy' },
    { value: 'Spain', label: 'Spain' },
    { value: 'Poland', label: 'Poland' },
    { value: 'Netherlands', label: 'Netherlands' },
    { value: 'Other Europe', label: 'Other European Country' },
  ],
  'Asia-Pacific': [
    { value: '', label: '-- Select Country --' },
    { value: 'Japan', label: 'Japan' },
    { value: 'South Korea', label: 'South Korea' },
    { value: 'Australia', label: 'Australia' },
    { value: 'India', label: 'India' },
    { value: 'Singapore', label: 'Singapore' },
    { value: 'Philippines', label: 'Philippines' },
    { value: 'Thailand', label: 'Thailand' },
    { value: 'Other Asia-Pacific', label: 'Other Asia-Pacific Country' },
  ],
  'Middle East': [
    { value: '', label: '-- Select Country --' },
    { value: 'Israel', label: 'Israel' },
    { value: 'Saudi Arabia', label: 'Saudi Arabia' },
    { value: 'United Arab Emirates', label: 'United Arab Emirates' },
    { value: 'Jordan', label: 'Jordan' },
    { value: 'Qatar', label: 'Qatar' },
    { value: 'Other Middle East', label: 'Other Middle East Country' },
  ],
  Africa: [
    { value: '', label: '-- Select Country --' },
    { value: 'Egypt', label: 'Egypt' },
    { value: 'South Africa', label: 'South Africa' },
    { value: 'Kenya', label: 'Kenya' },
    { value: 'Nigeria', label: 'Nigeria' },
    { value: 'Other Africa', label: 'Other African Country' },
  ],
  'Latin America': [
    { value: '', label: '-- Select Country --' },
    { value: 'Brazil', label: 'Brazil' },
    { value: 'Colombia', label: 'Colombia' },
    { value: 'Argentina', label: 'Argentina' },
    { value: 'Chile', label: 'Chile' },
    { value: 'Other Latin America', label: 'Other Latin American Country' },
  ],
  'Global/Multi-Regional': [
    { value: '', label: 'Global / No Specific Country' },
  ],
};
const COUNTRY_BEFORE_REGION = [{ value: '', label: '-- Select Region First --' }] as const;
/** An "Other …" country option already on the Geographic Context lists, such as "Other European Country". */
const isOtherCountryOption = (option: { value: string; label: string }) => option.value.startsWith('Other ') || option.label.startsWith('Other ');
/** The location line the intake already sends: the parts chosen, in the same comma-separated form a typed value used. */
const locationLine = (region: string, country: string) => [region.trim(), country.trim()].filter(Boolean).join(', ');
function locationSelection(value: string): { region: string; country: string; otherName: string } {
  const text = value.trim();
  if (!text) return { region: '', country: '', otherName: '' };
  if (LOCATION_REGIONS.some(option => option.value === text)) return { region: text, country: '', otherName: '' };
  const splitAt = text.indexOf(', ');
  if (splitAt > 0) {
    const region = text.slice(0, splitAt);
    const country = text.slice(splitAt + 2);
    const options = COUNTRIES_BY_REGION[region] ?? [];
    if (!country.includes(', ') && LOCATION_REGIONS.some(option => option.value === region)) {
      if (options.some(option => option.value === country)) return { region, country, otherName: '' };
      const other = options.find(isOtherCountryOption);
      if (other) return { region, country: other.value, otherName: country };
    }
  }
  return { region: '', country: '', otherName: '' };
}
/** Region alone is optional and is not sent. An Other option sends the typed country, never the option label. */
function submittedLocation(region: string, country: string, otherName: string): string {
  const option = (COUNTRIES_BY_REGION[region] ?? []).find(item => item.value === country);
  if (option && isOtherCountryOption(option)) {
    const typed = otherName.trim();
    return typed ? locationLine(region, typed) : '';
  }
  return country.trim() ? locationLine(region, country) : '';
}

/** The identifier and disambiguator prompts that fit each entity type (analytic standard §3). */
const TYPE_FIELDS: Record<EntityType, { subject: string; disambiguators: string; identifiers: string }> = {
  person: { subject: 'Full name', disambiguators: 'Affiliation, role, location, approximate age', identifiers: 'Known handles, aliases, emails' },
  organization: { subject: 'Company or organization name', disambiguators: 'Jurisdiction, sector, domain, registration no.', identifiers: 'Domains, tickers, registration numbers' },
  place: { subject: 'Place name or coordinates', disambiguators: 'Country/locality or coordinates', identifiers: 'Coordinates, place IDs' },
  thing: { subject: 'Object, asset, product or technology', disambiguators: 'Maker, model, serial or identifier', identifiers: 'Model numbers, serials, identifiers' },
  'online-account': { subject: '@handle or social-profile URL', disambiguators: 'Any known operator or other identifying context', identifiers: 'Other handles, linked accounts' },
  website: { subject: 'Website / domain (URL)', disambiguators: 'The URL plus any known operator', identifiers: 'Related domains, IPs, registrant' },
};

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
/**
 * Confirm-entity gate types. The page talks to POST /api/intake/resolve-entity by fetch and types the
 * JSON locally (an analyst tool reaches the encoded base only across that route, never by import).
 */
type EntityChoice = { kind: 'person' | 'company'; label: string; reference: { linkedinUrl?: string; domain?: string; personId?: string } };
type EntityCandidate = EntityChoice & { detail?: string };
type EntityResolutionView = { applicable: boolean; searched: boolean; candidates: EntityCandidate[]; notice: string };
type EntityGate =
  | { status: 'idle' }
  | { status: 'resolving' }
  | { status: 'choose'; resolution: EntityResolutionView }
  | { status: 'done'; choice: EntityChoice | null };

/** The confirm-entity gate: the base's candidates for the user to confirm before Run, or to search without one. */
function EntityChooser({ resolution, onChoose, onSkip, working }: { resolution: EntityResolutionView; onChoose: (choice: EntityChoice) => void; onSkip: () => void; working: boolean }) {
  return (
    <section aria-label="Confirm the subject" className="space-y-3 rounded-2xl border border-violet-400/30 bg-violet-500/5 p-4">
      <div>
        <p className="text-sm font-semibold text-violet-100">Confirm the subject</p>
        <p className="mt-1 text-xs leading-5 text-slate-400">{resolution.notice}</p>
      </div>
      <ul className="space-y-2">
        {resolution.candidates.map((candidate, index) => (
          <li key={index}>
            <button type="button" disabled={working} onClick={() => onChoose({ kind: candidate.kind, label: candidate.label, reference: candidate.reference })} className="w-full rounded-lg border border-slate-600 px-3 py-2 text-left text-xs text-slate-100 hover:border-violet-400 disabled:opacity-40">
              <span className="font-semibold">{candidate.label}</span>
              {candidate.detail && <span className="mt-0.5 block text-slate-400">{candidate.detail}</span>}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" disabled={working} onClick={onSkip} className="text-xs text-slate-400 underline underline-offset-2 hover:text-white disabled:opacity-40">None of these — search without a confirmed match</button>
    </section>
  );
}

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

export function EntitySearch({ session, email }: { session: string; email: string }) {
  // The run and the form live outside the page, so leaving it for another part of TraceGrid keeps both.
  const run = useEntitySearchRun(session, email);
  const { draft, busy, progress, notice, result, deliveries, stopped, deliveryNotes } = run;
  const field = <K extends keyof Draft>(key: K) => [draft[key], (value: Draft[K]) => updateDraft({ [key]: value } as Partial<Draft>)] as const;
  const [entityType, setEntityType] = field('entityType');
  const [socialSite, setSocialSite] = field('socialSite');
  const [subject, setSubject] = field('subject');
  const [disambiguators, setDisambiguators] = field('disambiguators');
  const [knownIdentifiers, setKnownIdentifiers] = field('knownIdentifiers');
  const [locationContext, setLocationContext] = field('locationContext');
  const [purpose, setPurpose] = field('purpose');
  const [decisionType, setDecisionType] = field('decisionType');
  const [recipient, setRecipient] = field('recipient');
  const [depth, setDepth] = field('depth');
  const [subjectStatus, setSubjectStatus] = field('subjectStatus');
  const [relationshipMode, setRelationshipMode] = field('relationshipMode');
  const [relationshipNames, setRelationshipNames] = field('relationshipNames');
  const [languages, setLanguages] = field('languages');
  const [sourceMode, setSourceMode] = field('sourceMode');
  const [include, setInclude] = field('include');
  const [exclude, setExclude] = field('exclude');
  const [facets, setFacets] = field('facets');
  const [timeframeDays, setTimeframeDays] = field('timeframeDays');
  const [verifyExpertContext, setVerifyExpertContext] = field('verifyExpertContext');
  const [includeImages, setIncludeImages] = field('includeImages');
  const [emailWhenDone, setEmailWhenDone] = field('emailWhenDone');
  const [emailTo, setEmailTo] = field('emailTo');
  const [queueing, setQueueing] = useState(false);
  const [queueNotice, setQueueNotice] = useState('');
  // Confirm-entity pre-Run gate state. Resetting to idle when the subject's identity changes re-resolves it.
  const [gate, setGate] = useState<EntityGate>({ status: 'idle' });
  useEffect(() => { setGate({ status: 'idle' }); }, [entityType, subject, knownIdentifiers]);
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
  const statusScoped = STATUS_SCOPED_TYPES.includes(entityType);
  const selectedSocialSite = entityType === 'online-account' ? SOCIAL_SITES.find(([id]) => id === socialSite)?.[1] : undefined;
  // Existing search and analyst context carry the site; keep the request contract and source restrictions intact.
  const searchDisambiguators = [selectedSocialSite && `on ${selectedSocialSite}`, disambiguators.trim()].filter(Boolean).join('; ');
  const locationShown = entityType === 'person' || entityType === 'organization' || entityType === 'place';
  const { region: locationRegion, country: locationCountry, otherName } = locationSelection(locationContext);
  const countryOptions = locationRegion ? (COUNTRIES_BY_REGION[locationRegion] ?? COUNTRY_BEFORE_REGION) : COUNTRY_BEFORE_REGION;
  const otherSelected = (COUNTRIES_BY_REGION[locationRegion] ?? []).some(option => option.value === locationCountry && isOtherCountryOption(option));
  const locationSent = locationShown ? submittedLocation(locationRegion, locationCountry, otherName) : '';
  const selectableStatus: SubjectStatus = subjectStatus === 'minor' ? 'public-figure' : subjectStatus;
  const scope = useMemo(() => entityScope({ entityType, subject, disambiguators: searchDisambiguators, locationContext: locationSent || undefined }), [entityType, subject, searchDisambiguators, locationSent]);
  const eligibility = deepLayersAllowed(entityType, statusScoped ? selectableStatus : undefined);
  const prompts = TYPE_FIELDS[entityType];
  const chooseRegion = (next: string) => {
    const stillValid = (COUNTRIES_BY_REGION[next] ?? []).some(option => option.value === locationCountry && option.value);
    setLocationContext(locationLine(next, stillValid ? locationCountry : ''));
  };
  const chooseOtherCountry = (typed: string) => {
    const other = (COUNTRIES_BY_REGION[locationRegion] ?? []).find(isOtherCountryOption);
    setLocationContext(locationLine(locationRegion, typed.trim() ? typed : other?.value ?? ''));
  };
  const missing = [
    subject.trim().length < 2 && 'the entity name, handle or URL',
    entityType === 'online-account' && !selectedSocialSite && 'the social media site',
    searchDisambiguators.length > 600 && 'shorter disambiguators (600 characters including the site)',
    purpose.trim().length < 10 && 'the purpose and desired output',
    relationshipMode === 'named' && !split(relationshipNames).length && 'the relationships of interest',
    sourceMode === 'restricted' && !split(include).length && 'the sources to use',
    split(languages).some(value => value.length < 2 || value.length > 60) && 'languages of 2 to 60 characters',
    emailWhenDone && recipientsProblem(emailTo) && 'valid email addresses for the report',
  ].filter(Boolean) as string[];

  const resolvable = entityType === 'person' || entityType === 'organization';
  /** Ask the encoded people/business base to resolve the subject. Any error resolves to null so a hiccup never blocks Run. */
  async function resolveEntity(): Promise<EntityResolutionView | null> {
    try {
      const response = await fetch('/api/intake/resolve-entity', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ entityType, subject: subject.trim(), disambiguators: searchDisambiguators || undefined, knownIdentifiers: split(knownIdentifiers), locationContext: locationSent || undefined }) });
      if (!response.ok) return null;
      return await response.json() as EntityResolutionView;
    } catch { return null; }
  }
  /** Start the run, carrying the confirmed base reference (if any) so the billed enrich runs at execution, not here. */
  function proceed(choice: EntityChoice | null) {
    const body = {
      entityType, subject: subject.trim(), disambiguators: searchDisambiguators || undefined, knownIdentifiers: split(knownIdentifiers), locationContext: locationSent || undefined,
      purpose: purpose.trim(), decisionType, recipient, depth, ...(statusScoped ? { subjectStatus: selectableStatus } : {}),
      relationships: { mode: relationshipMode, names: relationshipMode === 'named' ? split(relationshipNames) : [] },
      languages: split(languages).slice(0, 6), sources: { mode: sourceMode, include: sourceMode === 'restricted' ? split(include) : [], exclude: split(exclude) },
      facets, timeframeDays, verifyExpertContext, includeImages,
      ...(choice ? { resolvedEntity: { kind: choice.kind, label: choice.label, reference: choice.reference } } : {}),
    };
    if (!emailWhenDone) { void startRun(body, subject.trim()); return; }
    // The Mission Conductor reviews the intake before an emailed run is queued.
    setQueueing(true);
    queueEmailedRun(body, splitRecipients(emailTo), subject.trim())
      .catch(failure => setQueueNotice(failure instanceof Error ? failure.message : 'The analysis could not be queued for email delivery.'))
      .finally(() => setQueueing(false));
  }
  async function analyze(event: FormEvent) {
    event.preventDefault();
    if (busy || queueing || missing.length) return;
    setQueueNotice('');
    // Confirm-entity pre-Run gate (owner approval, 2026-10-16): resolve a person/organization once and require a
    // choice before Run. Nothing to confirm, or a resolution error, proceeds without a reference (agents own it).
    if (resolvable && gate.status !== 'done') {
      if (gate.status === 'resolving' || gate.status === 'choose') return;
      setGate({ status: 'resolving' });
      const resolution = await resolveEntity();
      if (resolution?.applicable && resolution.candidates.length > 0) { setGate({ status: 'choose', resolution }); return; }
      setGate({ status: 'done', choice: null });
      proceed(null);
      return;
    }
    proceed(gate.status === 'done' ? gate.choice : null);
  }
  const chooseEntity = (choice: EntityChoice) => { setGate({ status: 'done', choice }); proceed(choice); };
  const skipEntity = () => { setGate({ status: 'done', choice: null }); proceed(null); };
  /** After a stop: back to the form, or the same request as an analysis of the claim. */
  function edit() { editIntake(); document.getElementById('es-subject')?.focus(); }
  async function asClaim() {
    setQueueNotice('');
    setQueueing(true);
    try { await runAsClaim(); }
    catch (failure) { setQueueNotice(failure instanceof Error ? failure.message : 'The analysis could not be queued for email delivery.'); }
    finally { setQueueing(false); }
  }

  const deepWithheld = statusScoped && !eligibility.decision;

  return (
    <div className="space-y-6">
      <header>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300/80">Analyst Workspace</p>
        <h1 className="mt-2 text-2xl font-bold text-white">Entity Search</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">Resolve and profile a single subject of inquiry — a person, organization, place, thing, social handle or website — from its open-source digital footprint. The analysis is issued as a protected TraceGrid PDF in the TraceGrid Report Standard.</p>
      </header>

      <form onSubmit={analyze} aria-label="Entity Search request" className="space-y-5 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5 sm:p-6">
        <label className="block text-xs font-semibold text-slate-300">Entity type <span className="font-normal text-slate-400">(required)</span>
          <select name="entityType" required value={entityType} onChange={event => setEntityType(event.target.value as EntityType)} className="mt-2 block w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900/50 px-3 py-2.5 text-sm font-normal text-white outline-none focus:border-violet-400">
            {(Object.entries(ENTITY_TYPES) as [EntityType, string][]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>

        {entityType === 'online-account' && (
          <label className="block text-xs font-semibold text-slate-300">Social media site <span className="font-normal text-slate-400">(required)</span>
            <select name="socialSite" required value={socialSite} onChange={event => setSocialSite(event.target.value as Draft['socialSite'])} className="mt-2 block w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900/50 px-3 py-2.5 text-sm font-normal text-white outline-none focus:border-violet-400">
              <option value="" disabled>Select a social media site</option>
              {SOCIAL_SITES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        )}

        <label className="block text-xs font-semibold text-slate-300">Entity identifier <span className="font-normal text-slate-400">(required)</span>
          <input id="es-subject" name="subject" required minLength={2} value={subject} onChange={event => setSubject(event.target.value)} maxLength={300} placeholder={prompts.subject} className={input} />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-slate-400">Disambiguators<input value={disambiguators} onChange={event => setDisambiguators(event.target.value)} maxLength={600 - (selectedSocialSite ? selectedSocialSite.length + 5 : 0)} placeholder={prompts.disambiguators} className={input} /></label>
          <label className="block text-xs text-slate-400">Known identifiers (optional)<input value={knownIdentifiers} onChange={event => setKnownIdentifiers(event.target.value)} placeholder={prompts.identifiers} className={input} /></label>
        </div>
        {(entityType === 'person' || entityType === 'organization' || entityType === 'place') && (
          <fieldset>
            <legend className="text-xs text-slate-400">Location context</legend>
            <div className="mt-1 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-slate-400">Region (optional)
                <select aria-label="Region (optional)" value={locationRegion} onChange={event => chooseRegion(event.target.value)} className={select}>
                  {LOCATION_REGIONS.map(option => <option key={option.label} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="block text-xs text-slate-400">Country (optional)
                <select aria-label="Country (optional)" value={locationCountry} disabled={!locationRegion} onChange={event => setLocationContext(locationLine(locationRegion, event.target.value))} className={`${select} disabled:cursor-not-allowed disabled:opacity-40`}>
                  {countryOptions.map(option => <option key={option.label} value={option.value}>{option.label}</option>)}
                </select>
              </label>
            </div>
            {locationContext.trim() && !locationRegion && !locationCountry && <p className="mt-2 text-xs text-slate-400">Location context: {locationContext}</p>}
            {otherSelected && <label className="mt-3 block text-xs text-slate-400">Country name<input aria-label="Country name" value={otherName} onChange={event => chooseOtherCountry(event.target.value)} maxLength={100} placeholder="Country name" className={input} /></label>}
          </fieldset>
        )}
        <p className="text-xs leading-5 text-slate-400">{scope.context.length ? <>The investigator will be a <span className="text-violet-200">{scope.label.toLowerCase().replace(/:.*/, '')}</span> scoped to <span className="text-violet-200">{scope.subject}</span> ({scope.context.join('; ')}).</> : <>The investigator will be scoped to <span className="text-violet-200">{scope.subject || 'the subject'}</span> and its domain, sector or region. Add disambiguators to tighten the scope.</>}</p>

        {statusScoped && (
          <label className="block text-xs font-semibold text-slate-300">Subject status
            <select value={selectableStatus} onChange={event => setSubjectStatus(event.target.value as SubjectStatus)} className={select}>{(Object.entries(SUBJECT_STATUSES) as [SubjectStatus, string][]).filter(([value]) => value !== 'minor').map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
            <span className="mt-2 block font-normal leading-5 text-slate-400">Sets the safety posture. {deepWithheld ? 'For a private individual or minor, the decision-making, influence, sphere-of-influence, specific-vulnerabilities and conduit layers are withheld; minors are profiled only to what a named lawful purpose strictly requires.' : 'Public figures, public-role holders and organizations receive the full analysis, including the deep layers where the record supports them.'}</span>
          </label>
        )}

        <label className="block text-xs font-semibold text-slate-300">Purpose and desired output
          <textarea value={purpose} onChange={event => setPurpose(event.target.value)} maxLength={1500} rows={3} placeholder="What decision this supports and what you need back, e.g. due-diligence vetting of a counterparty; include a link graph and any adverse-media findings" className={input} />
        </label>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-semibold text-slate-300">Decision supported<select value={decisionType} onChange={event => setDecisionType(event.target.value as keyof typeof DECISION_TYPES)} className={select}>{Object.entries(DECISION_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="block text-xs font-semibold text-slate-300">Recipient<select value={recipient} onChange={event => setRecipient(event.target.value as keyof typeof RECIPIENTS)} className={select}>{Object.entries(RECIPIENTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="block text-xs font-semibold text-slate-300">Depth<select value={depth} onChange={event => setDepth(event.target.value as keyof typeof DEPTHS)} className={select}>{Object.entries(DEPTHS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="block text-xs font-semibold text-slate-300">Time window<select value={timeframeDays} onChange={event => setTimeframeDays(Number(event.target.value))} className={select}>{TIMEFRAMES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </div>

        <Interest legend="Relationships of interest" name="relationships" mode={relationshipMode} setMode={setRelationshipMode} names={relationshipNames} setNames={setRelationshipNames} placeholder="Named connected entities to pursue, e.g. a parent company, a known associate" />

        <label className="block text-xs font-semibold text-slate-300">Languages (optional)
          <input value={languages} onChange={event => setLanguages(event.target.value)} placeholder="e.g. Turkish, English" className={input} />
          <span className="mt-2 block font-normal leading-5 text-slate-400">Leave blank and the investigator reads the subject&apos;s own languages plus English. English plus up to two named languages are searched where the public news index has an edition; others are listed as not searched.</span>
        </label>

        <fieldset className="text-xs text-slate-300">
          <legend className="font-semibold">Sources</legend>
          <div className="mt-2 flex gap-4">
            <label className="flex items-center gap-1.5"><input type="radio" name="sources" checked={sourceMode === 'open'} onChange={() => setSourceMode('open')} />Open coverage</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="sources" checked={sourceMode === 'restricted'} onChange={() => setSourceMode('restricted')} />Only these sources</label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {sourceMode === 'restricted' && <label className="block text-slate-400">Use only
              <textarea value={include} onChange={event => setInclude(event.target.value)} rows={3} placeholder={'One per line: outlet names, domains or page links'} className={input} />
            </label>}
            <label className="block text-slate-400">Exclude (optional)
              <textarea value={exclude} onChange={event => setExclude(event.target.value)} rows={sourceMode === 'restricted' ? 3 : 2} placeholder="Outlet names or domains, one per line" className={input} />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-xs font-semibold text-slate-300">Also include</legend>
          <p className="mt-2 text-xs leading-5 text-slate-400">The report always resolves the subject, profiles it across the doctrine&apos;s dimensions, reads current reporting and accounts for circulating claims and authenticity. Add the deep layers below (on by default for eligible subjects).</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {OPTIONAL_FACETS.map(facet => {
              const withheld = DEEP_FACETS.includes(facet) && deepWithheld;
              return <button key={facet} type="button" aria-pressed={facets.includes(facet)} disabled={withheld} onClick={() => toggle(facet)} className={`rounded-lg border px-3 py-1.5 text-xs ${withheld ? 'cursor-not-allowed border-slate-800 text-slate-600' : facets.includes(facet) ? 'border-violet-400/50 bg-violet-500/15 text-violet-100' : 'border-slate-700 text-slate-400 hover:text-white'}`}>{FACET_LABELS[facet]}{withheld ? ' · withheld' : ''}</button>;
            })}
          </div>
        </fieldset>

        <label className="flex items-start gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={verifyExpertContext} onChange={event => setVerifyExpertContext(event.target.checked)} className="mt-0.5" />
          <span><span className="font-semibold">Check expert context against public sources</span><span className="mt-1 block leading-5 text-slate-400">On by default. Each entry that rests on the investigator&apos;s own knowledge is searched, the top result is read, and it is marked corroborated, contradicted or unverified.</span></span>
        </label>

        <label className="flex items-start gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={includeImages} onChange={event => setIncludeImages(event.target.checked)} className="mt-0.5" />
          <span><span className="font-semibold">Include images</span><span className="mt-1 block leading-5 text-slate-400">Off by default. When on, the report can show images the cited sources carry, labelled as unverified. An image is never treated as confirmation.</span></span>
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

        {gate.status === 'choose' && <EntityChooser resolution={gate.resolution} onChoose={chooseEntity} onSkip={skipEntity} working={busy || queueing} />}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-slate-500">{busy ? `The investigator reads in rounds for up to ${CEILING_MINUTES} minutes. You can use the rest of TraceGrid meanwhile; the run ends if you reload the page or sign out.` : gate.status === 'resolving' ? 'Resolving the subject against the people and business base…' : gate.status === 'choose' ? 'Confirm the subject above, or search without a confirmed match.' : queueing ? 'The Mission Conductor is reviewing the intake against public sources before it is queued. This takes up to a minute.' : missing.length ? `Still needed: ${missing.join(', ')}.` : emailWhenDone ? `Ready. TraceGrid runs it for up to ${EMAILED_MINUTES} minutes and emails the report.` : `Ready. A run reads in rounds for up to ${CEILING_MINUTES} minutes; you can use the rest of TraceGrid meanwhile.`}</p>
          <button type="submit" disabled={busy || queueing || missing.length > 0 || gate.status === 'resolving' || gate.status === 'choose'} className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{busy || queueing || gate.status === 'resolving' ? <Loader2 className="h-4 w-4 animate-spin" /> : emailWhenDone ? <Mail className="h-4 w-4" /> : <Radio className="h-4 w-4" />}{emailWhenDone ? 'Search and email' : 'Search'}</button>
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
        <section aria-label="Entity Search analysis" className="space-y-3 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5">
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
        </section>
      )}

      <ul className="space-y-1 text-xs leading-5 text-slate-500">{ENTITY_SEARCH_RULES.map(rule => <li key={rule}>• {rule}</li>)}</ul>
    </div>
  );
}
