import { BRIGHT_DATA_GROUPS } from '../business-provider-contracts';
import { RuntimeFailure } from './contracts';

export type McpQueryAuth = { provider: 'brightdata-mcp' | 'connectsafely-mcp'; key: string };

/** Called only after ordinary URL/DNS policy checks. The saved URL and SDK never contain a key. */
export function authenticatedMcpUrl(input: URL, method: string, auth: McpQueryAuth): URL {
  const endpoint = auth.provider === 'brightdata-mcp' ? 'https://mcp.brightdata.com/mcp' : auth.provider === 'connectsafely-mcp' ? 'https://mcp.connectsafely.ai/' : '';
  if (!endpoint || input.href !== endpoint || !['GET', 'POST', 'DELETE'].includes(method) || !auth.key.trim() || /[\r\n]/.test(auth.key)) {
    throw new RuntimeFailure('destination_blocked', 'Query authentication is limited to the reviewed MCP endpoint and protocol methods.', 400);
  }
  const outgoing = new URL(input);
  outgoing.searchParams.set(auth.provider === 'brightdata-mcp' ? 'token' : 'apiKey', auth.key);
  if (auth.provider === 'brightdata-mcp') outgoing.searchParams.set('groups', BRIGHT_DATA_GROUPS);
  return outgoing;
}
