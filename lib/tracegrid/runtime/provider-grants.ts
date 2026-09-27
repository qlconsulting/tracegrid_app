import 'server-only';
import { z } from 'zod';
import { getConfig } from '@/lib/request';
import { TRACEGRID_APP_ID } from '../access-policy';
import { RuntimeFailure } from './contracts';

/** Metadata only. A grant makes a credential available; it never creates a connection. */
export async function grantedProviderSecrets(): Promise<string[]> {
  const { baseUrl, token, appId } = getConfig();
  if (appId !== TRACEGRID_APP_ID) throw new RuntimeFailure('permission_denied', 'Provider credentials belong to this app.', 403);
  const response = await fetch(`${baseUrl}/api/credential/resource/app/${TRACEGRID_APP_ID}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new RuntimeFailure('unavailable', 'Credential grant metadata is unavailable.', 503);
  const parsed = z.object({ grants: z.array(z.object({ alias: z.string(), credentialType: z.string() })) }).parse(await response.json());
  return parsed.grants.filter(item => item.credentialType === 'secret' && !/^(TEABLE_|TRACEGRID_|STRATSIGHT_|AXIOMFORGE_|AXIOM_FORGE_|MCP_TOKEN_|NETLIFY_)/.test(item.alias)).map(item => item.alias).sort();
}
