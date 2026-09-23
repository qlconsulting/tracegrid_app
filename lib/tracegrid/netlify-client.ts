import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { RuntimeFailure } from './runtime/contracts';
import { STRATSIGHT_NETLIFY_SITE_NAME, netlifySourceSchema, type NetlifySource, type NetlifySite, type NetlifyEnvironmentMetadata, type NetlifyVariableMetadata } from './netlify-settings';

const siteSchema = z.object({ id: z.string().uuid(), name: z.string().min(1).max(200), account_id: z.string().min(1).max(200) });
const variableSchema = z.object({
  key: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/).max(255),
  scopes: z.array(z.string()),
  is_secret: z.boolean().optional(),
  values: z.array(z.object({ context: z.string(), context_parameter: z.string().nullable().optional(), value: z.string().nullable().optional() })).default([]),
});
type Variable = z.infer<typeof variableSchema>;
const publicSite = (site: z.infer<typeof siteSchema>): NetlifySite => ({ id: site.id, name: site.name, accountId: site.account_id });

/** App credentials and raw Netlify responses remain inside this server-only module. */
export function createNetlifyClient(options: { token: () => string | undefined; fetch?: typeof fetch; now?: () => number }) {
  const fetcher = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const cache = new Map<string, { expires: number; result: Promise<unknown> }>();
  async function get(path: string) {
    const token = options.token();
    if (!token) throw new RuntimeFailure('authentication_required', 'Netlify access is not loaded. Authorize Netlify using the secure credential card, or restart Preview if you have already authorized it.', 503);
    if (/\s/.test(token)) throw new RuntimeFailure('authentication_required', 'The Netlify Personal Access Token is invalid. Update it in Settings › Integrations.', 401);
    const cacheKey = `${createHash('sha256').update(token).digest('hex')}:${path}`;
    const cached = cache.get(cacheKey);
    if (cached && cached.expires > now()) return cached.result;
    for (const [key, entry] of cache) if (entry.expires <= now()) cache.delete(key);
    if (cache.size >= 64) cache.delete(cache.keys().next().value!);
    const result = (async () => {
      let response: Response;
      try {
        response = await fetcher(`https://api.netlify.com/api/v1${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) });
      } catch { throw new RuntimeFailure('unavailable', 'Netlify could not be reached. Try again shortly.', 502); }
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 401) throw new RuntimeFailure('authentication_required', 'Netlify rejected the Personal Access Token. Update it in Settings › Integrations.', 401);
        if (response.status === 403) throw new RuntimeFailure('permission_denied', 'This Netlify token cannot read the requested site or shared environment variables.', 403);
        if (response.status === 404) throw new RuntimeFailure('not_configured', 'The selected Netlify site or environment variable is unavailable.', 404);
        if (response.status === 429) throw new RuntimeFailure('unavailable', 'Netlify is rate-limiting requests. Wait a moment before refreshing.', 429);
        throw new RuntimeFailure('provider_error', 'Netlify could not return the requested configuration.', 502);
      }
      const reader = response.body?.getReader();
      if (!reader) throw new RuntimeFailure('provider_error', 'Netlify returned an empty response.', 502);
      const chunks: Uint8Array[] = []; let size = 0;
      try {
        while (true) {
          const next = await reader.read(); if (next.done) break;
          size += next.value.byteLength;
          if (size > 2 * 1024 * 1024) { await reader.cancel(); throw new RuntimeFailure('provider_error', 'The Netlify response exceeds the supported size.', 502); }
          chunks.push(next.value);
        }
        return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
      } catch (error) {
        if (error instanceof RuntimeFailure) throw error;
        throw new RuntimeFailure('provider_error', 'Netlify returned an unreadable response.', 502);
      } finally { reader.releaseLock(); }
    })();
    cache.set(cacheKey, { expires: now() + 30000, result });
    try { return await result; } catch (error) { cache.delete(cacheKey); throw error; }
  }
  function validate<T>(schema: z.ZodType<T>, value: unknown): T {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new RuntimeFailure('provider_error', 'Netlify returned an unsupported configuration format.', 502);
    return parsed.data;
  }
  async function site(siteId: string) {
    if (!z.string().uuid().safeParse(siteId).success) throw new RuntimeFailure('invalid_arguments', 'Select a valid Netlify site.', 400);
    const selected = validate(siteSchema, await get(`/sites/${encodeURIComponent(siteId)}`));
    if (selected.name !== STRATSIGHT_NETLIFY_SITE_NAME) throw new RuntimeFailure('permission_denied', 'TraceGrid only supports the strats-sight Netlify project.', 403);
    return publicSite(selected);
  }
  async function environment(input: NetlifySource) {
    const checked = netlifySourceSchema.safeParse(input);
    if (!checked.success) throw new RuntimeFailure('invalid_arguments', 'Select a Netlify site, deploy context, and scope.', 400);
    const source = checked.data as NetlifySource;
    const selected = await site(source.siteId);
    const path = `/accounts/${encodeURIComponent(selected.accountId)}/env`;
    const siteVariables = validate(z.array(variableSchema), await get(`${path}?site_id=${encodeURIComponent(selected.id)}`));
    let sharedVariables: Variable[] = []; let sharedVariablesAvailable = true;
    try { sharedVariables = validate(z.array(variableSchema), await get(path)); }
    catch (error) {
      if (!(error instanceof RuntimeFailure) || error.code !== 'permission_denied') throw error;
      sharedVariablesAvailable = false;
    }
    return { site: selected, source, siteVariables, sharedVariables, sharedVariablesAvailable };
  }
  function effective(variables: Variable[], key: string, source: NetlifySource) {
    const variable = variables.find(item => item.key === key && item.scopes.includes(source.scope));
    if (!variable) return undefined;
    const value = variable.values.find(item => item.context === source.context && !item.context_parameter)
      ?? variable.values.find(item => item.context === 'all' && !item.context_parameter);
    const restricted = Boolean(variable.is_secret && !['dev', 'dev-server'].includes(source.context));
    // Netlify may omit protected values entirely. Never fall back to a shared value past a hidden site secret.
    if (restricted) return { variable, value: value ?? { context: source.context, value: undefined }, availability: 'netlify-only' as const };
    if (!value) return undefined;
    return { variable, value, availability: typeof value.value !== 'string' ? 'netlify-only' as const : 'available' as const };
  }
  return {
    configured: () => Boolean(options.token()),
    site,
    async listSites(): Promise<NetlifySite[]> {
      const sites = new Map<string, NetlifySite>();
      for (let page = 1; page <= 50; page++) {
        const entries = validate(z.array(siteSchema), await get(`/sites?name=${encodeURIComponent(STRATSIGHT_NETLIFY_SITE_NAME)}&page=${page}&per_page=100`));
        for (const entry of entries) if (entry.name === STRATSIGHT_NETLIFY_SITE_NAME) sites.set(entry.id, publicSite(entry));
        if (entries.length < 100) return [...sites.values()].sort((a, b) => a.name.localeCompare(b.name));
      }
      throw new RuntimeFailure('provider_error', 'This Netlify account has more sites than the supported listing limit.', 502);
    },
    async metadata(source: NetlifySource): Promise<NetlifyEnvironmentMetadata> {
      const data = await environment(source);
      const keys = [...new Set([...data.siteVariables, ...data.sharedVariables].map(item => item.key))].sort();
      const variables: NetlifyVariableMetadata[] = keys.map(key => {
        const local = effective(data.siteVariables, key, source);
        const shared = effective(data.sharedVariables, key, source);
        const selected = local ?? shared;
        const declared = data.siteVariables.find(item => item.key === key) ?? data.sharedVariables.find(item => item.key === key)!;
        return { key, source: local ? 'site' : shared ? 'shared' : data.siteVariables.includes(declared) ? 'site' : 'shared', scopes: selected?.variable.scopes ?? declared.scopes, contexts: (selected?.variable ?? declared).values.map(value => value.context), availability: selected?.availability ?? 'not-set' };
      });
      return { site: data.site, variables, sharedVariablesAvailable: data.sharedVariablesAvailable };
    },
    /** Server callers only. No HTTP route or server action returns these values to the browser. */
    async readVariable(source: NetlifySource, key: string): Promise<string> {
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,254}$/.test(key)) throw new RuntimeFailure('invalid_arguments', 'Choose a valid environment-variable name.', 400);
      const data = await environment(source);
      const selected = effective(data.siteVariables, key, source) ?? effective(data.sharedVariables, key, source);
      if (!selected) {
        if (!data.sharedVariablesAvailable) throw new RuntimeFailure('permission_denied', 'Shared Netlify variables are not accessible to this token.', 403);
        throw new RuntimeFailure('not_configured', 'The requested variable has no value for the selected Netlify context and scope.', 404);
      }
      if (selected.availability !== 'available') throw new RuntimeFailure('permission_denied', 'Netlify restricts this secret to code running on Netlify. Call the worker that uses it instead.', 403);
      return selected.value.value!;
    },
  };
}

export const netlifyClient = createNetlifyClient({ token: () => process.env.NETLIFY_ACCESS_TOKEN });
