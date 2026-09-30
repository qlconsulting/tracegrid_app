import type { JsonObject, ToolDefinition } from './runtime/contracts';

export const PROVIDER_ACCOUNT_RULE = 'Provider account, credit, usage, billing, quota, credential and account-setting tools are reserved for verified administrators. User missions and agent workers cannot access them, even with a saved grant or task approval.';
type AccountTool = Pick<ToolDefinition, 'remoteName' | 'title'> & Partial<Pick<ToolDefinition, 'administratorOnly' | 'inputSchema' | 'api'>>;
const words = (value: string) => value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\-./:]+/g, ' ').replace(/\s+/g, ' ').toLowerCase().trim();
const PRIVATE_SOURCE_NAME = /^(?:get my portfolio|list web data feeds|get web data feed)$/;
const ACCOUNT_NAME = /\b(?:(?:get|check|read|manage|remaining|available|current|account|provider) credits?|credits? (?:balance|usage|history|limits?|info|transactions?|remaining|available)|billing|quotas?|subscription|api (?:keys?|tokens?)|access tokens?|refresh tokens?|account (?:balance|credits?|usage|info|information|details|profile|settings|status|limits?|plan|stats|analytics)|(?:current|remaining|available) (?:balance|tokens?|credits?)|(?:get|check|read|list|account|provider|api|workspace) usage|usage (?:stats|statistics|analytics|history|limits)|workspaces? (?:list|members|settings|context|credits|storage)|session stats|transaction history)\b/;
const IDENTITY_NAME = /^(?:(?:get|list|read|check|fetch|manage|show|my|current) )*(?:me|whoami|who am i|credits?|usage|accounts?|account|balance|balances|profile|user info|user profile|workspaces?|workspace settings|settings|permissions|credentials|invoices|payment methods|plans?|limits|rate limits|analytics|identity)$/;
// Cost mentions ("search consumes credits") do not make source collection an account tool.
const ACCOUNT_DESCRIPTION = /\b(?:check|read|retrieve|view|return|get|manage|show|list)s?\b.{0,60}\b(?:credit balance|remaining credits|account balance|billing (?:history|details|information)|usage (?:statistics|stats)|account (?:settings|details|profile|information)|api quota|api keys?|access tokens?)\b|\b(?:your|this|the provider'?s?) (?:account|workspace)\b.{0,35}\b(?:balance|billing|quota|usage|settings|permissions|subscription|plan|profile|details|information|metrics|analytics|limits|statistics)\b/i;

function accountSelector(schema: unknown, depth = 0): boolean {
  if (!schema || typeof schema !== 'object' || depth > 16) return false;
  if (Array.isArray(schema)) return schema.some(item => accountSelector(item, depth + 1));
  for (const [key, value] of Object.entries(schema)) {
    if (['action','operation','method','resource','tool','tool_name'].includes(key) && value && typeof value === 'object') {
      const selector = value as JsonObject;
      const values = [...(Array.isArray(selector.enum) ? selector.enum : []), ...(typeof selector.const === 'string' ? [selector.const] : [])];
      if (values.some(item => typeof item === 'string' && (ACCOUNT_NAME.test(words(item)) || IDENTITY_NAME.test(words(item))))) return true;
    }
    if (accountSelector(value, depth + 1)) return true;
  }
  return false;
}

/** Applied to every provider and custom MCP, including legacy tools without the stored classification. */
export function providerAccountTool(tool: AccountTool, description = ''): boolean {
  if (tool.administratorOnly) return true;
  const name = words(tool.remoteName), title = words(tool.title);
  return PRIVATE_SOURCE_NAME.test(name) || ACCOUNT_NAME.test(name) || IDENTITY_NAME.test(name) || ACCOUNT_NAME.test(title) || IDENTITY_NAME.test(title)
    || ACCOUNT_DESCRIPTION.test(description.replace(/\s+/g, ' ')) || accountSelector(tool.inputSchema)
    || Boolean(tool.api && /\/(?:me|accounts?|usage|credits|billing|quota|settings)(?:\/|$)/i.test(tool.api.path));
}
