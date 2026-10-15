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
import { httpUrl, imageUrlOf, longDate, renderMissionResult, renderWorkspaceBriefing, type RenderedReport, type ReportSource } from '@/lib/tracegrid/deliverable-export';

/*
 * Server-rendered TraceGrid Report Standard documents. The browser receives finished markup for one report the
 * caller may already view, never the renderer. Mission reports reuse the missions handler, so ownership, scope and
 * customer presentation match /api/missions exactly.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const service = createInteractiveConductor({ store: durableStore, clients: conductorClients, adapters: externalAdapters, credentialReady: runtimeCredentialReady() });
const missions = createMissionHandlers({ authenticate: request => platformIdentity.authenticate(request), store: durableStore, service });
const runId = z.string().min(1).max(160);

// Reports leave TraceGrid as PDF only: the viewer prints this markup. No text, HTML or Word export is offered.
const reply = (report: RenderedReport) => Response.json({ html: report.html, filename: report.filename, documentId: report.documentId, title: report.title, revision: report.revision }, { headers });
function failure(error: unknown) {
  return Response.json({ error: safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : error instanceof z.ZodError ? 400 : 503, headers });
}

async function missionDocument(request: Request, id: string) {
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
  return reply(renderMissionResult(result, { name: data.name, statusLabel, revision: `${result.generatedAt}|${result.qa.status}|${result.qa.reviewedAt ?? ''}` }));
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

async function workspaceDocument() {
  const actor = await platformIdentity.authenticate();
  if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to view reports.', 401);
  const admin = administrativeView(actor);
  const workspace = await durableStore.workspace(actor);
  const briefing = (admin ? workspace : customerSources(workspace)).briefing;
  if (!briefing) throw new RuntimeFailure('unavailable', 'No report has been generated in this workspace.', 404);
  const raw = await durableStore.registry(actor);
  const sources = registrySources(raw, admin ? raw : customerRegistry(raw));
  return reply(renderWorkspaceBriefing(briefing, sources, { statusLabel: 'Workspace report · Analyst review required', revision: briefing.generatedAt }));
}

async function get(request: Request) {
  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('runId');
    if (id) return await missionDocument(request, id);
    if (url.searchParams.get('source') === 'workspace') return await workspaceDocument();
    throw new RuntimeFailure('invalid_arguments', 'Choose a mission report or the workspace report.', 400);
  } catch (error) { return failure(error); }
}

export const GET = withIdentityScope(get);
