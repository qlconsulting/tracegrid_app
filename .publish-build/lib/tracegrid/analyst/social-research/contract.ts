import { z } from 'zod';

/*
 * Social Research (owner direction, 2026-10-16). The analyst asks the way LocalTry's own Start research panel asks:
 * Collect URL or Discover posts, a platform, a discovery query or a public URL, and Quick or Deep + creative briefs.
 * TraceGrid sends the research to LocalTry with its system key and, at the same time, dispatches the Research agent
 * (a7), the Browser Collector (a3) and the Signal Monitor (a4); the Mission Conductor audits each agent's batch as it lands
 * and keeps a working report current, the Artifact Extraction agent pulls media when asked for, and the audited whole is
 * issued as a protected PDF in the TraceGrid Report Standard, with an optional briefing deck. A run stops for want of
 * sources only when the research and the collectors both come back empty. Shared by the page and the server; no secrets.
 */

export const RESEARCH_MODES = ['collect-url', 'discover'] as const;
export type ResearchMode = typeof RESEARCH_MODES[number];
export const MODE_LABELS: Record<ResearchMode, string> = { 'collect-url': 'Collect URL', discover: 'Discover posts' };

/** The platforms the research accepts, in the order its own panel lists them. */
export const RESEARCH_PLATFORMS = ['web', 'instagram', 'facebook', 'tiktok', 'youtube', 'reddit', 'linkedin', 'pinterest', 'bluesky', 'x'] as const;
export type ResearchPlatform = typeof RESEARCH_PLATFORMS[number];
export const PLATFORM_LABELS: Record<ResearchPlatform, string> = {
  web: 'All public web', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube', reddit: 'Reddit',
  linkedin: 'LinkedIn', pinterest: 'Pinterest', bluesky: 'Bluesky', x: 'X (authenticated)',
};
/** A platform's name in prose, without the panel's "(authenticated)" note. */
export const platformName = (platform: ResearchPlatform) => platform === 'x' ? 'X' : platform === 'web' ? 'the public web' : PLATFORM_LABELS[platform];

export const RESEARCH_DEPTHS = ['quick', 'deep'] as const;
export type ResearchDepth = typeof RESEARCH_DEPTHS[number];
export const DEPTH_LABELS: Record<ResearchDepth, string> = { quick: 'Quick', deep: 'Deep + creative briefs' };

/** How many sources a discovery may collect (the research takes 1 to 50; it defaults to 20). */
export const SOURCE_LIMITS = [10, 20, 30, 50] as const;
export const DEFAULT_LIMIT = 20;

/** A research run can take up to 30 minutes (owner note, 2026-10-16), deep runs the longest. */
export const RESEARCH_WAIT_MS = 30 * 60_000;
/** TraceGrid waits a little past that before it gives up on the research. */
export const RESEARCH_GRACE_MS = 5 * 60_000;
/** The run in the page: the research, then the Mission Conductor's audit, supplemental posts and the issued documents. */
export const RUN_CEILING_MS = 40 * 60_000;
/** How often TraceGrid asks whether the research is ready, inside the 10 to 15 seconds the service asks for. */
export const POLL_MS = 12_000;

const PRIVATE_V4 = /^(?:0|10|127|169\.254|172\.(?:1[6-9]|2\d|3[01])|192\.168|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./;
/** A public http(s) address: no credentials, no port, a dotted host that is not local or private. Null otherwise. */
export function publicUrl(value: string): URL | null {
  try {
    const url = new URL(value.trim()), host = url.hostname.toLowerCase();
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return null;
    if (!host.includes('.') || host.startsWith('[') || /(?:^|\.)(?:localhost|local|internal|lan|home|arpa)$/.test(host)) return null;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) && (PRIVATE_V4.test(`${host}.`) || PRIVATE_V4.test(host))) return null;
    return url;
  } catch { return null; }
}

const HOSTS: readonly [RegExp, ResearchPlatform][] = [
  [/(?:^|\.)instagram\.com$/, 'instagram'], [/(?:^|\.)(?:facebook\.com|fb\.com|fb\.watch)$/, 'facebook'], [/(?:^|\.)tiktok\.com$/, 'tiktok'],
  [/(?:^|\.)(?:youtube\.com|youtu\.be)$/, 'youtube'], [/(?:^|\.)(?:reddit\.com|redd\.it)$/, 'reddit'], [/(?:^|\.)(?:linkedin\.com|lnkd\.in)$/, 'linkedin'],
  [/(?:^|\.)(?:pinterest\.[a-z.]+|pin\.it)$/, 'pinterest'], [/(?:^|\.)bsky\.app$/, 'bluesky'], [/(?:^|\.)(?:x\.com|twitter\.com)$/, 'x'],
];
/** The platform a collected address belongs to; any other site is the public web. */
export function platformOfUrl(value: string): ResearchPlatform {
  const host = publicUrl(value)?.hostname.toLowerCase() ?? '';
  return HOSTS.find(([pattern]) => pattern.test(host))?.[1] ?? 'web';
}

const fields = z.object({
  mode: z.enum(RESEARCH_MODES).default('discover'),
  platform: z.enum(RESEARCH_PLATFORMS).default('web'),
  query: z.string().trim().max(500, 'Keep the discovery query to 500 characters.').optional(),
  url: z.string().trim().max(500, 'Keep the address to 500 characters.').optional(),
  depth: z.enum(RESEARCH_DEPTHS).default('quick'),
  limit: z.number().int().min(1).max(50).default(DEFAULT_LIMIT),
  briefingDeck: z.boolean().default(false),
  /** Artifact Extraction (a8) pulls images, video and audio from kept sources; off by default, as images are in the other tools. */
  includeMedia: z.boolean().default(false),
}).strict();

