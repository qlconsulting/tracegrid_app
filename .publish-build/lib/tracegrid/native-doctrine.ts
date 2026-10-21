import type { AbstractMcpCategory } from './gridlock/categories';

/** Mission Tool Map row for the single Doctrinal References table. Not an MCP server, and not one row per publication. */
export const NATIVE_DOCTRINE_LOOKUP = {
  key: 'native:doctrinal_references_lookup',
  toolId: 'tool_native_doctrine_lookup_09282026_reference',
  name: 'Doctrinal References Lookup',
  provider: 'native_platform',
  remoteName: 'doctrine:lookup',
  effect: 'read' as const,
  agentIds: ['a1', 'a2', 'a10', 'a11'] as const,
  capability: 'Direct pipeline for the Mission Conductor, Planning Agent, Technical Analysis Agent, and QA/QC agent to search the Doctrinal References table.',
  parameters: 'query',
  abstractCategory: 'REFERENCE_HOLDINGS' as const satisfies AbstractMcpCategory,
};

export type NativeDoctrineRow = {
  key: string; toolId: string; connectionId: string; name: string; provider: string; remoteName: string;
  effect: 'read'; agentIds: string[]; capability: string; parameters: string; renderable: boolean;
  abstractCategory: typeof NATIVE_DOCTRINE_LOOKUP.abstractCategory;
};

/** The lookup reads the Doctrinal References table shipped with the app, so the row is usable without a connection credential. */
export function nativeDoctrineRows(): NativeDoctrineRow[] {
  return [{
    key: NATIVE_DOCTRINE_LOOKUP.key,
    toolId: NATIVE_DOCTRINE_LOOKUP.toolId,
    connectionId: '',
    name: NATIVE_DOCTRINE_LOOKUP.name,
    provider: NATIVE_DOCTRINE_LOOKUP.provider,
    remoteName: NATIVE_DOCTRINE_LOOKUP.remoteName,
    effect: 'read',
    agentIds: [...NATIVE_DOCTRINE_LOOKUP.agentIds],
    capability: NATIVE_DOCTRINE_LOOKUP.capability,
    parameters: NATIVE_DOCTRINE_LOOKUP.parameters,
    renderable: true,
    abstractCategory: NATIVE_DOCTRINE_LOOKUP.abstractCategory,
  }];
}
