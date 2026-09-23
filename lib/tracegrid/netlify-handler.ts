import 'server-only';
import { z } from 'zod';
import { RuntimeFailure, type Identity, type IdentitySource } from './runtime/contracts';
import { requireAdministrator } from './runtime/engine';
import { assertSameOriginBrowserRequest } from './runtime/request-policy';
import { safeFailure } from './runtime/sanitize';
import { netlifySourceSchema, type NetlifySource } from './netlify-settings';
import type { createNetlifyClient } from './netlify-client';

export function createNetlifyHandlers(dependencies: {
  identity: IdentitySource;
  client: ReturnType<typeof createNetlifyClient>;
  store: { netlifySource(actor: Identity): Promise<NetlifySource | null>; saveNetlifySource(source: NetlifySource | null, actor: Identity): Promise<NetlifySource | null> };
}) {
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });
  const failure = (error: unknown) => json({ error: safeFailure(error) }, error instanceof RuntimeFailure ? error.status : 503);
  async function administrator(request: Request) {
    const actor = await dependencies.identity.authenticate(request);
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to manage the Netlify worker.', 401);
    requireAdministrator(actor); return actor;
  }
  return {
    async GET(request: Request) {
      try {
        const actor = await administrator(request);
        const params = Object.fromEntries(new URL(request.url).searchParams);
        const view = params.view ?? 'status';
        if (view === 'variables') {
          const { view: _view, ...input } = params;
          const parsed = netlifySourceSchema.safeParse(input);
          if (!parsed.success) throw new RuntimeFailure('invalid_arguments', 'Select a valid Netlify site, context, and scope.', 400);
          return json(await dependencies.client.metadata(parsed.data as NetlifySource));
        }
        if (!z.object({ view: z.enum(['status', 'sites']).optional() }).strict().safeParse(params).success) throw new RuntimeFailure('invalid_arguments', 'Choose a supported Netlify view.', 400);
        let source = await dependencies.store.netlifySource(actor);
        const configured = dependencies.client.configured();
        if (view === 'sites') {
          const sites = await dependencies.client.listSites();
          if (source && !sites.some(site => site.id === source.siteId)) source = null;
          return json({ configured, source, sites });
        }
        // Do not restore a previously saved project that is no longer allowed.
        if (source && configured) {
          try { await dependencies.client.site(source.siteId); }
          catch (error) {
            if (!(error instanceof RuntimeFailure) || !['permission_denied', 'not_configured'].includes(error.code)) throw error;
            source = null;
          }
        } else if (!configured) source = null;
        return json({ configured, source });
      } catch (error) { return failure(error); }
    },
    async PATCH(request: Request) {
      try {
        assertSameOriginBrowserRequest(request);
        const actor = await administrator(request);
        const text = await request.text();
        if (text.length > 2000) throw new RuntimeFailure('invalid_arguments', 'The Netlify configuration request is too large.', 413);
        let raw: unknown; try { raw = JSON.parse(text); } catch { throw new RuntimeFailure('invalid_arguments', 'Send a valid Netlify configuration.', 400); }
        const parsed = z.object({ source: netlifySourceSchema.nullable() }).strict().safeParse(raw);
        if (!parsed.success) throw new RuntimeFailure('invalid_arguments', 'Select a valid Netlify worker source.', 400);
        const source = parsed.data.source as NetlifySource | null;
        const environment = source ? await dependencies.client.metadata(source) : null;
        await dependencies.store.saveNetlifySource(source, actor);
        return json({ source, environment });
      } catch (error) { return failure(error); }
    },
  };
}
