import { PROVIDERS, classifyNetlifyEnvironmentKeys, providerApiTools, providerDefinition, type ProviderId } from '../provider-catalog';
import { RuntimeFailure, publicConnection, type Connection, type Identity, type RuntimeStore } from './contracts';
import { requireAdministrator } from './engine';
import { digest, toolIdentity } from './validation';
import { pendingYorbyTool, YORBY_PROVIDER_ID } from '../yorby-contract';
export function createProviderSetup(store: RuntimeStore & { approveOrigin(endpoint: string, actor: Identity): Promise<unknown> }) {
  const setup = {
    async list(actor: Identity) {
      requireAdministrator(actor); const registry = await store.registry(actor);
      return PROVIDERS.map(provider => { const connection = registry.connections.find(item => item.providerId === provider.id); return { ...provider, connection: connection ? publicConnection(connection) : null, toolCount: registry.tools.filter(tool => tool.connectionId === connection?.id && tool.connectionRevision === connection?.revision).length }; });
    },
    async install(id: ProviderId, actor: Identity) {
      requireAdministrator(actor); const provider = providerDefinition(id);
      if (!provider) throw new RuntimeFailure('invalid_arguments', 'Choose a supplied provider.', 400);
      const registry = await store.registry(actor);
      const existing = registry.connections.find(item => item.providerId === id || (id !== YORBY_PROVIDER_ID && item.endpoint === provider.endpoint && item.kind === provider.kind));
      let connection: Connection;
      if (existing?.providerId === id) connection = existing;
      else {
        const connectionId = existing?.id ?? `provider_${id}`;
        connection = { id: connectionId, providerId: id, name: provider.name, kind: provider.kind, transport: provider.kind === 'mcp' ? 'streamable-http' : 'https-json', endpoint: provider.endpoint, enabled: true,
          credential: existing?.credential.kind === 'oauth' && existing.credential.hasAccessToken ? (await store.getConnection(existing.id))!.credential : provider.credentialKey ? { kind: 'worker', alias: connectionId, audience: provider.endpoint, provider: id } : { kind: 'oauth', alias: connectionId, audience: provider.endpoint },
          revision: (existing?.revision ?? 0) + 1, health: 'Not configured', lastCheckedAt: null,
          error: provider.setupNote ?? (provider.credentialKey ? 'The signed tools route must be deployed to strats-sight before connection testing.' : 'Add a Paperguide OAuth access token using Configure Connection. The REST API key does not authorize this MCP server.') };
        await store.approveOrigin(connection.endpoint, actor); await store.configureConnection(connection, actor);
      }
      // Repair partial registration on retry without changing an existing connection or its grants.
      for (const tool of providerApiTools(id)) {
        if (registry.tools.some(item => item.id === toolIdentity(connection.id, tool.remoteName) && item.connectionRevision === connection.revision)) continue;
        await store.registerTool({ ...tool, id: toolIdentity(connection.id, tool.remoteName), connectionId: connection.id, connectionRevision: connection.revision, source: 'registered-api', available: tool.available !== false, schemaDigest: digest(tool.inputSchema) }, actor);
      }
      if (id === YORBY_PROVIDER_ID) {
        const declared = pendingYorbyTool(); const toolId = toolIdentity(connection.id, declared.remoteName);
        const previous = registry.tools.find(item => item.id === toolId && item.connectionRevision === connection.revision);
        if (!previous || previous.schemaDigest !== digest(declared.inputSchema) || previous.available || previous.source !== declared.source || previous.effect !== declared.effect || previous.approvedForHarmlessTest) await store.registerTool({ ...declared, id: toolId, connectionId: connection.id, connectionRevision: connection.revision, schemaDigest: digest(declared.inputSchema) }, actor);
      }
      return publicConnection(connection);
    },
    async sync(keys: readonly string[], actor: Identity) {
      requireAdministrator(actor);
      const { providerIds, unmapped } = classifyNetlifyEnvironmentKeys(keys);
      const registry = await store.registry(actor);
      const installed: ProviderId[] = [];
      const alreadyPresent: ProviderId[] = [];
      for (const id of providerIds) {
        const existed = registry.connections.some(item => item.providerId === id);
        await setup.install(id, actor);
        (existed ? alreadyPresent : installed).push(id);
      }
      return { installed, alreadyPresent, unmapped };
    },
  };
  return setup;
}
