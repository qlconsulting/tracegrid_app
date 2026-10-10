import { RuntimeFailure } from '../runtime/contracts';

/** Primary Artifact Extraction REST base. miromiro-mcp stays supplemental. */
export const MIROMIRO_ORIGIN = 'https://miromiro.app';
export const MIROMIRO_AGENT_ID = 'a8' as const;
export const MIROMIRO_PLAN = { name: 'AppSumo License Tier 4', oneTimeCredits: 3000, monthlyCredits: 2000, freeDeveloperCredits: 0 } as const;
export const MIROMIRO_SHAPES = ['brand', 'extract', 'code', 'images', 'svg', 'fonts', 'videos', 'audio', 'lottie'] as const;
const CREDITS: Record<(typeof MIROMIRO_SHAPES)[number], number> = { brand: 15, extract: 10, code: 25, images: 1, svg: 1, fonts: 5, videos: 1, audio: 1, lottie: 3 };

type State = { oneTime: number; month: string; monthlyUsed: number; liveRemaining: number | null; livePack: number | null };
const state: State = { oneTime: MIROMIRO_PLAN.oneTimeCredits, month: '', monthlyUsed: 0, liveRemaining: null, livePack: null };

export function resetMiroMiroBudget() {
  state.oneTime = MIROMIRO_PLAN.oneTimeCredits;
  state.month = new Date().toISOString().slice(0, 7);
  state.monthlyUsed = 0;
  state.liveRemaining = null;
  state.livePack = null;
}

export function miroMiroBudget() {
  return { oneTimeRemaining: state.oneTime, monthlyUsed: state.monthlyUsed, monthlyCredits: MIROMIRO_PLAN.monthlyCredits, liveRemaining: state.liveRemaining, livePack: state.livePack };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function noteMiroMiroResponse(input: { body?: unknown; headers?: Record<string, string> }) {
  const body = record(input.body);
  const usage = record(body.usage);
  if (typeof usage.remaining === 'number') state.liveRemaining = usage.remaining;
  if (typeof usage.packCredits === 'number') state.livePack = usage.packCredits;
  for (const [name, value] of Object.entries(input.headers ?? {})) {
    if (name.toLowerCase().startsWith('x-quota-') && value !== '' && Number.isFinite(Number(value))) state.liveRemaining = Number(value);
  }
  if ('topUpUrl' in body || 'topUpUrl' in record(body.data)) return { topUpUrl: record(body).topUpUrl ?? record(body.data).topUpUrl, opened: false as const };
  return { opened: false as const };
}

export type MiroMiroTransport = (url: string, init: { method: 'GET'; headers: Record<string, string> }) => Promise<{ status: number; headers: Record<string, string>; body: unknown }>;

export async function callMiroMiro(input: { agentId?: string; shape: string; url: string; query?: Record<string, string | boolean>; apiKey?: string; transport: MiroMiroTransport }) {
  if (input.agentId && input.agentId !== MIROMIRO_AGENT_ID) throw new RuntimeFailure('permission_denied', 'MiroMiro extraction is the Artifact Extraction base.', 403);
  if (!(MIROMIRO_SHAPES as readonly string[]).includes(input.shape)) throw new RuntimeFailure('tool_unavailable', `${input.shape} is not one of the nine MiroMiro GETs.`, 409);
  const shape = input.shape as (typeof MIROMIRO_SHAPES)[number];
  const key = input.apiKey ?? '';
  if (!key || /[\r\n]/.test(key) || key === 'MIROMIRO_API_KEY') throw new RuntimeFailure('authentication_required', 'The MiroMiro credential is not available in this app runtime.', 401);
  const cost = CREDITS[shape] + (input.query?.render === true ? 5 : 0);
  const month = new Date().toISOString().slice(0, 7);
  if (state.month !== month) { state.month = month; state.monthlyUsed = 0; }
  const remaining = state.liveRemaining ?? Math.min(state.oneTime, MIROMIRO_PLAN.monthlyCredits - state.monthlyUsed);
  if (remaining < cost) throw new RuntimeFailure('provider_error', 'MiroMiro does not have credits for this GET.', 402);
  const params = new URLSearchParams({ url: input.url });
  for (const [name, value] of Object.entries(input.query ?? {})) if (name !== 'url') params.set(name, String(value));
  const address = `${MIROMIRO_ORIGIN}/api/v1/${shape}?${params}`;
  if (address.includes(key)) throw new RuntimeFailure('invalid_arguments', 'The MiroMiro key cannot appear in the request URL.', 400);
  const response = await input.transport(address, { method: 'GET', headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } });
  const noted = noteMiroMiroResponse({ body: response.body, headers: response.headers });
  const data = record(record(response.body).data);
  const code = typeof data.code === 'string' ? data.code : '';
  const cached = record(record(response.body).usage).cached === true || response.headers['x-cache'] === 'HIT';
  if (response.status < 400 && !cached) {
    state.monthlyUsed += cost;
    state.oneTime = Math.max(0, state.oneTime - cost);
  }
  return { method: 'GET' as const, url: address, status: response.status, code, cached, topUpOpened: noted.opened, body: response.body };
}
