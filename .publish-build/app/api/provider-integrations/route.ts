import { z } from 'zod';
import { durableStore, runtimeService } from '@/lib/tracegrid/runtime/bootstrap';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { requireAdministrator } from '@/lib/tracegrid/runtime/engine';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { createProviderSetup } from '@/lib/tracegrid/runtime/provider-setup';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
import { providerIds, classifyGrantedSecrets } from '@/lib/tracegrid/provider-catalog';
import { providerCredentialStatus } from '@/lib/tracegrid/provider-credential-status';
import { providerCredentialInventory } from '@/lib/tracegrid/runtime/provider-grants';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const setup = createProviderSetup(durableStore);
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: unknown) => json({ error: safeFailure(error) }, error instanceof RuntimeFailure ? error.status : 503);
export const GET = withIdentityScope(async (request: Request) => {
  try {
    const actor = await runtimeService.identity(request); requireAdministrator(actor);
    const inventory = await providerCredentialInventory();
    const providers = (await setup.list(actor)).map(provider => ({ ...provider, credentialStatus: providerCredentialStatus(provider, provider.connection, inventory) }));
    const related = new Set(providers.flatMap(provider => provider.credentialStatus.relatedSecrets));
    return json({ providers, grantedSecrets: inventory.grantedSecrets, pendingCredentials: classifyGrantedSecrets(inventory.grantedSecrets).unmapped.filter(alias => !related.has(alias)), checkedAt: new Date().toISOString(), execution: 'direct' });
  } catch (error) { return fail(error); }
});
export const POST = withIdentityScope(async (request: Request) => {
  try {
    assertSameOriginBrowserRequest(request); const actor = await runtimeService.identity(request); requireAdministrator(actor);
    const raw = await request.text(); if (raw.length > 1000) throw new RuntimeFailure('invalid_arguments', 'Provider setup request is too large.', 413);
    let value: unknown; try { value = JSON.parse(raw); } catch { throw new RuntimeFailure('invalid_arguments', 'Send a valid provider request.', 400); }
    const parsed = z.object({ providerId: z.enum(providerIds) }).strict().safeParse(value);
    if (!parsed.success) throw new RuntimeFailure('invalid_arguments', 'Choose one supplied provider. Bulk setup is disabled.', 400);
    return json({ connection: await setup.install(parsed.data.providerId, actor) });
  } catch (error) { return fail(error); }
});
