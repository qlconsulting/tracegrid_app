import 'server-only';
import { issueBriefingDeck } from '@/lib/tracegrid/briefing-deck/issue';
import { printDocument } from '@/lib/tracegrid/deliverable-export';
import { issueReportPdf, pdfBase64, reportIssuingProblem, type IssuedReport, type ReportDocumentInput, type ReportSurface } from '@/lib/tracegrid/report-pdf';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { readBrief, sameAddress, type Brief, type BriefEvidence } from './brief';
import { ANALYST_MS, SELECT_MS, runAnalysts, type AnalystReport } from './analysts';
import { AGENT_NAMES, AGENT_ORIGIN, collectAgents, extractMedia, numbered, readCollectedPage, type AgentBatch, type Dependencies as CollectorDependencies } from './collectors';
import { AUDIT_MS, BATCH_AUDIT_MS, auditBrief, auditEvidence, type AuditOutcome } from './conductor';
import { ANALYST_NAMES, POLL_MS, RESEARCH_GRACE_MS, RESEARCH_WAIT_MS, RUN_CEILING_MS, platformName, researchQuery, researchSubject, type IssuedFile, type Lane, type LaneCounts, type ProgressEvent, type ProgressStage, type RunSummary, type SocialResearchOutcome, type SocialResearchRequest } from './contract';
import { socialResearchDeck } from './deck';
import { createResearchJob, localTryKey, waitForResearch, type ResearchJob, type WaitOptions } from './localtry';
import { appModelCredentials, loadAppModel, type AppModel } from './model';
import { DELIVERABLE_NAME, renderSocialResearchReport, socialResearchReport } from './report';

/*
 * One Social Research run (owner direction, 2026-10-16), as a continuous collection rather than a chain of waits:
 *
 *   research job started (a7's lane, LocalTry, up to 30 minutes) ─┐
 *   Browser Collector (a3) ──► batch ──► Conductor audits ──► working report updated
 *   Signal Monitor (a4)    ──► batch ──► Conductor audits ──► working report updated
 *   Artifact Extraction (a8), when media is asked for, on the kept sources ──► working report updated
 *   research brief ready ──► Conductor audits it ──► final report composed ──► protected PDF (and deck) issued
 *
 * The Mission Conductor never waits for everything to arrive before it starts: each batch is audited the moment it lands
 * and the working report is recomposed from the audited whole, so the final step is one more recomposition, not the
 * start of the work. A lane that fails or finds nothing is a noted gap; the run stops for want of sources only when the
 * research and the collectors both come back empty (owner guardrail, 2026-10-16). An emailed run calls the same steps
 * from TraceGrid's servers across scheduler slots, keeping the job and the audited agent evidence in its checkpoint.
 */

export const SOCIAL_RESEARCH_SURFACE: ReportSurface = 'social-research';
/** What a run keeps between an emailed run's scheduler slots: the job, and the agents' audited evidence once collected. */
export type ResearchCheckpoint = {
  jobId: string | null; submittedAt: number; deadline: number;
  /** Why the research job could not be started, when it could not: the run goes on with the agents' findings. */
  researchGap?: string;
  agents?: { evidence: BriefEvidence[]; notes: string[]; lanes: Pick<LaneCounts, 'browser' | 'signals' | 'media'> & { records?: number }; done: true };
};
export type SocialResearchResult = { report: IssuedReport; deck?: IssuedReport; summary: RunSummary; notices: string[] };
/** How much of an agent's excerpt an emailed run keeps in its checkpoint between slots. */
const CHECKPOINT_EXCERPT = 700, CHECKPOINT_ITEMS = 40;

/** Refuses, before anything is sent, a run that could not finish: no research key, no Mission Conductor, or no way to issue its report. */
export async function assertSocialResearchConfigured(options: { ceilingMs?: number } = {}): Promise<void> {
  if (!localTryKey()) throw new RuntimeFailure('not_configured', 'An administrator must add LOCALTRY_RESEARCH_API_KEY before Social Research can run. Nothing was run.', 503);
  if (!appModelCredentials()) throw new RuntimeFailure('not_configured', 'The Mission Conductor needs TraceGrid intelligence (TEABLE_AI_API_BASE_URL and TEABLE_AI_API_KEY) to audit the research. Nothing was run.', 503);
  const problem = await reportIssuingProblem({ until: new Date(Date.now() + (options.ceilingMs ?? RUN_CEILING_MS) + 60_000) });
  if (problem) throw new RuntimeFailure('not_configured', `${problem} Nothing was run.`, 503);
}