/**
 * One research request. Discover posts needs a query of 2 to 500 characters; Collect URL needs a public address, and its
 * platform is the address's own. Parsing a parsed request again gives the same request (emailed runs re-read theirs).
 */
export const socialResearchRequestSchema = fields.superRefine((value, context) => {
  if (value.mode === 'discover' && (value.query ?? '').length < 2) context.addIssue({ code: 'custom', path: ['query'], message: 'Enter a discovery query of at least 2 characters.' });
  if (value.mode === 'collect-url' && !publicUrl(value.url ?? '')) context.addIssue({ code: 'custom', path: ['url'], message: 'Enter the public http or https address of a post, profile, video or page.' });
}).transform(value => value.mode === 'collect-url'
  ? { mode: value.mode, platform: platformOfUrl(value.url ?? ''), url: publicUrl(value.url ?? '')!.href, depth: value.depth, limit: value.limit, briefingDeck: value.briefingDeck, includeMedia: value.includeMedia }
  : { mode: value.mode, platform: value.platform, query: value.query ?? '', depth: value.depth, limit: value.limit, briefingDeck: value.briefingDeck, includeMedia: value.includeMedia });
export type SocialResearchInput = z.input<typeof socialResearchRequestSchema>;
export type SocialResearchRequest = z.output<typeof socialResearchRequestSchema>;

/** What the research is asked: the discovery query, or the address to collect. */
export const researchQuery = (request: SocialResearchRequest) => request.mode === 'collect-url' ? request.url ?? '' : request.query ?? '';
/** The run's subject as the page and the report name it. */
export function researchSubject(request: SocialResearchRequest) {
  if (request.mode === 'discover') return (request.query ?? '').trim();
  const url = publicUrl(request.url ?? '');
  return url ? `${url.hostname.replace(/^www\./, '')}${url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '')}` : 'Collected address';
}

export type IssuedFile = { base64: string; filename: string; documentId: string; title: string; signed: boolean };
/** How the run went, for the page only: never part of the report. */
export type LaneCounts = { research: number; records: number; browser: number; signals: number; media: number };
/** The roster's analytic agents, activated by the Mission Conductor only once every collection is complete. */
export const ANALYST_IDS = ['a9', 'a10', 'a12'] as const;
export type AnalystId = typeof ANALYST_IDS[number];
export const ANALYST_NAMES: Record<AnalystId, string> = { a9: 'Local Reasoning', a10: 'Technical Analysis', a12: 'Sentiment Analysis' };
export const ANALYST_SECTION: Record<AnalystId, string> = { a9: 'Local context', a10: 'Technical assessment', a12: 'Sentiment assessment' };
/** An analytic agent that ran, with the findings it kept. */
export type AnalystRun = { agent: AnalystId; name: string; findings: number };
export type RunSummary = { mode: ResearchMode; platform: ResearchPlatform; depth: ResearchDepth; sources: number; supplemental: number; claims: number; durationMs: number; lanes: LaneCounts; researchCompleted: boolean; analysts?: AnalystRun[] };
export type SocialResearchOutcome = { report: IssuedFile; deck?: IssuedFile; summary: RunSummary; notices: string[] };

export const PROGRESS_STAGES = ['starting', 'collecting', 'analyzing', 'auditing', 'supplementing', 'extracting', 'drafting', 'issuing'] as const;
export type ProgressStage = typeof PROGRESS_STAGES[number];
/** Who a progress line is about, so the page can show each agent's lane. */
export const LANES = ['research', 'records', 'browser', 'signals', 'extraction', 'analysis', 'conductor', 'run'] as const;
export type Lane = typeof LANES[number];
export const LANE_LABELS: Record<Lane, string> = { research: 'Research brief', records: 'Research agent (a7)', browser: 'Browser Collector (a3)', signals: 'Signal Monitor (a4)', extraction: 'Artifact Extraction (a8)', analysis: 'Analytic agents (a9 · a10 · a12)', conductor: 'Mission Conductor', run: 'Run' };
export type ProgressEvent = { type: 'progress'; stage: ProgressStage; lane: Lane; message: string; elapsedMs: number };
export type RunError = { code: string; message: string };
export type SocialResearchEvent = ProgressEvent | { type: 'result'; result: SocialResearchOutcome } | { type: 'error'; error: RunError };

export const SOCIAL_RESEARCH_RULES = [
  'Public sources only. No private groups, direct messages, logins or account actions.',
  'The research brief, the Research agent, the Browser Collector and the Signal Monitor run together; the Mission Conductor audits each batch as it arrives. A run stops for want of sources only when the research brief and the agents all come back empty.',
  'Once every collection is complete, the Mission Conductor activates the analytic agents the evidence needs: Local Reasoning, Technical Analysis, Sentiment Analysis. They do not search; each reads the kept sources and its findings stand only where they cite them.',
  'Every statement in the report carries its sources. A quoted source shows the text appears there, not that it is true.',
  'A social post settles nothing on its own: a claim stays unconfirmed until a source outside social media confirms it.',
  'Engagement counts describe reach, not accuracy. Missing metrics are never estimated, and followers are not views.',
] as const;
