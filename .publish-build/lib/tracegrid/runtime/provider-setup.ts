import { directProvider, directProviderAuth, PROVIDERS, providerApiTools, providerDefinition, RTRVR_CREDIT_CHECK_ENDPOINT, type ProviderId } from '../provider-catalog';
import { RuntimeFailure, publicConnection, type Connection, type Identity, type RuntimeStore } from './contracts';
import { requireAdministrator } from './engine';
import { digest, toolIdentity } from './validation';
function setupMessage(id: ProviderId, setupNote?: string) {
  const auth = directProviderAuth(id);
  if (auth?.optional) return `Runs on the provider’s free tier until the Teable secret ${auth.alias} is granted to this app. Test the connection to verify the available tools.`;
  if (auth) return 'Uses the app-granted key directly. Test the connection to verify authentication and available tools.';
  if (directProvider(id)) return 'Public server; no credential is needed. Test the connection to verify the available tools.';
  return setupNote ?? 'Add the provider OAuth access token using Configure Connection.';
}
export function createProviderSetup(store: RuntimeStore & { approveOrigin(endpoint: string, actor: Identity): Promise<unknown>; approvedOrigins(): Promise<readonly string[]> }) {
  const setup = {
    async list(actor: Identity) {
      requireAdministrator(actor); const registry = await store.registry(actor);
      return PROVIDERS.map(provider => { const connection = registry.connections.find(item => item.providerId === provider.id); return { ...provider, connection: connection ? publicConnection(connection) : null, toolCount: registry.tools.filter(tool => tool.connectionId === connection?.id && tool.connectionRevision === connection?.revision).length }; });
    },
    async install(id: ProviderId, actor: Identity) {
      requireAdministrator(actor); const provider = providerDefinition(id);
      if (!provider) throw new RuntimeFailure('invalid_arguments', 'Choose a supplied provider.', 400);
      const registry = await store.registry(actor);
      const existing = registry.connections.find(item => item.providerId === id || (!item.providerId && item.endpoint === provider.endpoint && item.kind === provider.kind));
      let connection: Connection;
      if (existing?.providerId === id) connection = existing;
      else {
        const connectionId = existing?.id ?? `provider_${id}`;
        connection = { id: connectionId, providerId: id, name: provider.name, kind: provider.kind, transport: provider.kind === 'mcp' ? 'streamable-http' : 'https-json', endpoint: provider.endpoint, enabled: true,
          credential: existing?.credential.kind === 'oauth' && existing.credential.hasAccessToken ? (await store.getConnection(existing.id))!.credential : directProvider(id) ? { kind: 'worker', alias: connectionId, audience: provider.endpoint, provider: id } : { kind: 'oauth', alias: connectionId, audience: provider.endpoint },
          revision: (existing?.revision ?? 0) + 1, health: 'Not configured', lastCheckedAt: null,
          error: setupMessage(id, provider.setupNote) };
        await store.approveOrigin(connection.endpoint, actor);
        if (id === 'rtrvr-api') await store.approveOrigin(providerDefinition('rtrvr-mcp')!.endpoint, actor);
        await store.configureConnection(connection, actor);
      }
      if (id === 'rtrvr-api' && !(await store.approvedOrigins()).includes(new URL(RTRVR_CREDIT_CHECK_ENDPOINT).origin)) await store.approveOrigin(RTRVR_CREDIT_CHECK_ENDPOINT, actor);
      // Repair partial registration on retry without changing an existing connection or its grants.
      for (const tool of providerApiTools(id)) {
        const toolId = tool.id ?? toolIdentity(connection.id, tool.remoteName);
        if (registry.tools.some(item => item.id === toolId && item.connectionRevision === connection.revision)) continue;
        await store.registerTool({ ...tool, id: toolId, connectionId: connection.id, connectionRevision: connection.revision, source: 'registered-api', available: tool.available !== false, schemaDigest: digest(tool.inputSchema) }, actor);
      }
      return publicConnection(connection);
    },
    async sync(_keys: readonly string[], actor: Identity) {
      requireAdministrator(actor);
      throw new RuntimeFailure('permission_denied', 'Bulk connection setup is disabled. Add each connection explicitly from the administrator catalog.', 403);
    },
  };
  return setup;
}
