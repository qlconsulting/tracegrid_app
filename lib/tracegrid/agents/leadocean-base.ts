import { RuntimeFailure } from '../runtime/contracts';

/** LeadOcean REST is Entity Discovery only. Entity Research does not use this client. */
export const LEADOCEAN_ORIGIN = 'https://api.leadocean.io';
export const LEADOCEAN_AGENT_ID = 'a5' as const;
export const LEADOCEAN_PLAN = {
  name: 'AppSumo License Tier 5',
  searchRecordsPerMonth: 25_000_000,
  searchWindow: 'month' as const,
  enrichmentsPerDay: 1_000_000,
  csvRowsPerDay: 150_000,
  csvRowsPerExport: 50_000,
  requestsPerSecond: 200,
};
export const LEADOCEAN_OFF_MISSION = ['/v1/account', '/v1/usage'] as const;
export const LEADOCEAN_ALIASES = ['/v1/search', '/v1/search/companies', '/v1/enrich', '/v1/company'] as const;
export const LEADOCEAN_EXPORT_PATHS = ['/v1/exports', '/v1/exports/columns', '/v1/exports/{id}', '/v1/exports/{id}/download'] as const;

const BASE_PATHS = [
  '/v1/people/search',
  '/v1/companies/search',
  '/v1/companies/count',
  '/v1/companies/{domain}/people',
  '/v1/people/enrich',
  '/v1/people/phone',
  '/v1/companies/enrich',
  '/v2/people/email/work',
  '/v2/people/email/personal',
  '/v2/people/phone',
  '/v2/people/reverse',
  '/v1/filters',
  '/v1/filters/people',
  '/v1/filters/companies',
  '/v1/enums',
  '/v1/enums/{name}',
  '/coverage',
] as const;

const DOORS = ['/v2/people/email/work', '/v2/people/email/personal', '/v2/people/phone', '/v2/people/reverse'] as const;
const FREE = new Set(['/v1/filters', '/v1/filters/people', '/v1/filters/companies', '/v1/enums', '/v1/enums/{name}', '/coverage', '/v1/exports/columns', '/v1/companies/count']);
const ENUMS = ['industry', 'company_type', 'employee_range', 'funding_type', 'job_function', 'job_level', 'continent', 'sales_region', 'country', 'seniority', 'email_type', 'reachable', 'email_status', 'tech_category', 'naics_sector'];

type State = { searchUsed: number; searchMonth: string; enrichUsed: number; enrichDay: string; csvUsed: number; csvDay: string; liveRps: number | null; nextAt: number };
const state: State = { searchUsed: 0, searchMonth: '', enrichUsed: 0, enrichDay: '', csvUsed: 0, csvDay: '', liveRps: null, nextAt: 0 };
let now = () => Date.now();
let sleep = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); });

export function resetLeadOceanBudget(clock?: { now?: () => number; sleep?: (ms: number) => Promise<void> }) {
  now = clock?.now ?? (() => Date.now());
  sleep = clock?.sleep ?? (ms => new Promise(resolve => { setTimeout(resolve, ms); }));
  state.searchUsed = 0;
  state.searchMonth = new Date(now()).toISOString().slice(0, 7);
  state.enrichUsed = 0;
  state.enrichDay = new Date(now()).toISOString().slice(0, 10);
  state.csvUsed = 0;
  state.csvDay = state.enrichDay;
  state.liveRps = null;
  state.nextAt = 0;
}

export function leadOceanBudget() {
  return { ...state, plan: LEADOCEAN_PLAN };
}

function month() { return new Date(now()).toISOString().slice(0, 7); }
function day() { return new Date(now()).toISOString().slice(0, 10); }

async function pace() {
  const ceiling = state.liveRps ?? LEADOCEAN_PLAN.requestsPerSecond;
  const gap = 1000 / Math.max(1, ceiling - 1);
  const wait = Math.max(0, state.nextAt - now());
  state.nextAt = Math.max(now(), state.nextAt) + gap;
  if (wait) await sleep(wait);
}

export type LeadOceanTransport = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ status: number; headers: Record<string, string>; body: unknown }>;

