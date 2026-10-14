'use client';

import { createContext, useContext, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ExternalLink, Loader2, Radio } from 'lucide-react';
import { CONDUITS, DECISION_TYPES, DEPTHS, INFORMATION_DOMAIN_RULES, INFORMATION_FACETS, RECIPIENTS, expertScope, type InformationDomainResult, type InformationFacet } from '@/lib/tracegrid/analyst/information-domain/contract';

const FACET_LABELS: Record<InformationFacet, string> = { narratives: 'Narratives', actors: 'Actors', channels: 'Channels', audiences: 'Audiences', sentiment: 'Sentiment', 'information-integrity': 'Information integrity', recommendations: 'Recommendations' };
const OUTCOMES = { collected: 'Collected', empty: 'Answered, nothing usable', failed: 'Failed', 'timed-out': 'No confirmed answer in time', 'not-configured': 'No credential, not sent', 'not-sent': 'Not sent (window closed)' } as const;
const TIMEFRAMES = [[7, 'Past week'], [30, 'Past 30 days'], [90, 'Past 90 days'], [365, 'Past year']] as const;
const input = 'mt-2 w-full rounded-xl border border-slate-700/60 bg-white/[0.03] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/50';
const select = 'mt-2 block w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200';
const heading = 'text-xs font-semibold uppercase tracking-wider text-violet-200';
const split = (value: string) => value.split(/[,;\n]/).map(item => item.trim()).filter(Boolean).slice(0, 12);

