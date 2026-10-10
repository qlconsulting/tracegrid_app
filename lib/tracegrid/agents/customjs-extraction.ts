import { RuntimeFailure, type JsonObject } from '../runtime/contracts';

/** Existing CustomJS MCP server. This base does not call the REST hosts. */
export const CUSTOMJS_PROVIDER_ID = 'customjs-mcp';
export const CUSTOMJS_AGENT_ID = 'a8' as const;
export const CUSTOMJS_PLAN = {
  name: 'AppSumo License Tier 3',
  requestsPerDay: 500,
  hostedPages: 40,
  customDomains: 1,
} as const;

export const CUSTOMJS_EXTRACTION_BASE = [
  'customjs_scrape_html',
  'customjs_screenshot',
  'customjs_html_to_pdf',
  'customjs_markdown_to_pdf',
  'customjs_list_html_pages',
  'customjs_host_html_page',
] as const;

/** Counted against the daily request pace. Hosting and listing are separate. */
export const CUSTOMJS_PACED_TOOLS = [
  'customjs_scrape_html',
  'customjs_screenshot',
  'customjs_html_to_pdf',
  'customjs_markdown_to_pdf',
] as const;

export const CUSTOMJS_ASKED_TOOLS = ['customjs_delete_html_page', 'customjs_run_code'] as const;
export const CUSTOMJS_NOT_EXTRACTION = ['forms', 'form-responses', 'mail-hooks', 'incoming-email', 'customjs_help'] as const;
export const CUSTOMJS_MCP_TOOLS = [...CUSTOMJS_EXTRACTION_BASE, ...CUSTOMJS_ASKED_TOOLS] as const;

const KEY_MARK = /CUSTOM_JS_API_KEY|CUSTOMJS_API_KEY|x-api-key/i;

type State = { day: string; used: number; liveRequests: number | null; livePages: number | null; pages: Set<string> };
const state: State = { day: '', used: 0, liveRequests: null, livePages: null, pages: new Set() };
let now = () => Date.now();

function dayKey() { return new Date(now()).toISOString().slice(0, 10); }

export function resetCustomJsBudget(clock: () => number = () => Date.now()) {
  now = clock;
  state.day = dayKey();
  state.used = 0;
  state.liveRequests = null;
  state.livePages = null;
  state.pages.clear();
}