export async function callLeadOcean(input: {
  agentId?: string;
  path: string;
  query?: Record<string, string | number | boolean>;
  body?: Record<string, unknown>;
  method?: 'GET' | 'POST' | 'DELETE';
  apiKey?: string;
  asked?: boolean;
  count?: boolean;
  transport: LeadOceanTransport;
}) {
  if (input.agentId && input.agentId !== LEADOCEAN_AGENT_ID) throw new RuntimeFailure('permission_denied', 'LeadOcean REST is only the Entity Discovery base.', 403);
  if ((LEADOCEAN_ALIASES as readonly string[]).includes(input.path)) throw new RuntimeFailure('invalid_arguments', 'Use the canonical LeadOcean path.', 400);
  const off = (LEADOCEAN_OFF_MISSION as readonly string[]).includes(input.path) || input.path.startsWith('/v1/exports');
  if (off && !input.asked) throw new RuntimeFailure('tool_unavailable', `${input.path} is off a normal Entity Discovery run.`, 409);
  const key = input.apiKey ?? '';
  const free = input.path === '/coverage' || input.path.startsWith('/v1/filters') || input.path.startsWith('/v1/enums') || input.path === '/v1/companies/count' || input.path === '/v1/exports/columns' || (input.path.endsWith('/download') && input.query?.t);
  if (!free && (!key || /[\r\n]/.test(key))) throw new RuntimeFailure('authentication_required', 'The LeadOcean credential is not available in this app runtime.', 401);
  const params = new URLSearchParams();
  const query = { ...(input.query ?? {}) };
  if (input.count || input.path.endsWith('/search') && query.count === true) {
    query.count = true;
    query.limit = 1;
  }
  if (input.path === '/v1/exports' && input.method === 'POST') {
    const limit = Number(input.body?.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > LEADOCEAN_PLAN.csvRowsPerExport) throw new RuntimeFailure('invalid_arguments', 'One LeadOcean export is 1 to 50,000 rows.', 400);
    if (state.csvDay !== day()) { state.csvDay = day(); state.csvUsed = 0; }
    if (state.csvUsed + limit > LEADOCEAN_PLAN.csvRowsPerDay) throw new RuntimeFailure('provider_error', 'LeadOcean CSV stays within 150,000 rows per day.', 402);
    state.csvUsed += limit;
  }
  for (const [name, value] of Object.entries(query)) params.set(name, String(value));
  const address = `${LEADOCEAN_ORIGIN}${input.path}${params.size ? `?${params}` : ''}`;
  if (key && address.includes(key)) throw new RuntimeFailure('invalid_arguments', 'The LeadOcean key cannot appear in the request URL.', 400);
  if ((DOORS as readonly string[]).includes(input.path) || input.path === '/v1/people/enrich' || input.path === '/v1/people/phone') {
    if (state.enrichDay !== day()) { state.enrichDay = day(); state.enrichUsed = 0; }
    if (state.enrichUsed + 1 > LEADOCEAN_PLAN.enrichmentsPerDay) throw new RuntimeFailure('provider_error', 'LeadOcean enrichments stay within 1,000,000 per day.', 402);
    state.enrichUsed += 1;
  }
  if (input.path.endsWith('/search') && query.count !== true) {
    if (state.searchMonth !== month()) { state.searchMonth = month(); state.searchUsed = 0; }
    const rows = Number(query.limit ?? 25);
    if (state.searchUsed + rows > LEADOCEAN_PLAN.searchRecordsPerMonth) throw new RuntimeFailure('provider_error', 'LeadOcean search stays within 25,000,000 records per month.', 402);
    state.searchUsed += rows;
  }
  await pace();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (!free && key) headers['x-api-key'] = key;
  const method = input.method ?? 'GET';
  const response = await input.transport(address, { method, headers, ...(input.body ? { body: JSON.stringify(input.body) } : {}) });
  const limit = Number(response.headers['x-ratelimit-limit']);
  if (Number.isFinite(limit) && limit > 0) state.liveRps = limit;
  if (response.headers['x-quota-state'] === 'paced') state.liveRps = 1;
  return { method, url: address, status: response.status, body: response.body, headers: response.headers };
}

export function leadOceanBasePaths() { return BASE_PATHS; }
export function leadOceanEnumNames() { return ENUMS; }
