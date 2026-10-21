import type { AbstractMcpCategory } from './gridlock/categories';

/** Mission Tool Map row for the Technical Analysis agent's offline WEG lookup. Not an MCP server. */
export const NATIVE_WEG_LOOKUP = {
  key: 'native:technical_analysis_weg_lookup',
  toolId: 'tool_native_weg_lookup_09282026_reference',
  name: 'Technical Analysis WEG Lookup',
  provider: 'native_platform',
  remoteName: 'weg:lookup',
  effect: 'read' as const,
  agentIds: ['a10'] as const,
  capability: 'Direct pipeline for the Technical Analysis Agent to search weapon signatures, mechanical variations, and tactical proliferation bounds.',
  parameters: 'query',
  abstractCategory: 'REFERENCE_HOLDINGS' as const satisfies AbstractMcpCategory,
};

export type NativeWegRow = {
  key: string; toolId: string; connectionId: string; name: string; provider: string; remoteName: string;
  effect: 'read'; agentIds: string[]; capability: string; parameters: string; renderable: boolean;
  abstractCategory: typeof NATIVE_WEG_LOOKUP.abstractCategory;
};

/** The lookup reads a file shipped with the app, so the row is usable without a connection credential. The Mission Commander is not listed. */
export function nativeWegRows(): NativeWegRow[] {
  return [{
    key: NATIVE_WEG_LOOKUP.key,
    toolId: NATIVE_WEG_LOOKUP.toolId,
    connectionId: '',
    name: NATIVE_WEG_LOOKUP.name,
    provider: NATIVE_WEG_LOOKUP.provider,
    remoteName: NATIVE_WEG_LOOKUP.remoteName,
    effect: 'read',
    agentIds: [...NATIVE_WEG_LOOKUP.agentIds],
    capability: NATIVE_WEG_LOOKUP.capability,
    parameters: NATIVE_WEG_LOOKUP.parameters,
    renderable: true,
    abstractCategory: NATIVE_WEG_LOOKUP.abstractCategory,
  }];
}
