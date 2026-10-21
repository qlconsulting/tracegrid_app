import { z } from 'zod';
import { durableStore, externalAdapters, platformIdentity } from '@/lib/tracegrid/runtime/bootstrap';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { conductorClients } from '@/lib/tracegrid/conductor/clients';
import { createInteractiveConductor } from '@/lib/tracegrid/conductor/interactive';
import { runtimeCredentialReady } from '@/lib/tracegrid/conductor/tool-exhaustion';
import { createMissionHandlers } from '@/lib/tracegrid/conductor/local-handler';
import { resultSchema, type ConductorRun } from '@/lib/tracegrid/conductor/contracts';
import { hasReviewedMissionResult } from '@/lib/tracegrid/conductor/outcome';
import { administrativeView, customerRegistry, customerText, readableResult } from '@/lib/tracegrid/runtime/customer-view';
import { customerSources } from '@/lib/tracegrid/source-retrieval/presentation';
import { RuntimeFailure, type Evidence, type Registry } from '@/lib/tracegrid/runtime/contracts';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
import { httpUrl, imageUrlOf, longDate, printDocument, renderMissionResult, renderWorkspaceBriefing, type RenderedReport, type ReportSource } from '@/lib/tracegrid/deliverable-export';
import { issueReportPdf, pdfHeaders, type IssuedReport, type ReportSurface } from '@/lib/tracegrid/report-pdf';
import { sha256Hex } from '@/lib/tracegrid/pdf-protection';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';

/*
 * TraceGrid Report Standard documents, issued as protected PDFs. The server renders a report the caller may already
 * view, prints it to PDF, locks it against editing, certifies it when the signing certificate is configured and records
 * its fingerprint; the browser receives that PDF only, never the report's markup or the renderer. Mission reports reuse
 * the missions handler, so ownership, scope and customer presentation match /api/missions exactly.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const service = createInteractiveConductor({ store: durableStore, clients: conductorClients, adapters: externalAdapters, credentialReady: runtimeCredentialReady() });
const missions = createMissionHandlers({ authenticate: request => platformIdentity.authenticate(request), store: durableStore, service });
const runId = z.string().min(1).max(160);

/**
 * The same rendering is issued once per worker for ten minutes, so reopening it does not print and fingerprint it again.
 * Keyed by the account and a digest of the exact markup, so any change, including the review status, issues a new
 * document; the caller's access was checked before the lookup.
 */
const issued = new Map<string, { report: IssuedReport; at: number }>();
/** The cache holds small documents only, and at most CACHE_BYTES in all, so it never crowds the Worker's memory. */
const CACHE_ITEM_BYTES = 4 * 1024 * 1024, CACHE_BYTES = 16 * 1024 * 1024;
async function issue(report: RenderedReport, surface: ReportSurface, issuedBy: string, signal: AbortSignal): Promise<IssuedReport> {
  const document = printDocument(report), now = Date.now();
  const key = `${surface}|${issuedBy}|${await sha256Hex(new TextEncoder().encode(document))}`;
  for (const [entry, value] of issued) if (now - value.at > 600_000) issued.delete(entry);
  const cached = issued.get(key);
  if (cached) return cached.report;
  const result = await issueReportPdf({ document, filename: report.filename, documentId: report.documentId, title: report.title, issuedBy }, surface, { signal });
  if (result.pdf.length <= CACHE_ITEM_BYTES) {
    let held = result.pdf.length;
    for (const value of issued.values()) held += value.report.pdf.length;
    while (issued.size && (issued.size >= 32 || held > CACHE_BYTES)) { const [oldest, value] = issued.entries().next().value!; held -= value.report.pdf.length; issued.delete(oldest); }
    issued.set(key, { report: result, at: now });
  }
  return result;
}

// Reports leave TraceGrid as protected PDFs only. No markup, text, HTML or Word export is offered.
const reply = async (report: RenderedReport, surface: ReportSurface, issuedBy: string, signal: AbortSignal) => {
  const pdf = await issue(report, surface, issuedBy, signal);
  return new Response(pdf.pdf, { headers: pdfHeaders(pdf) });
};
function failure(error: unknown) {
  return Response.json({ error: safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : error instanceof z.ZodError ? 400 : 503, headers });
}

