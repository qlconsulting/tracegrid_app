import { RuntimeFailure } from '../runtime/contracts';

/** Hosted CreatorLookup MCP. The npx client is not spawned. */
export const CREATORLOOKUP_PROVIDER_ID = 'creatorlookup-mcp';
export const CREATORLOOKUP_ENDPOINT = 'https://creatorlookup.com/mcp';
export const CREATORLOOKUP_CLIENT_COMMAND = 'npx -y @creatorlookup/mcp';
export const CREATORLOOKUP_ENV = 'CREATORLOOKUP_API_KEY';
export const CREATORLOOKUP_AGENT = 'a5' as const;
export const CREATORLOOKUP_TOOL = 'search_creators';
export const CREATORLOOKUP_OFF_BASE = ['run_export', 'list_search_history', 'get_history_data', 'get_credit_balance'] as const;
export const CREATORLOOKUP_BLOCKED_ARGUMENTS = ['api_key', 'apiKey', 'token', 'authorization', 'CREATORLOOKUP_API_KEY'] as const;

export function prepareCreatorLookupCall(input: { agentId: string; name?: string; arguments?: Record<string, unknown> }) {
  if (input.agentId !== CREATORLOOKUP_AGENT) throw new RuntimeFailure('permission_denied', 'CreatorLookup search is for Entity Discovery.', 403);
  const name = input.name ?? CREATORLOOKUP_TOOL;
  if ((CREATORLOOKUP_OFF_BASE as readonly string[]).includes(name) || name !== CREATORLOOKUP_TOOL) {
    throw new RuntimeFailure('tool_unavailable', 'CreatorLookup base calls are search_creators only.', 409);
  }
  if (!input.arguments || typeof input.arguments !== 'object' || Array.isArray(input.arguments)) {
    throw new RuntimeFailure('invalid_arguments', 'search_creators takes one arguments object.', 400);
  }
  if (CREATORLOOKUP_BLOCKED_ARGUMENTS.some(key => Object.hasOwn(input.arguments!, key))) {
    throw new RuntimeFailure('invalid_arguments', 'CreatorLookup arguments cannot carry the API key.', 400);
  }
  return {
    providerId: CREATORLOOKUP_PROVIDER_ID,
    method: 'tools/call' as const,
    params: { name: CREATORLOOKUP_TOOL, arguments: { ...input.arguments } },
  };
}

export async function callCreatorLookupTool(
  input: Parameters<typeof prepareCreatorLookupCall>[0],
  client: { callTool: (call: { name: string; arguments: Record<string, unknown> }) => Promise<unknown> },
) {
  const call = prepareCreatorLookupCall(input);
  const result = await client.callTool({ name: call.params.name, arguments: call.params.arguments });
  return { call, result };
}