type Support = { support?: 'reporting' | 'expert-context'; sourceUrls?: string[] };
/** Citation labels match the ids in the collected-sources list (S1, S2 …). */
const SourceIds = createContext<ReadonlyMap<string, string>>(new Map());
function Sources({ urls }: { urls: string[] }) {
  const ids = useContext(SourceIds);
  return urls.length ? <span className="ml-1 inline-flex flex-wrap gap-1">{urls.map((url, index) => <a key={`${index}-${url}`} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-violet-300 hover:underline">[{ids.get(url) ?? index + 1}]<ExternalLink className="h-3 w-3" /></a>)}</span> : null;
}
const Basis = ({ item }: { item: Support }) => <>{item.support === 'expert-context' && <span className="ml-1 rounded border border-amber-400/30 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-amber-200">Expert context</span>}<Sources urls={item.sourceUrls ?? []} /></>;
const Confidence = ({ level }: { level: string }) => <span className="ml-1 rounded border border-violet-400/30 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-violet-200">{level} confidence</span>;
const Section = ({ title, show, children }: { title: string; show: boolean; children: ReactNode }) => show ? <div><h3 className={heading}>{title}</h3><div className="mt-2">{children}</div></div> : null;
const Detail = ({ label, value }: { label: string; value?: string | string[] }) => {
  const text = Array.isArray(value) ? value.join(', ') : value;
  return text ? <span className="block text-slate-400"><span className="text-slate-500">{label}:</span> {text}</span> : null;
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
  const [facets, setFacets] = useState<InformationFacet[]>(['narratives', 'actors', 'channels', 'audiences', 'recommendations']);
  const [timeframeDays, setTimeframeDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<InformationDomainResult | null>(null);
  const toggle = (facet: InformationFacet) => setFacets(current => current.includes(facet) ? current.filter(item => item !== facet) : [...current, facet]);
  const scope = useMemo(() => expertScope({ region, country, locality }), [region, country, locality]);
  const missing = [
    subject.trim().length < 2 && 'a subject',
    !scope && 'a region, country or locality',
    !!locality.trim() && !country.trim() && 'the country the locality is in',
    [region, country, locality].some(value => value.trim().length === 1) && 'place names of at least two characters',
    split(languages).some(value => value.length < 2 || value.length > 60) && 'languages of 2 to 60 characters',
    [actorNames, audienceNames, include, exclude].some(value => split(value).some(name => name.length > 160)) && 'names of at most 160 characters',
    purpose.trim().length < 10 && 'the purpose and desired output',
    actorMode === 'named' && !split(actorNames).length && 'the actors of interest',
    audienceMode === 'named' && !split(audienceNames).length && 'the audiences of interest',
    sourceMode === 'restricted' && !split(include).length && 'the sources to use',
    !facets.length && 'at least one facet',
  ].filter(Boolean) as string[];

  async function analyze(event: FormEvent) {
    event.preventDefault();
    if (busy || missing.length) return;
    setBusy(true); setNotice(''); setResult(null);
    try {
      const body = {
        subject: subject.trim(), region: region.trim() || undefined, country: country.trim() || undefined, locality: locality.trim() || undefined,
        purpose: purpose.trim(), decisionType, recipient, depth, languages: split(languages).slice(0, 6),
        actors: { mode: actorMode, names: actorMode === 'named' ? split(actorNames) : [] },
        audiences: { mode: audienceMode, names: audienceMode === 'named' ? split(audienceNames) : [] },
        sources: { mode: sourceMode, include: sourceMode === 'restricted' ? split(include) : [], exclude: split(exclude) },
        facets, timeframeDays,
      };
      const response = await fetch('/api/analyst/information-domain', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error?.message ?? 'The analysis could not be completed.');
      setResult(data as InformationDomainResult);
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : 'The analysis could not be completed.');
    } finally { setBusy(false); }
  }

  const channels = result?.channels;
  const sourceIds = useMemo(() => new Map((result?.sources ?? []).map(source => [source.url, source.id])), [result]);
  return (
    <div className="space-y-6">
      <header>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-violet-300/80">Analyst Workspace</p>
        <h1 className="mt-2 text-2xl font-bold text-white">Information Domain Analysis</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">Map narratives, actors, channels and audiences in the information environment around a subject.</p>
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
          <p className="mt-2 text-xs leading-5 text-slate-400">{scope ? <>The analyst will be a <span className="text-violet-200">{scope.label.toLowerCase().replace(/:.*/, '')}</span> on <span className="text-violet-200">{scope.focus}</span>{scope.within.length ? <> (context: {scope.within.join(', ')})</> : null}.</> : 'Enter at least one. The analyst is an expert at the most specific level you give.'} A locality needs its country, and a named country also loads its latest Country PMESII table.</p>
        </fieldset>

        <label className="block text-xs font-semibold text-slate-300">Purpose and desired output
          <textarea value={purpose} onChange={event => setPurpose(event.target.value)} maxLength={1500} rows={3} placeholder="What decision this supports and what you need back, e.g. recommend lawful messaging approaches to counter PRC narratives among displaced communities" className={input} />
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
            {sourceMode === 'restricted' && <label className="block text-slate-400">Use only<input value={include} onChange={event => setInclude(event.target.value)} placeholder="Outlet names or domains, e.g. laotiantimes.com" className={input} /></label>}
            <label className="block text-slate-400">Exclude (optional)<input value={exclude} onChange={event => setExclude(event.target.value)} placeholder="Outlet names or domains" className={input} /></label>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-xs font-semibold text-slate-300">Facets</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {INFORMATION_FACETS.map(facet => <button key={facet} type="button" aria-pressed={facets.includes(facet)} onClick={() => toggle(facet)} className={`rounded-lg border px-3 py-1.5 text-xs ${facets.includes(facet) ? 'border-violet-400/50 bg-violet-500/15 text-violet-100' : 'border-slate-700 text-slate-400 hover:text-white'}`}>{FACET_LABELS[facet]}</button>)}
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-400">Channels includes culture and reception, and who controls and has access to the media.</p>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-slate-500">{busy ? 'Collectors are gathering sources, then Axiom Forge prepares the expert analyst and TraceGrid intelligence writes the analysis. This can take up to four minutes.' : missing.length ? `Still needed: ${missing.join(', ')}.` : 'Ready.'}</p>
          <button type="submit" disabled={busy || missing.length > 0} className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />}Analyze</button>
        </div>
      </form>

      {notice && <p role="status" className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm text-amber-200">{notice}</p>}
      {result && channels && (
        <SourceIds.Provider value={sourceIds}>
        <section aria-label="Information domain analysis" className="space-y-5 rounded-2xl border border-slate-700/50 bg-slate-950/40 p-5">
          <div>
            <h2 className="text-sm font-semibold text-white">{result.subject}</h2>
            <p className="mt-1 text-xs text-slate-400">{result.agent.scope.label} · {result.agent.generator === 'axiom-forge' ? 'Built by Axiom Forge' : 'Built by TraceGrid without a model'}</p>
          </div>

          <Section title="Bottom line" show={result.bottomLine.length > 0}>
            <ol className="space-y-2">{result.bottomLine.map((item, index) => <li key={`${index}-${item.judgment}`} className="text-sm leading-6 text-slate-200">{item.judgment}<Confidence level={item.confidence} /><Basis item={item} /><span className="block text-xs text-slate-400">{item.rationale}</span></li>)}</ol>
          </Section>
          <Section title="So what" show={!!result.soWhat}><p className="text-sm leading-6 text-slate-300">{result.soWhat}</p></Section>
          <Section title="Sub-environments" show={result.subEnvironments.length > 0}>
            <ul className="space-y-1">{result.subEnvironments.map((item, index) => <li key={`${index}-${item.name}`} className="text-sm text-slate-300"><span className="font-semibold text-slate-100">{item.name}</span> · {item.description}<Basis item={item} /></li>)}</ul>
          </Section>
          <Section title="Narratives" show={result.narratives.length > 0}>
            <ul className="space-y-3">{result.narratives.map((item, index) => <li key={`${index}-${item.title}`} className="text-sm leading-6 text-slate-300"><span className="font-semibold text-slate-100">{item.title}</span> · {item.sponsor}<Basis item={item} /><span className="block">{item.claim}</span><span className="text-xs"><Detail label="Themes" value={item.themes} /><Detail label="Vehicles" value={item.vehicles} /><Detail label="Target audiences" value={item.targetAudiences} /><Detail label="Counter-narratives" value={item.counterNarratives} /></span></li>)}</ul>
          </Section>
          <Section title="Actors" show={result.actors.length > 0}>
            <ul className="space-y-2">{result.actors.map((item, index) => <li key={`${index}-${item.name}`} className="text-sm text-slate-300"><span className="font-semibold text-slate-100">{item.name}</span> · {item.type} · {item.role}<Basis item={item} /><span className="text-xs"><Detail label="Authority or reach" value={item.authority} /><Detail label="Alignment" value={item.alignment} /></span></li>)}</ul>
          </Section>
          <Section title="Channels" show={[channels.reception, channels.control, channels.outlets, channels.measures].some(list => list.length > 0)}>
            <div className="space-y-3">
              {channels.reception.length > 0 && <div><h4 className="text-xs font-semibold text-slate-200">Reception factors</h4><ul className="mt-1 space-y-1">{channels.reception.map((item, index) => <li key={`${index}-${item.factor}`} className="text-sm text-slate-300"><span className="font-semibold text-slate-100">{item.factor}</span> · {item.effect}<Basis item={item} /></li>)}</ul></div>}
              {channels.control.length > 0 && <div><h4 className="text-xs font-semibold text-slate-200">Control and access</h4><ul className="mt-1 space-y-1">{channels.control.map((item, index) => <li key={`${index}-${item.mechanism}`} className="text-sm text-slate-300"><span className="font-semibold text-slate-100">{item.mechanism}</span> · {item.description}<Basis item={item} /></li>)}</ul></div>}
              {channels.outlets.length > 0 && <div><h4 className="text-xs font-semibold text-slate-200">Outlets</h4><ul className="mt-1 space-y-2">{channels.outlets.map((item, index) => <li key={`${index}-${item.platform}-${item.name}`} className="text-sm text-slate-300"><span className="font-semibold text-slate-100">{item.name}</span> · {item.platform}<Basis item={item} /><span className="text-xs"><Detail label="Owner" value={item.owner} /><Detail label="Alignment" value={item.alignment} /><Detail label="Reach" value={item.reach} /><Detail label="Audience" value={item.audience} /><Detail label="Language" value={item.language} /></span></li>)}</ul></div>}
              {channels.measures.length > 0 && <div><h4 className="text-xs font-semibold text-slate-200">Measures</h4><ul className="mt-1 space-y-1">{channels.measures.map((item, index) => <li key={`${index}-${item.measure}`} className="text-sm text-slate-300">{item.measure}: <span className="text-slate-100">{item.value}</span>{item.asOf ? ` (as of ${item.asOf})` : ''}<Basis item={item} /></li>)}</ul></div>}
            </div>
          </Section>
          <Section title="Audiences" show={result.audiences.length > 0}>
            <ul className="space-y-2">{result.audiences.map((item, index) => <li key={`${index}-${item.name}`} className="text-sm text-slate-300"><span className="font-semibold text-slate-100">{item.name}</span> · {item.traits}<Basis item={item} /><span className="text-xs"><Detail label="Access" value={item.access} /><Detail label="Attitudes" value={item.attitudes} /><Detail label="Vulnerabilities" value={item.vulnerabilities} /><Detail label="Influencers" value={item.influencers} /></span></li>)}</ul>
          </Section>
          <Section title="Information integrity" show={result.indicators.length > 0}>
            <ul className="space-y-1">{result.indicators.map((item, index) => <li key={`${index}-${item.label}`} className="text-sm text-slate-300"><span className="font-semibold text-slate-100">{item.label}</span> · {item.detail}<Basis item={item} /></li>)}</ul>
          </Section>
          <Section title="Recommendations" show={result.recommendations.length > 0}>
            <p className="text-xs text-slate-500">For your decision. Each rests on the judgments and sources shown.</p>
            <ol className="mt-2 space-y-3">{result.recommendations.map((item, index) => <li key={`${index}-${item.action}`} className="text-sm leading-6 text-slate-300"><span className="font-semibold text-slate-100">{item.action}</span><Confidence level={item.confidence} /><Basis item={item} /><span className="block">{item.rationale}</span><span className="text-xs"><Detail label="Audience" value={item.audience} /><Detail label="Channel" value={item.channel} /><Detail label="Risks" value={item.risks} /><Detail label="Performance indicators" value={item.performanceIndicators} /><Detail label="Effect indicators" value={item.effectIndicators} /></span></li>)}</ol>
          </Section>
          <Section title="Intelligence gaps" show={result.gaps.length > 0}>
            <ul className="space-y-1">{result.gaps.map((item, index) => <li key={`${index}-${item.gap}`} className="text-sm text-slate-300"><span className="font-semibold text-slate-100">{item.gap}</span> · {item.impact}</li>)}</ul>
          </Section>

          <details className="rounded-xl border border-slate-700/50 p-4">
            <summary className="cursor-pointer text-sm text-violet-200">Expert analyst specification ({result.agent.generator === 'axiom-forge' ? `Axiom Forge, ${result.agent.model}` : result.agent.model})</summary>
            <p className="mt-2 text-xs text-slate-400">{result.agent.notice}{result.analysisModel ? ` The analysis was written by the Teable AI app model ${result.analysisModel}.` : ''}</p>
            {(['system', 'doctrine', 'spec'] as const).map(key => <pre key={key} className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-black/30 p-3 text-xs leading-5 text-slate-300">{result.agent[key]}</pre>)}
          </details>

          <div className="rounded-xl border border-violet-400/20 bg-violet-500/5 p-4">
            <h3 className={heading}>Country PMESII running reference</h3>
            <p className="mt-2 text-xs leading-5 text-slate-300">{result.pmesii.notice}</p>
            <p className="mt-1 text-xs text-slate-500">Read {new Date(result.pmesii.readAt).toLocaleString()}</p>
            {result.pmesii.cells.length > 0 && <details className="mt-3"><summary className="cursor-pointer text-sm text-violet-200">Review country cells and source dates</summary><ul className="mt-3 max-h-96 space-y-3 overflow-auto">{result.pmesii.cells.map(cell => <li key={`${cell.country}-${cell.variable}-${cell.factor}`} className="rounded-lg border border-slate-700/50 p-3 text-xs leading-5 text-slate-300"><strong className="text-slate-100">{cell.country} · {cell.variable} / {cell.factor}</strong><span className="ml-2 text-amber-200">{cell.status}</span><p>{cell.assessment || 'No assessment recorded.'}</p><p className="text-slate-500">Guideline: {cell.guideline}</p><p className="text-slate-400">Source date: {cell.asOf || 'Not recorded'} · Reviewed: {cell.reviewed || 'Not recorded'}</p>{cell.sourceUrl && <a href={cell.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-violet-300 hover:underline">{cell.assessment ? 'Recorded source' : 'Starting reference (unassessed)'}</a>}</li>)}</ul></details>}
          </div>
          <div>
            <h3 className={heading}>Collected sources</h3>
            <p className="mt-1 text-xs text-slate-500">Results, headlines and snippets, not full articles · collected {new Date(result.collectedAt).toLocaleString()}{result.coverage.editions.length ? ` · news index editions: ${result.coverage.editions.join(', ')}` : ''}</p>
            <ol className="mt-2 space-y-2">{result.sources.map(source => <li key={source.id} className="text-xs leading-5"><span className="mr-1 font-mono text-slate-500">{source.id}</span><a href={source.url} target="_blank" rel="noopener noreferrer" className="break-words text-violet-300 hover:underline">{source.title}</a><p className="text-slate-500">{source.publisher} · {CONDUITS[source.conduit]} ({source.provider}{source.edition ? `, ${source.edition}` : ''}) · {source.publishedAt ? new Date(source.publishedAt).toLocaleString() : 'Undated'}</p>{source.snippet && <p className="break-words text-slate-400">{source.snippet}</p>}</li>)}</ol>
            {result.coverage.calls.length > 0 && <details className="mt-3"><summary className="cursor-pointer text-sm text-violet-200">Collector calls ({result.coverage.calls.length})</summary><ul className="mt-2 space-y-1">{result.coverage.calls.map((call, index) => <li key={`${index}-${call.operation}`} className="text-xs text-slate-400">{CONDUITS[call.conduit]} · {call.provider} · {call.operation} · <span className={call.outcome === 'collected' ? 'text-emerald-300' : call.outcome === 'empty' ? 'text-slate-300' : 'text-amber-200'}>{OUTCOMES[call.outcome]}</span>{call.returned ? ` · ${call.returned} returned, ${call.kept} kept` : ''}</li>)}</ul></details>}
          </div>
          {result.limitations.length > 0 && <div><h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200">Limitations</h3><ul className="mt-2 space-y-1">{result.limitations.map((item, index) => <li key={`${index}-${item}`} className="text-sm text-slate-400">• {item}</li>)}</ul></div>}
        </section>
        </SourceIds.Provider>
      )}

      <ul className="space-y-1 text-xs leading-5 text-slate-500">{INFORMATION_DOMAIN_RULES.map(rule => <li key={rule}>• {rule}</li>)}</ul>
    </div>
  );
}
