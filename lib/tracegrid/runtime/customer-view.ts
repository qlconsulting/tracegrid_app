import { providerAccountTool } from '../provider-account-tools';
import { chosenAdministratorEmail } from '../access-policy';
import type { Identity, Registry } from './contracts';
import type { MissionView } from '../conductor/interactive';

export function administrativeView(actor: Identity) {
  return actor.role === 'administrator' && chosenAdministratorEmail(actor.email);
}
const technical = /^(connections?|tools?|toolIds?|toolBindings|remoteName|toolName|grants?|assignments|bindings|providerAccess|provider|providerId|connectionId|endpoint|credentials?|inputSchema|schemaDigest|executedSchemaDigest|configuration|configurationDigest|methodology|conductorMethodology|learningReview|conductorReview|encryptedToken|headers|arguments|parameters|code|script|html|system|doctrine|spec|api[-_]?key|access[-_]?token|refresh[-_]?token|password|secret|cookie|authorization|artifacts)$/i;
const internalNames = /\b(?:Teable|Netlify|AxiomForge|MCP|rtrvr|Notte|MiroMiro|Paperguide|CustomJS|Search1API|NarrateAI|Creator Insights|AnyToSpeech|Tracetify|Rival Ads|SiteBeacon|ViralSky|ChooseFlow|ScrapeCreators)\b/gi;
export function customerText(value: string): string {
  return value.replace(/```[\s\S]*?```/g, '[Technical details are available to the administrator.]')
    .replace(/https?:\/\/[^\s<>"']*(?:\.netlify\.app|\.teable\.(?:ai|app)|\/mcp\b)[^\s<>"']*/gi, '[internal service]')
    .replace(/\b[A-Z][A-Z0-9_]*(?:API_KEY|ACCESS_TOKEN|SIGNING_KEY)\b/g, '[private credential]')
    .replace(internalNames, 'TraceGrid');
}
/** Presentation only; authoritative records, reviewed arguments and digests are untouched. */
export function customerData<T>(value: T): T {
  function project(item: unknown, depth = 0): unknown {
    if (depth > 30) return null;
    if (typeof item === 'string') return customerText(item);
    if (Array.isArray(item)) return item.map(child => project(child, depth + 1));
    if (!item || typeof item !== 'object') return item;
    return Object.fromEntries(Object.entries(item).map(([key, child]) => [key, key === 'quote' || key === 'text' && ('sourceUrl' in item || 'invocationId' in item) ? child : technical.test(key) ? Array.isArray(child) ? [] : typeof child === 'string' ? '' : null : project(child, depth + 1)]));
  }
  return project(value) as T;
}
export function readableResult(value: unknown): string {
  const parts: string[] = [];
  function collect(item: unknown, depth = 0) {
    if (depth > 8 || parts.length >= 60) return;
    if (typeof item === 'string') {
      const text = item.trim(); if (!text) return;
      if (/^[\[{]/.test(text)) { try { collect(JSON.parse(text), depth + 1); return; } catch { return; } }
      if (/<\/?(?:html|script|iframe|body)\b|\b(?:import\s.+from|export\s+(?:function|const)|const\s+\w+\s*=)/.test(text)) return;
      parts.push(text); return;
    }
    if (Array.isArray(item)) { item.slice(0, 60).forEach(child => collect(child, depth + 1)); return; }
    if (!item || typeof item !== 'object') return;
    for (const [key, child] of Object.entries(item)) if (/^(text|content|markdown|summary|description|title|quote|body|results?|data|items|pages|headline|findings|conclusions|answer)$/i.test(key) && !technical.test(key)) collect(child, depth + 1);
  }
  collect(value);
  return [...new Set(parts)].join('\n\n') || 'Material is saved. A readable account will appear after review.';
}
export function customerRegistry(registry: Registry): Registry {
  const accountTools = new Set(registry.tools.filter(tool => providerAccountTool(tool)).map(tool => tool.id));
  const hiddenInvocations = new Set(registry.invocations.filter(item => item.administratorOnly || accountTools.has(item.toolId)).map(item => item.id));
  registry = { ...registry, tasks: registry.tasks.filter(item => !accountTools.has(item.toolId)), invocations: registry.invocations.filter(item => !hiddenInvocations.has(item.id)), evidence: registry.evidence.filter(item => !accountTools.has(item.toolId) && !hiddenInvocations.has(item.invocationId)), handoffs: registry.handoffs.filter(item => !hiddenInvocations.has(item.invocationId)) };
  const result = customerData(registry);
  result.connections = []; result.tools = []; result.grants = []; result.providerAccess = [];
  result.cognitiveRuns = [];
  result.invocations = result.invocations.map((item, index) => ({ ...item, result: item.result === undefined ? undefined : { mediaType: 'text/plain', text: readableResult(registry.invocations[index].result) } }));
  result.evidence = result.evidence.map((item, index) => ({ ...item, data: { mediaType: 'text/plain', text: readableResult(registry.evidence[index].data) } }));
  return result;
}
export function approvalDetails(arguments_: Record<string, unknown>) {
  const details: { label: string; value: string }[] = [];
  let requiresAdministrator = false;
  function visit(value: unknown, path: string[], depth = 0) {
    if (depth > 8 || details.length >= 80 || path.some(key => technical.test(key))) { requiresAdministrator = true; return; }
    if (value && typeof value === 'object') { Object.entries(value).forEach(([key, child]) => visit(child, [...path, key], depth + 1)); return; }
    const text = String(value);
    if (customerText(text) !== text || /```|<\/?[a-z][^>]*>|\b(?:import\s.+from|const\s+\w+\s*=)/i.test(text)) { requiresAdministrator = true; return; }
    details.push({ label: path.join(' › ').replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' '), value: text });
  }
  visit(arguments_, []);
  return { details, requiresAdministrator };
}
export function missionResponse(data: unknown, actor: Identity): unknown {
  if (data && typeof data === 'object' && 'run' in data) return customerMissionView(data as MissionView, actor);
  if (administrativeView(actor)) return data;
  const list = data as {missions: unknown[]; capabilities?: {blockers?: string[]}};
  return { missions: list.missions, capabilities: { blockers: (list.capabilities?.blockers ?? []).map(customerText) } };
}

export function customerMissionView(view: MissionView, actor: Identity): MissionView {
  if (administrativeView(actor)) return { ...view, administrator: true };
  const result = customerData(view);
  result.administrator = false;
  result.name = view.name; result.missionScope = view.missionScope;
  // Explicit owner-facing specification review: preserve generated bytes and selected values.
  // missionView supplies only public foundation receipts or this owner's mission outputs.
  result.specificationSetup = view.specificationSetup;
  result.agentSpecifications = view.agentSpecifications;
  result.origin = 'TraceGrid'; result.assignments = []; result.handoffs = []; result.reports = [];
  result.collection = result.collection.map((item, index) => ({ ...item, data: { mediaType: 'text/plain', text: readableResult(view.collection[index].data) } }));
  if (view.approval) result.approval = { ...view.approval, toolName: '', arguments: {}, reviewDetails: approvalDetails(view.approval.arguments) };
  return result;
}
