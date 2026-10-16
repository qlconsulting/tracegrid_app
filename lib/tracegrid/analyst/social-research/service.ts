import 'server-only';
import { issueBriefingDeck } from '@/lib/tracegrid/briefing-deck/issue';
import { printDocument } from '@/lib/tracegrid/deliverable-export';
import { issueReportPdf, pdfBase64, reportIssuingProblem, type IssuedReport, type ReportDocumentInput, type ReportSurface } from '@/lib/tracegrid/report-pdf';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { readBrief, type Brief } from './brief';
import { AUDIT_MS, auditBrief, type AuditOutcome } from './conductor';
import { POLL_MS, RESEARCH_GRACE_MS, RESEARCH_WAIT_MS, RUN_CEILING_MS, platformName, researchQuery, researchSubject, type IssuedFile, type ProgressEvent, type ProgressStage, type RunSummary, type SocialResearchOutcome, type SocialResearchRequest } from './contract';
import { socialResearchDeck } from './deck';
import { createResearchJob, localTryKey, waitForResearch, type ResearchJob, type WaitOptions } from './localtry';
import { appModelCredentials, loadAppModel, type AppModel } from './model';
import { DELIVERABLE_NAME, renderSocialResearchReport, socialResearchReport } from './report';
import { supplementBrief, type Supplement } from './supplement';

/*
 * One Social Research run (owner direction, 2026-10-16): the research job, created once with TraceGrid's system key and
 * followed until its brief is ready (up to 30 minutes, deep runs the longest); the Mission Conductor's audit of what is
 * relevant to TraceGrid; supplemental public posts from TraceGrid's other tools; then the report in the TraceGrid Report
 * Standard, issued as a protected PDF, and the briefing deck when it was asked for. The run in the page streams its
 * progress; an emailed run calls the same steps from TraceGrid's servers, picking up the job it started earlier.
 */

export const SOCIAL_RESEARCH_SURFACE: ReportSurface = 'social-research';
/** The research job a run started: kept by an emailed run between its scheduler slots, so the job is never started twice. */
export type ResearchCheckpoint = { jobId: string; submittedAt: number; deadline: number };
export type SocialResearchResult = { report: IssuedReport; deck?: IssuedReport; summary: RunSummary; notices: string[] };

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
  supplement?: (request: SocialResearchRequest, brief: Brief, options: { signal: AbortSignal }) => Promise<Supplement>;
  issue?: (input: ReportDocumentInput, signal: AbortSignal) => Promise<IssuedReport>;
  issueDeck?: (spec: ReturnType<typeof socialResearchDeck>, options: { surface: ReportSurface; issuedBy: string; signal: AbortSignal }) => Promise<IssuedReport>;
  key?: string;
};
export type RunOptions = {
  signal: AbortSignal;
  issuedBy: string;
  emit?: (event: ProgressEvent) => void;
  /** The job a previous slot of this run started; it is followed, never started again. */
  checkpoint?: ResearchCheckpoint | null;
  /** Called once the job exists, before any wait: an emailed run saves it here. */
  onSubmitted?: (checkpoint: ResearchCheckpoint) => Promise<void>;
  /** Stop waiting at this time and return the checkpoint (an emailed run's scheduler slot). */
  waitUntil?: number;
  pollMs?: number;
  now?: () => number;
  pause?: WaitOptions['pause'];
  deps?: Dependencies;
};

const COLLECTING = /^(?:queued|pending|accepted|created|started|running|collecting|in[_ -]?progress|processing)?$/;

async function appModel(signal: AbortSignal): Promise<AppModel | null> {
  const credentials = appModelCredentials();
  if (!credentials) return null;
  try { return await loadAppModel(credentials, signal); } catch (error) { if (signal.aborted) throw error; return null; }
}