async function missionDocument(request: Request, id: string) {
  const actor = await platformIdentity.authenticate(request);
  if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to view reports.', 401);
  const url = new URL('/api/missions', request.url);
  url.searchParams.set('runId', runId.parse(id));
  const response = await missions.GET(new Request(url, { headers: request.headers }));
  const data = await response.json() as { run?: ConductorRun & { result?: unknown }; name?: string; error?: unknown };
  if (!response.ok) return Response.json(data, { status: response.status, headers });
  const parsed = resultSchema.safeParse(data.run?.result);
  if (!data.run || !parsed.success) throw new RuntimeFailure('unavailable', 'This mission has no report yet.', 404);
  const result = parsed.data;
  const reviewed = hasReviewedMissionResult({ ...data.run, result });
  const statusLabel = reviewed ? 'Reviewed' : `Draft · QA ${result.qa.status}`;
  return reply(renderMissionResult(result, { name: data.name, statusLabel, revision: `${result.generatedAt}|${result.qa.status}|${result.qa.reviewedAt ?? ''}` }), 'mission-report', actor.subject, request.signal);
}

const URL_KEYS = /^(?:url|sourceUrl|source_url|link|href|canonicalUrl|resolvedUrl|permalink)$/i;
const IMAGE_KEYS = /^(?:image|imageUrl|image_url|thumbnail|thumbnailUrl|photo|photoUrl|mediaUrl)$/i;
function findUrl(value: unknown, keys: RegExp, depth = 0): string | undefined {
  if (depth > 3 || !value || typeof value !== 'object') return undefined;
  for (const [key, child] of Object.entries(value)) {
    const url = keys.test(key) ? httpUrl(child) : undefined;
    if (url && customerText(url) === url) return url;
  }
  for (const child of Object.values(value)) { const url = findUrl(child, keys, depth + 1); if (url) return url; }
  return undefined;
}

/** Report sources from the caller's visible registry evidence. */
function registrySources(raw: Registry, visible: Registry): ReportSource[] {
  const shown = new Map(visible.evidence.map(item => [item.id, item]));
  return raw.evidence.filter(item => shown.has(item.id)).map((item: Evidence) => {
    const url = findUrl(item.data, URL_KEYS);
    const governance = item.governance;
    const agent = visible.agents.find(entry => entry.id === item.agentId)?.name;
    const status = [governance && governance.validationStatus !== 'Not Reviewed' ? governance.validationStatus : '', governance && governance.sourceWeight !== 'Unknown' ? `${governance.sourceWeight} source weight` : '', `collected ${longDate(item.collectedAt) ?? item.collectedAt}`].filter(Boolean).join(' · ');
    const text = customerText(readableResult(item.data)).replace(/\s+/g, ' ').trim();
    return { id: item.id, url, publisher: governance?.publisher || agent || undefined, date: governance?.publicationDate || governance?.eventDate || undefined, excerpt: url ? undefined : text.length > 160 ? `${text.slice(0, 159)}…` : text || undefined, status, imageUrl: findUrl(item.data, IMAGE_KEYS) ?? imageUrlOf(url) };
  });
}

async function workspaceDocument(request: Request) {
  const actor = await platformIdentity.authenticate();
  if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to view reports.', 401);
  const admin = administrativeView(actor);
  const workspace = await durableStore.workspace(actor);
  const briefing = (admin ? workspace : customerSources(workspace)).briefing;
  if (!briefing) throw new RuntimeFailure('unavailable', 'No report has been generated in this workspace.', 404);
  const raw = await durableStore.registry(actor);
  const sources = registrySources(raw, admin ? raw : customerRegistry(raw));
  return reply(renderWorkspaceBriefing(briefing, sources, { statusLabel: 'Workspace report · Analyst review required', revision: briefing.generatedAt }), 'workspace-briefing', actor.subject, request.signal);
}

async function get(request: Request) {
  try {
    // Issuing prints and records a document, so only this app's own pages may ask for one.
    assertSameOriginBrowserRequest(request);
    const url = new URL(request.url);
    const id = url.searchParams.get('runId');
    if (id) return await missionDocument(request, id);
    if (url.searchParams.get('source') === 'workspace') return await workspaceDocument(request);
    throw new RuntimeFailure('invalid_arguments', 'Choose a mission report or the workspace report.', 400);
  } catch (error) { return failure(error); }
}

export const GET = withIdentityScope(get);