type Dependencies = {
  create?: typeof createResearchJob;
  wait?: (id: string, key: string, options: WaitOptions) => Promise<ResearchJob | null>;
  model?: (signal: AbortSignal) => Promise<AppModel | null>;
  audit?: typeof auditBrief;
  auditEvidence?: typeof auditEvidence;
  collect?: typeof collectAgents;
  analysts?: typeof runAnalysts;
  media?: typeof extractMedia;
  readPage?: typeof readCollectedPage;
  collectors?: CollectorDependencies;
  issue?: (input: ReportDocumentInput, signal: AbortSignal) => Promise<IssuedReport>;
  issueDeck?: (spec: ReturnType<typeof socialResearchDeck>, options: { surface: ReportSurface; issuedBy: string; signal: AbortSignal }) => Promise<IssuedReport>;
  key?: string;
};
export type RunOptions = {
  signal: AbortSignal;
  issuedBy: string;
  emit?: (event: ProgressEvent) => void;
  /** What a previous slot of this run kept; the job is followed, never started again, and audited agent evidence is reused. */
  checkpoint?: ResearchCheckpoint | null;
  /** Called whenever the run has something new to keep: an emailed run saves it before it waits. */
  onCheckpoint?: (checkpoint: ResearchCheckpoint) => Promise<void>;
  /** Stop waiting at this time and return the checkpoint (an emailed run's scheduler slot). */
  waitUntil?: number;
  pollMs?: number;
  now?: () => number;
  pause?: WaitOptions['pause'];
  deps?: Dependencies;
};

const COLLECTING = /^(?:queued|pending|accepted|created|started|running|collecting|in[_ -]?progress|processing)?$/;
const reason = (error: unknown) => error instanceof RuntimeFailure ? error.message.replace(/\.$/, '') : 'an unexpected error';

async function appModel(signal: AbortSignal): Promise<AppModel | null> {
  const credentials = appModelCredentials();
  if (!credentials) return null;
  try { return await loadAppModel(credentials, signal); } catch (error) { if (signal.aborted) throw error; return null; }
}
/** The agents' evidence as an emailed run keeps it between slots: bounded, excerpts cut. */
const forCheckpoint = (evidence: readonly BriefEvidence[]): BriefEvidence[] => evidence.slice(0, CHECKPOINT_ITEMS).map(item => ({ ...item, excerpt: item.excerpt.slice(0, CHECKPOINT_EXCERPT) }));