export function customJsBudget() {
  if (state.day !== dayKey()) { state.day = dayKey(); state.used = 0; }
  return {
    used: state.used,
    requestCeiling: state.liveRequests ?? CUSTOMJS_PLAN.requestsPerDay,
    pageCeiling: state.livePages ?? CUSTOMJS_PLAN.hostedPages,
    hostedPages: state.pages.size,
    live: state.liveRequests !== null || state.livePages !== null,
  };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** A numeric live limit replaces the static 500 or the static 40. */
export function noteCustomJsResponse(input: { body?: unknown; headers?: Record<string, string | null> } = {}) {
  const body = record(input.body);
  const usage = record(body.usage);
  const header = Number(input.headers?.['x-ratelimit-limit'] ?? input.headers?.['X-RateLimit-Limit']);
  const requests = [header, body.limit, body.dailyLimit, usage.limit].find(item => typeof item === 'number' && item > 0);
  if (typeof requests === 'number') state.liveRequests = requests;
  const pages = [body.pageLimit, body.hostedPageLimit, usage.pageLimit].find(item => typeof item === 'number' && item > 0);
  if (typeof pages === 'number') state.livePages = pages;
  const listed = Array.isArray(body.pages) ? body.pages : Array.isArray(body.data) ? body.data : [];
  for (const page of listed) {
    const name = typeof page === 'string' ? page : record(page).name;
    if (typeof name === 'string' && name) state.pages.add(name);
  }
}

function text(value: unknown, label: string, max: number) {
  if (typeof value !== 'string' || value.trim().length < 1 || value.length > max) throw new RuntimeFailure('invalid_arguments', `${label} is required.`, 400);
  return value;
}

function argumentsFor(name: string, args: Record<string, unknown>, approved: boolean) {
  const unknown = (allowed: readonly string[]) => {
    const extra = Object.keys(args).filter(key => !allowed.includes(key));
    if (extra.length) throw new RuntimeFailure('invalid_arguments', `${name} has no argument ${extra[0]}.`, 400);
  };
  if (name === 'customjs_scrape_html') {
    unknown(['url', 'commands', 'goal', 'maxSteps', 'output', 'returnType']);
    if (typeof args.url !== 'string' && typeof args.goal !== 'string' && !Array.isArray(args.commands)) throw new RuntimeFailure('invalid_arguments', 'customjs_scrape_html needs a url, a goal, or commands.', 400);
    return { ...args };
  }
  if (name === 'customjs_screenshot') {
    unknown(['url', 'commands', 'box']);
    text(args.url, 'url', 2000);
    if (args.box && typeof args.box === 'object') {
      const box = record(args.box);
      if (typeof box.width === 'number' && box.width <= 0 || typeof box.height === 'number' && box.height <= 0) throw new RuntimeFailure('invalid_arguments', 'A screenshot crop needs a width and height above 0.', 400);
    }
    return { ...args };
  }
  if (name === 'customjs_html_to_pdf') {
    unknown(['html', 'data', 'config']);
    text(args.html, 'html', 12000);
    return { ...args };
  }
  if (name === 'customjs_markdown_to_pdf') {
    unknown(['markdown']);
    text(args.markdown, 'markdown', 12000);
    return { markdown: args.markdown };
  }
  if (name === 'customjs_list_html_pages') {
    unknown([]);
    return {};
  }
  if (name === 'customjs_host_html_page') {
    unknown(['name', 'htmlContent', 'slug']);
    if (!approved) throw new RuntimeFailure('approval_required', 'Hosting a CustomJS page needs an approved task.', 403);
    const page = text(args.name, 'name', 120);
    text(args.htmlContent, 'htmlContent', 12000);
    const ceiling = customJsBudget().pageCeiling;
    if (!state.pages.has(page) && state.pages.size >= ceiling) throw new RuntimeFailure('provider_error', `CustomJS hosting stops at ${ceiling} pages.`, 402);
    state.pages.add(page);
    return { name: page, htmlContent: args.htmlContent, ...(typeof args.slug === 'string' ? { slug: args.slug } : {}) };
  }
  if (name === 'customjs_delete_html_page') {
    unknown(['name', 'pageId']);
    if (typeof args.name !== 'string' && typeof args.pageId !== 'string') throw new RuntimeFailure('invalid_arguments', 'Delete needs a page name or pageId.', 400);
    return { ...args };
  }
  if (name === 'customjs_run_code') {
    unknown(['code', 'input', 'returnBinary']);
    if (!approved) throw new RuntimeFailure('approval_required', 'customjs_run_code needs an approved task.', 403);
    text(args.code, 'code', 8000);
    return { ...args };
  }
  throw new RuntimeFailure('tool_unavailable', `${name} is not a CustomJS extraction call.`, 409);
}

export function customJsExtractionSchema(name: string): JsonObject {
  const required: Record<string, string[]> = {
    customjs_scrape_html: [],
    customjs_screenshot: ['url'],
    customjs_html_to_pdf: ['html'],
    customjs_markdown_to_pdf: ['markdown'],
    customjs_list_html_pages: [],
    customjs_host_html_page: ['name', 'htmlContent'],
    customjs_delete_html_page: [],
    customjs_run_code: ['code'],
  };
  return { type: 'object', additionalProperties: false, required: required[name] ?? [] };
}

export function prepareCustomJsExtraction(input: { agentId?: string; name: string; args?: Record<string, unknown>; asked?: boolean; approved?: boolean }) {
  if ((CUSTOMJS_NOT_EXTRACTION as readonly string[]).includes(input.name)) throw new RuntimeFailure('tool_unavailable', `${input.name} is not an extraction call.`, 409);
  const base = (CUSTOMJS_EXTRACTION_BASE as readonly string[]).includes(input.name);
  const askedTool = (CUSTOMJS_ASKED_TOOLS as readonly string[]).includes(input.name);
  if (!base && !(askedTool && input.asked)) throw new RuntimeFailure('tool_unavailable', `${input.name} is off the CustomJS extraction base.`, 409);
  if (input.agentId && input.agentId !== CUSTOMJS_AGENT_ID) throw new RuntimeFailure('permission_denied', 'CustomJS extraction is the Artifact Extraction base.', 403);
  const args = argumentsFor(input.name, input.args ?? {}, input.approved === true);
  const budget = customJsBudget();
  if ((CUSTOMJS_PACED_TOOLS as readonly string[]).includes(input.name)) {
    if (budget.used + 1 >= budget.requestCeiling) throw new RuntimeFailure('provider_error', 'CustomJS extraction stays under the daily request limit.', 429);
    state.used += 1;
  }
  const call = { providerId: CUSTOMJS_PROVIDER_ID, method: 'tools/call' as const, params: { name: input.name, arguments: args } };
  if (KEY_MARK.test(JSON.stringify(call))) throw new RuntimeFailure('invalid_arguments', 'The CustomJS key stays off this MCP call.', 400);
  return call;
}

export function customJsFollowsMiroMiro() { return [] as const; }

export async function callCustomJsExtraction(input: Parameters<typeof prepareCustomJsExtraction>[0], client: { callTool: (call: { name: string; arguments: Record<string, unknown> }) => Promise<unknown> }) {
  const call = prepareCustomJsExtraction(input);
  const result = await client.callTool({ name: call.params.name, arguments: call.params.arguments });
  noteCustomJsResponse({ body: result });
  return { call, result, budget: customJsBudget() };
}
