import { providerDefinition, providerSecretAliases } from '../provider-catalog';

/** Public social monitoring. The conductor calls this agent Signal Monitor. */
export const SIGNAL_MONITOR_AGENT_ID = 'a4';

export type SignalBaseSlot = {
  name: 'creator insights' | 'social crawl' | 'scrape creators';
  defined: boolean;
  providerId?: string;
  endpoint?: string;
  authHeader?: string;
  authAlias?: string;
  /** Why no request is sent. A missing definition is not filled in. */
  note: string;
};

const searches = {
  'social crawl': [
    'lib/tracegrid/provider-catalog.ts',
    'lib/tracegrid/mcp-registry.json',
    'lib/tracegrid/analyst/social-research/provider.ts',
    'data/routing/tool-catalog.json',
  ],
};

function definedProvider(id: string, name: SignalBaseSlot['name'], note: string): SignalBaseSlot {
  const provider = providerDefinition(id);
  if (!provider) return { name, defined: false, note: `No provider ${id} is registered.` };
  const alias = providerSecretAliases(id)[0];
  return {
    name,
    defined: true,
    providerId: provider.id,
    endpoint: provider.endpoint,
    authHeader: id === 'scrapecreators-mcp' ? 'x-api-key' : 'Authorization',
    ...(alias ? { authAlias: alias } : {}),
    note,
  };
}

/** Existing catalog rows only. Social crawl has no matching provider, endpoint, or request body. */
export function signalMonitorBaseSlots(): SignalBaseSlot[] {
  return [
    definedProvider('creator-insights-mcp', 'creator insights', 'Creator Insights MCP is registered. Its tools appear after authenticated discovery, so no fixed request body is registered.'),
    { name: 'social crawl', defined: false, note: `No provider, endpoint, or request body is named social crawl. Searched ${searches['social crawl'].join(', ')}.` },
    definedProvider('scrapecreators-mcp', 'scrape creators', 'ScrapeCreators MCP is registered. Its tools appear after discovery and are not pre-registered, so no fixed request body is sent.'),
  ];
}

export type SignalMonitorBaseResult = {
  agentId: typeof SIGNAL_MONITOR_AGENT_ID;
  slots: SignalBaseSlot[];
  /** A successful base slot does not stop the tools the mission commander already assigned. */
  followOn: true;
  mcpToolIds: readonly string[];
};

export function runSignalMonitorBase(mcpToolIds: readonly string[] = []): SignalMonitorBaseResult {
  return { agentId: SIGNAL_MONITOR_AGENT_ID, slots: signalMonitorBaseSlots(), followOn: true, mcpToolIds };
}