/** Runs the research to its issued report, or returns the checkpoint when `waitUntil` passes first. */
export async function runSocialResearch(request: SocialResearchRequest, options: RunOptions): Promise<SocialResearchResult | { pending: ResearchCheckpoint }> {
  const deps = options.deps ?? {}, now = options.now ?? Date.now, started = now();
  const key = deps.key ?? localTryKey();
  const place = platformName(request.platform);
  const emit = (stage: ProgressStage, lane: Lane, message: string) => options.emit?.({ type: 'progress', stage, lane, message, elapsedMs: Math.max(0, now() - started) });
  const notices: string[] = [];
  let checkpoint: ResearchCheckpoint = options.checkpoint ?? { jobId: null, submittedAt: now(), deadline: now() + RESEARCH_WAIT_MS + RESEARCH_GRACE_MS };
  const keep = async (change: Partial<ResearchCheckpoint>) => { checkpoint = { ...checkpoint, ...change }; await options.onCheckpoint?.(checkpoint); };

  // 1. The research job (a7's lane) is started first, so its 30 minutes overlap everything that follows. A start that fails
  //    is a gap, not the end: the agents may still surface findings (owner guardrail).
  if (!checkpoint.jobId && !checkpoint.researchGap) {
    emit('starting', 'research', request.mode === 'collect-url' ? 'Sending the address to the research service' : `Sending the discovery query for ${place} to the research service`);
    try {
      const job = await (deps.create ?? createResearchJob)({ query: researchQuery(request), platform: request.platform, ...(request.mode === 'discover' ? { limit: request.limit } : {}), depth: request.depth }, key, options.signal);
      await keep({ jobId: job.id, submittedAt: now(), deadline: now() + RESEARCH_WAIT_MS + RESEARCH_GRACE_MS });
      emit('collecting', 'research', `The research is collecting ${request.mode === 'collect-url' ? 'the content at the address' : `public sources on ${place}`}. A research run can take up to 30 minutes.`);
    } catch (error) {
      if (options.signal.aborted) throw error;
      await keep({ researchGap: `The research service could not start this research (${reason(error)}); the report rests on what the agents collected.` });
      emit('collecting', 'research', 'The research service could not start; the agents go on without it.');
    }
  }

  // 2. The agents, together, each batch audited the moment it lands; the working report is recomposed after each.
  const model = await (deps.model ?? appModel)(options.signal);
  let working: BriefEvidence[] = checkpoint.agents?.evidence ?? [];
  const lanes: LaneCounts = { research: 0, records: checkpoint.agents?.lanes.records ?? 0, browser: checkpoint.agents?.lanes.browser ?? 0, signals: checkpoint.agents?.lanes.signals ?? 0, media: checkpoint.agents?.lanes.media ?? 0 };
  const LANE_OF: Record<'a3' | 'a4' | 'a7', Lane> = { a3: 'browser', a4: 'signals', a7: 'records' };
  if (checkpoint.agents) notices.push(...checkpoint.agents.notes);
  const taken = () => new Set(working.map(item => item.id));
  const draftLine = () => `Working report: ${working.length} ${working.length === 1 ? 'source' : 'sources'} kept so far`;
  if (!checkpoint.agents) {
    const agentNotes: string[] = [];
    emit('collecting', 'records', 'The Research agent is running its record and news searches');
    emit('collecting', 'browser', request.mode === 'collect-url' ? 'The Browser Collector is reading the address' : 'The Browser Collector is searching the public web');
    emit('collecting', 'signals', 'The Signal Monitor is reading the social platforms');
    const onBatch = async (batch: AgentBatch) => {
      if (batch.agent === 'a8') return;
      const lane = LANE_OF[batch.agent];
      agentNotes.push(...batch.notes);
      // Nothing an agent found that the run already holds is kept twice.
      const held = new Set(working.map(item => sameAddress(item.url)));
      const fresh = numbered(batch.evidence.filter(item => !held.has(sameAddress(item.url))), AGENT_ORIGIN[batch.agent], taken());
      if (!fresh.length) { emit('auditing', lane, `${AGENT_NAMES[batch.agent]} returned nothing new to audit`); return; }
      emit('auditing', 'conductor', `The Mission Conductor is auditing the ${AGENT_NAMES[batch.agent]}'s ${fresh.length} ${fresh.length === 1 ? 'source' : 'sources'}`);
      const audited = await (deps.auditEvidence ?? auditEvidence)({ request, agent: AGENT_NAMES[batch.agent], evidence: fresh, model, signal: options.signal, deadline: now() + BATCH_AUDIT_MS + 10_000, now });
      if (audited.note) agentNotes.push(audited.note);
      working = [...working, ...audited.kept];
      lanes[lane] += audited.kept.length;
      emit('drafting', 'conductor', `${AGENT_NAMES[batch.agent]}: kept ${audited.kept.length} of ${fresh.length}${audited.removed ? ` (${audited.removed} set aside)` : ''} · ${draftLine()}`);
    };
    await (deps.collect ?? collectAgents)(request, { signal: options.signal, onBatch, deps: deps.collectors });
    // Collect URL: when neither the research (not yet in) nor the Browser Collector returned the page, read it directly.
    if (request.mode === 'collect-url' && !working.some(item => sameAddress(item.url) === sameAddress(request.url ?? ''))) {
      const page = await (deps.readPage ?? readCollectedPage)(request, { signal: options.signal, deps: deps.collectors });
      if (page.evidence) { working = [...working, ...numbered([page.evidence], 'supplemental', taken())]; lanes.signals += 1; }
      agentNotes.push(page.note);
    }
    // Artifact Extraction, when asked for, on what the Conductor kept.
    if (request.includeMedia && working.length) {
      emit('extracting', 'extraction', 'Artifact Extraction is pulling images, video and audio from the kept sources');
      const media = await (deps.media ?? extractMedia)(working, { signal: options.signal, deps: deps.collectors });
      working = media.evidence; lanes.media = media.pulled;
      agentNotes.push(...media.notes);
    }
    notices.push(...agentNotes);
    await keep({ agents: { evidence: forCheckpoint(working), notes: agentNotes, lanes: { records: lanes.records, browser: lanes.browser, signals: lanes.signals, media: lanes.media }, done: true } });
    emit('drafting', 'conductor', `${draftLine()}; waiting on the research brief${checkpoint.jobId ? ' (up to 30 minutes)' : ''}`);
  }

  // 3. The research brief, audited last. A job that fails or times out is a gap when the agents found something.
  let brief: Brief = readBrief(null);
  let audit: AuditOutcome | null = null;
  let researchGap = checkpoint.researchGap;
  let researchCompleted = false;
  if (checkpoint.jobId && !researchGap) {
    const until = Math.min(checkpoint.deadline, options.waitUntil ?? checkpoint.deadline);
    let job: ResearchJob | null = null;
    try {
      job = await (deps.wait ?? waitForResearch)(checkpoint.jobId, key, {
        signal: options.signal, until, pollMs: options.pollMs ?? POLL_MS, immediate: Boolean(options.checkpoint?.jobId), now, pause: options.pause,
        onStatus: current => { if (!COLLECTING.test(current.state) || /^(?:running|analyzing|processing)$/.test(current.analysisStatus)) emit('analyzing', 'research', request.depth === 'deep' ? 'The research has its sources and is running its follow-up searches and creative pass' : 'The research has its sources and is analyzing them'); },
      });
    } catch (error) {
      if (options.signal.aborted) throw error;
      if (!working.length) throw error;
      researchGap = `The research did not finish (${reason(error)}); the report rests on what the agents collected.`;
    }
    if (!job && !researchGap) {
      if (options.waitUntil !== undefined && now() < checkpoint.deadline) return { pending: checkpoint };
      if (!working.length) throw new RuntimeFailure('timeout', 'The research did not finish within 35 minutes and the agents found no source, so nothing was issued. The research service may still finish it and charge for it.', 504);
      researchGap = 'The research did not finish within 35 minutes; the report rests on what the agents collected. The research service may still finish it and charge for it.';
    }
    if (job) {
      researchCompleted = true;
      brief = readBrief(job.analysis);
      emit('auditing', 'conductor', 'The Mission Conductor is auditing the research brief for what bears on the inquiry');
      audit = await (deps.audit ?? auditBrief)({ request, brief, model, signal: options.signal, deadline: now() + AUDIT_MS + 10_000, now });
      brief = audit.brief;
      notices.push(...audit.notes);
      lanes.research = brief.evidence.length;
      if (!brief.evidence.length && !working.length) throw new RuntimeFailure('provider_error', readBrief(job.analysis).evidence.length ? 'No public source relevant to the inquiry remained after the Mission Conductor\'s review, and the agents found none, so no report was issued.' : 'The research returned no public source TraceGrid can cite, and the agents found none, so no report was issued.', 502);
      if (!brief.evidence.length) researchGap = readBrief(job.analysis).evidence.length ? 'The research returned sources, but none bore on the inquiry after the Mission Conductor\'s review; the report rests on what the agents collected.' : 'The research returned no public source TraceGrid can cite; the report rests on what the agents collected.';
    }
  } else if (!working.length) {
    throw new RuntimeFailure('provider_error', `${researchGap ?? 'The research could not run'} The agents found no source either, so no report was issued.`.replace(/\.\s*The agents/, '. The agents'), 502);
  }
  if (researchGap) notices.push(researchGap);
  // What an agent found that the brief also returned is kept once, as the brief's (its claims cite it).
  const briefAddresses = new Set(brief.evidence.map(item => sameAddress(item.url)));
  const collected = working.filter(item => !briefAddresses.has(sameAddress(item.url)));

  // 4. Every collection is complete: the Conductor activates the analytic agents the evidence needs, and they read it.
  const corpus = [...brief.evidence, ...collected];
  let analyses: AnalystReport[] = [];
  let analystNote: string | undefined;
  if (corpus.length) {
    emit('analyzing', 'conductor', 'The Mission Conductor is deciding which analytic agents the kept evidence needs');
    const analysis = await (deps.analysts ?? runAnalysts)({
      request, evidence: corpus, brief, model, signal: options.signal, deadline: now() + ANALYST_MS + SELECT_MS + 10_000, now,
      onSelected: selection => emit('analyzing', 'analysis', selection.selected.length ? `Activated: ${selection.selected.map(id => ANALYST_NAMES[id]).join(', ')}; reading the kept sources` : 'No analytic agent was needed for this evidence'),
    });
    analyses = analysis.reports;
    analystNote = analysis.selection.note;
    notices.push(...analysis.reports.flatMap(report => report.note ? [report.note] : []));
    if (analystNote) notices.push(analystNote);
    for (const report of analysis.reports) emit('drafting', 'analysis', `${ANALYST_NAMES[report.agent]}: ${report.findings.length} ${report.findings.length === 1 ? 'finding' : 'findings'} kept`);
  }

  // 5. The final composition and the issued documents.
  emit('issuing', 'run', 'Composing the report in the TraceGrid Report Standard and issuing it');
  const generatedAt = new Date(now()).toISOString();
  const built = socialResearchReport({ request, brief, collected, researchGap, includeMedia: request.includeMedia, analyses, analystNote });
  const rendered = renderSocialResearchReport(built, generatedAt);
  const input: ReportDocumentInput = { document: printDocument(rendered), filename: rendered.filename, documentId: rendered.documentId, title: rendered.title, subject: DELIVERABLE_NAME, issuedBy: options.issuedBy };
  const report = await (deps.issue ?? ((document, signal) => issueReportPdf(document, SOCIAL_RESEARCH_SURFACE, { signal })))(input, options.signal);
  if (built.withheld) notices.push(`${built.withheld} ${built.withheld === 1 ? 'statement was' : 'statements were'} withheld from the report because ${built.withheld === 1 ? 'it states' : 'they state'} a figure or marking the collected sources do not carry.`);
  let deck: IssuedReport | undefined;
  if (request.briefingDeck) {
    try {
      const spec = socialResearchDeck({ report: built.report, sources: built.sources, subject: researchSubject(request), date: generatedAt.slice(0, 10) });
      deck = await (deps.issueDeck ?? issueBriefingDeck)(spec, { surface: SOCIAL_RESEARCH_SURFACE, issuedBy: options.issuedBy, signal: options.signal });
    } catch (error) {
      if (options.signal.aborted) throw error;
      notices.push(`The briefing deck could not be issued (${reason(error)}); the report was.`);
    }
  }
  const sources = brief.evidence.length + collected.length;
  return {
    report, ...(deck ? { deck } : {}), notices: [...new Set(notices)],
    summary: { mode: request.mode, platform: request.platform, depth: request.depth, sources, supplemental: collected.length, claims: brief.claims.length, durationMs: Math.max(0, now() - Math.min(started, checkpoint.submittedAt)), lanes, researchCompleted, analysts: analyses.map(report => ({ agent: report.agent, name: ANALYST_NAMES[report.agent], findings: report.findings.length })) },
  };
}

/** The run in the page: it waits for the research to its end. */
export async function analyzeSocialResearch(request: SocialResearchRequest, options: Omit<RunOptions, 'waitUntil' | 'checkpoint' | 'onCheckpoint'>): Promise<SocialResearchResult> {
  const result = await runSocialResearch(request, options);
  if ('pending' in result) throw new RuntimeFailure('timeout', 'The research did not finish in time, so nothing was issued.', 504);
  return result;
}

const fileOf = (issued: IssuedReport): IssuedFile => ({ base64: pdfBase64(issued.pdf), filename: issued.filename, documentId: issued.documentId, title: issued.title, signed: issued.signed });
/** What the page receives: the issued PDFs and how the run went, never the report's markup. */
export function outcomeOf(result: SocialResearchResult): SocialResearchOutcome {
  return { report: fileOf(result.report), ...(result.deck ? { deck: fileOf(result.deck) } : {}), summary: result.summary, notices: result.notices };
}
