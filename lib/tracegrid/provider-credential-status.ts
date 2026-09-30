import { mcpBrowserOAuth } from './mcp-oauth-providers';
import { directProviderAuth, keylessProvider, providerSecretAlias, providerSecretAliases, type ProviderDefinition, type ProviderId } from './provider-catalog';
import type { Connection } from './runtime/contracts';

export type ProviderCredentialStatus = {
  state: 'supplied' | 'missing' | 'runtime-unavailable' | 'not-required' | 'optional' | 'token-saved' | 'token-required';
  label: string;
  detail: string;
  aliases: readonly string[];
  selectedAlias?: string;
  canTest: boolean;
  relatedSecrets: string[];
};

/** These secrets are related, but cannot authenticate the supplied OAuth or public endpoint. */
const RELATED_SECRETS: Partial<Record<ProviderId, readonly string[]>> = {
  'reap-mcp': ['REAP_AI_API_KEY'],
  'newzai': ['NEWZAI_API_KEY'],
  'paperguide-mcp': ['PAPER_GUIDE_API_KEY'],
  'localtry-mcp': ['LOCAL_TRY_API_KEY'],
  'fuse-mcp': ['FUSE_AI_API_KEY'],
  'tubeonai-mcp': ['TUBE_ON_DEVELOPER_API_KEY'],
  'blitzreels-mcp': ['BLITZREELS_API_KEY'],
  'pubmed-mcp': ['PUB_MED_API_KEY'],
};

/** Describes configured credential availability, not provider authentication or subscription validity. */
export function providerCredentialStatus(provider: ProviderDefinition, connection: Connection | null, inventory: { grantedSecrets: readonly string[]; availableSecrets: readonly string[] }): ProviderCredentialStatus {
  const auth = directProviderAuth(provider.id);
  const aliases = providerSecretAliases(provider.id);
  const relatedSecrets = (RELATED_SECRETS[provider.id] ?? []).filter(alias => inventory.grantedSecrets.includes(alias));
  const base = { aliases, relatedSecrets };
  if (connection?.credential.kind === 'oauth' && connection.credential.hasAccessToken === true) return { ...base, state: 'token-saved', label: 'Access token saved', detail: 'Uses the explicitly saved access token for this connection. App-secret credentials do not replace that selected account.', canTest: true };
  if (auth) {
    const selectedAlias = providerSecretAlias(provider.id, inventory.grantedSecrets);
    if (selectedAlias) {
      if (!inventory.availableSecrets.includes(selectedAlias)) return { ...base, selectedAlias, state: 'runtime-unavailable', label: 'Granted · runtime update needed', detail: `${selectedAlias} is granted but unavailable in this running app. Refresh the managed environment and check the published deployment before testing.`, canTest: false };
      return { ...base, selectedAlias, state: 'supplied', label: provider.id === 'blitzreels-mcp' ? 'OAuth token supplied' : 'Key supplied', detail: `${selectedAlias} is granted and available. An explicit connection test verifies whether the provider accepts it.`, canTest: true };
    }
    if (auth.optional) return { ...base, state: 'optional', label: 'Optional key not supplied', detail: `The public tier needs no key. ${auth.alias} is optional for higher limits.`, canTest: true };
    return { ...base, state: 'missing', label: provider.id === 'blitzreels-mcp' ? 'OAuth access token required' : 'Secret required', detail: `Grant ${aliases.join(' or ')} to this app.`, canTest: false };
  }
  if (mcpBrowserOAuth(provider.id)) return { ...base, state: 'token-required', label: 'Browser authorization required', detail: 'Select Connect with OAuth to sign in with the provider. TraceGrid securely saves the access token and checks the connection after authorization.', canTest: false };
  if (keylessProvider(provider.id)) return { ...base, state: 'not-required', label: 'No secret required', detail: 'This public endpoint does not require a secret variable.', canTest: true };
  const saved = connection?.credential.kind === 'oauth' && connection.credential.hasAccessToken === true;
  return { ...base, state: saved ? 'token-saved' : 'token-required', label: saved ? 'Access token saved' : 'Access token required', detail: saved ? 'A separate access token is saved. Test the connection to verify it is still accepted.' : 'Add the provider’s separate OAuth/access token using Configure Connection. An API-key secret does not replace it.', canTest: saved };
}

export function credentialGroup(status: ProviderCredentialStatus): 'supplied' | 'needed' | 'keyless' | 'runtime' {
  if (status.state === 'supplied' || status.state === 'token-saved') return 'supplied';
  if (status.state === 'missing' || status.state === 'token-required') return 'needed';
  if (status.state === 'runtime-unavailable') return 'runtime';
  return 'keyless';
}