/** Runs the research to its issued report, or returns the checkpoint when `waitUntil` passes first. */
export async function runSocialResearch(request: SocialResearchRequest, options: RunOptions): Promise<SocialResearchResult | { pending: ResearchCheckpoint }> {
  const deps = options.deps ?? {}, now = options.now ?? Date.now, started = now();
  const key = deps.key ?? localTryKey();
  let stage: ProgressStage | '' = '';
  const emit = (next: ProgressStage, message: string) => { if (next === stage && next !== 'starting') return; stage = next; options.emit?.({ type: 'progress', stage: next, message, elapsedMs: Math.max(0, now() - started) }); };
  const place = platformName(request.platform);

  let checkpoint = options.checkpoint ?? null;
  if (!checkpoint) {
    emit('starting', request.mode === 'collect-url' ? 'Sending the address to the research service' : `Sending the discovery query for ${place} to the research service`);
    const job = await (deps.create ?? createResearchJob)({ query: researchQuery(request), platform: request.platform, ...(request.mode === 'discover' ? { limit: request.limit } : {}), depth: request.depth }, key, options.signal);
    checkpoint = { jobId: job.id, submittedAt: now(), deadline: now() + RESEARCH_WAIT_MS + RESEARCH_GRACE_MS };
    await options.onSubmitted?.(checkpoint);
  }
  emit('collecting', request.mode === 'collect-url' ? 'Collecting the content at the address. A research run can take up to 30 minutes.' : `Collecting public sources on ${place}. A research run can take up to 30 minutes.`);
  const until = Math.min(checkpoint.deadline, options.waitUntil ?? checkpoint.deadline);
  const job = await (deps.wait ?? waitForResearch)(checkpoint.jobId, key, {
    signal: options.signal, until, pollMs: options.pollMs ?? POLL_MS, immediate: Boolean(options.checkpoint), now, pause: options.pause,
    onStatus: current => { if (!COLLECTING.test(current.state) || /^(?:running|analyzing|processing)$/.test(current.analysisStatus)) emit('analyzing', request.depth === 'deep' ? 'The sources are collected; the research is running its follow-up searches and creative pass.' : 'The sources are collected; the research is analyzing them.'); },
  });
  if (!job) {
    if (options.waitUntil !== undefined && now() < checkpoint.deadline) return { pending: checkpoint };
    throw new RuntimeFailure('timeout', 'The research did not finish within 35 minutes, so nothing was issued. The research service may still finish it and charge for it.', 504);
  }

  // The Mission Conductor's review comes first: nothing else is collected or formatted until it has removed what is irrelevant.
  const brief = readBrief(job.analysis);
  emit('auditing', 'The Mission Conductor is reviewing the research for what bears on the inquiry');
  const model = await (deps.model ?? appModel)(options.signal);
  const audit: AuditOutcome = await (deps.audit ?? auditBrief)({ request, brief, model, signal: options.signal, deadline: now() + AUDIT_MS + 10_000, now });
  emit('supplementing', 'Adding supplemental public posts from TraceGrid\'s social collector');
  const supplement = await (deps.supplement ?? supplementBrief)(request, audit.brief, { signal: options.signal });
  if (!audit.brief.evidence.length && !supplement.evidence.length) {
    throw new RuntimeFailure('provider_error', brief.evidence.length ? 'No public source relevant to the inquiry remained after the Mission Conductor\'s review, so no report was issued.' : 'The research returned no public source TraceGrid can cite, so no report was issued.', 502);
  }

  emit('issuing', 'Formatting the report in the TraceGrid Report Standard and issuing it');
  const generatedAt = new Date(now()).toISOString();
  const built = socialResearchReport({ request, brief: audit.brief, supplemental: supplement.evidence });
  const rendered = renderSocialResearchReport(built, generatedAt);
  const input: ReportDocumentInput = { document: printDocument(rendered), filename: rendered.filename, documentId: rendered.documentId, title: rendered.title, subject: DELIVERABLE_NAME, issuedBy: options.issuedBy };
  const report = await (deps.issue ?? ((document, signal) => issueReportPdf(document, SOCIAL_RESEARCH_SURFACE, { signal })))(input, options.signal);
  const notices = [...audit.notes, ...supplement.notes];
  if (built.withheld) notices.push(`${built.withheld} ${built.withheld === 1 ? 'statement was' : 'statements were'} withheld from the report because ${built.withheld === 1 ? 'it states' : 'they state'} a figure or marking the collected sources do not carry.`);
  let deck: IssuedReport | undefined;
  if (request.briefingDeck) {
    try {
      const spec = socialResearchDeck({ report: built.report, sources: built.sources, subject: researchSubject(request), date: generatedAt.slice(0, 10) });
      deck = await (deps.issueDeck ?? issueBriefingDeck)(spec, { surface: SOCIAL_RESEARCH_SURFACE, issuedBy: options.issuedBy, signal: options.signal });
    } catch (error) {
      if (options.signal.aborted) throw error;
      notices.push(`The briefing deck could not be issued (${error instanceof RuntimeFailure ? error.message.replace(/\.$/, '') : 'an unexpected error'}); the report was.`);
    }
  }
  const evidence = audit.brief.evidence.length + supplement.evidence.length;
  return { report, ...(deck ? { deck } : {}), notices, summary: { mode: request.mode, platform: request.platform, depth: request.depth, sources: evidence, supplemental: supplement.evidence.length, claims: audit.brief.claims.length, durationMs: Math.max(0, now() - Math.min(started, checkpoint.submittedAt)) } };
}

/** The run in the page: it waits for the research to its end. */
export async function analyzeSocialResearch(request: SocialResearchRequest, options: Omit<RunOptions, 'waitUntil' | 'checkpoint' | 'onSubmitted'>): Promise<SocialResearchResult> {
  const result = await runSocialResearch(request, options);
  if ('pending' in result) throw new RuntimeFailure('timeout', 'The research did not finish in time, so nothing was issued.', 504);
  return result;
}

const fileOf = (issued: IssuedReport): IssuedFile => ({ base64: pdfBase64(issued.pdf), filename: issued.filename, documentId: issued.documentId, title: issued.title, signed: issued.signed });
/** What the page receives: the issued PDFs and how the run went, never the report's markup. */
export function outcomeOf(result: SocialResearchResult): SocialResearchOutcome {
  return { report: fileOf(result.report), ...(result.deck ? { deck: fileOf(result.deck) } : {}), summary: result.summary, notices: result.notices };
}
