import 'server-only';
import { z } from 'zod';
import { getConfig } from '@/lib/request';
import { TRACEGRID_APP_ID } from '../access-policy';
import { withApiCoordination } from './api-call';
import { RuntimeFailure } from './contracts';

/** Metadata only. Neither a grant nor a refresh creates or tests a connection. */
export async function providerCredentialInventory(): Promise<{ grantedSecrets: string[]; availableSecrets: string[] }> {
  const { baseUrl, token, appId } = getConfig();
  if (appId !== TRACEGRID_APP_ID) throw new RuntimeFailure('permission_denied', 'Provider credentials belong to this app.', 403);
  const response = await withApiCoordination('teable-credentials', 'list-grants', () => fetch(`${baseUrl}/api/credential/resource/app/${TRACEGRID_APP_ID}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(10000) }));
  if (!response.ok) throw new RuntimeFailure('unavailable', 'Credential grant metadata is unavailable.', 503);
  const parsed = z.object({ grants: z.array(z.object({ alias: z.string(), credentialType: z.string(), credential: z.object({ missing: z.boolean().optional() }).nullable().optional() })) }).safeParse(await response.json());
  if (!parsed.success) throw new RuntimeFailure('unavailable', 'Credential grant metadata is unavailable.', 503);
  const secrets = parsed.data.grants.filter(item => item.credentialType === 'secret' && !/^(TEABLE_|NEXT_|NODE_|VERCEL_|AWS_|TRACEGRID_|AXIOMFORGE_|AXIOM_FORGE_|MCP_TOKEN_|NETLIFY_)/.test(item.alias));
  return {
    grantedSecrets: [...new Set(secrets.map(item => item.alias))].sort(),
    availableSecrets: [...new Set(secrets.filter(item => !item.credential?.missing && Boolean(process.env[item.alias]?.trim()) && !/[\r\n]/.test(process.env[item.alias] ?? '')).map(item => item.alias))].sort(),
  };
}

export async function grantedProviderSecrets(): Promise<string[]> {
  return (await providerCredentialInventory()).grantedSecrets;
}
