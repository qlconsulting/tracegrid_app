import { z } from 'zod';
import { durableStore, runtimeService } from '@/lib/tracegrid/runtime/bootstrap';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { requireAdministrator } from '@/lib/tracegrid/runtime/engine';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { createProviderSetup } from '@/lib/tracegrid/runtime/provider-setup';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
import { providerIds } from '@/lib/tracegrid/provider-catalog';
import { netlifyClient } from '@/lib/tracegrid/netlify-client';
import { collectNetlifyProviderKeys } from '@/lib/tracegrid/netlify-provider-sync';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const setup = createProviderSetup(durableStore);
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: unknown) => json({ error: safeFailure(error) }, error instanceof RuntimeFailure ? error.status : 503);
export const GET = withIdentityScope(async (request: Request) => {
  try { const actor = await runtimeService.identity(request); return json({ providers: await setup.list(actor), workerSigningReady: Boolean(process.env.TRACEGRID_WORKER_SIGNING_KEY) }); } catch (error) { return fail(error); }
});
export const POST = withIdentityScope(async (request: Request) => {
  try {
    assertSameOriginBrowserRequest(request); const actor = await runtimeService.identity(request); requireAdministrator(actor);
    const raw = await request.text(); if (raw.length > 1000) throw new RuntimeFailure('invalid_arguments', 'Provider setup request is too large.', 413);
    let value: unknown; try { value = JSON.parse(raw); } catch { throw new RuntimeFailure('invalid_arguments', 'Send a valid provider request.', 400); }
    const parsed = z.union([z.object({ providerId: z.enum(providerIds) }).strict(), z.object({ action: z.literal('sync-netlify') }).strict()]).safeParse(value);
    if (!parsed.success) throw new RuntimeFailure('invalid_arguments', 'Choose a supplied provider.', 400);
    if ('action' in parsed.data) {
      const source = await durableStore.netlifySource(actor);
      if (!source) throw new RuntimeFailure('not_configured', 'Save the strats-sight Netlify site before syncing connections.', 409);
      const collected = await collectNetlifyProviderKeys(source, input => netlifyClient.metadata(input));
      return json({ ...await setup.sync(collected.keys, actor), sharedVariablesAvailable: collected.sharedVariablesAvailable });
    }
    if ('providerId' in parsed.data) return json({ connection: await setup.install(parsed.data.providerId, actor) });
    throw new RuntimeFailure('invalid_arguments', 'Choose a supplied provider or sync Netlify connections.', 400);
  } catch (error) { return fail(error); }
});
