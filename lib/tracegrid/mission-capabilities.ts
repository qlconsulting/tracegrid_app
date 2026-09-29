import { providerApiTools, providerDefinition } from './provider-catalog';
import { digest } from './runtime/validation';
import type { Connection, ToolDefinition } from './runtime/contracts';

/** API capability admission is limited to reviewed catalog operations, never arbitrary HTTP tools. */
export function missionCapabilityConnection(connection: Connection, tool: ToolDefinition): boolean {
  if (connection.kind === 'mcp') return true;
  if (connection.kind !== 'api' || tool.source !== 'registered-api') return false;
  const provider = providerDefinition(connection.providerId ?? '');
  if (!provider || provider.kind !== 'api' || provider.endpoint !== connection.endpoint) return false;
  const declared = providerApiTools(provider.id).find(item => item.remoteName === tool.remoteName);
  return Boolean(declared && declared.available !== false && declared.effect === tool.effect && declared.approvedForHarmlessTest === tool.approvedForHarmlessTest && digest(declared.api) === digest(tool.api) && digest(declared.inputSchema) === tool.schemaDigest && digest(tool.inputSchema) === tool.schemaDigest);
}
