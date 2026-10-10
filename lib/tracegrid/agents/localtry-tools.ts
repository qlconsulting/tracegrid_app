import { RuntimeFailure, type JsonObject } from '../runtime/contracts';

/** Existing OAuth MCP server. One tool. No API key and no REST client. */
export const LOCALTRY_PROVIDER_ID = 'localtry-mcp';
export const LOCALTRY_AGENTS = ['a5', 'a7'] as const;
export const LOCALTRY_TOOL = 'run_social_research';
export const LOCALTRY_PLATFORMS = ['web', 'instagram', 'facebook', 'tiktok', 'youtube', 'reddit', 'linkedin', 'pinterest', 'bluesky', 'x'] as const;
export const LOCALTRY_BLOCKED = ['create_or_update_crm_record', 'create_workflow_agent', 'request_workspace_customization', 'restore_workspace_version', 'run_workflow', 'run_localtry_command', 'search_crm'] as const;

export function localtryInputSchema(): JsonObject {
  return {
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 2, maxLength: 500 },
      platform: { type: 'string', enum: [...LOCALTRY_PLATFORMS] },
    },
    required: ['query'],
    additionalProperties: false,
  };
}

export function prepareLocalTryCall(input: { agentId: 'a5' | 'a7'; name?: string; query?: string; platform?: string; approved?: boolean }) {
  if (!LOCALTRY_AGENTS.includes(input.agentId)) throw new RuntimeFailure('permission_denied', 'LocalTry base research is for Entity Discovery and Entity Research.', 403);
  if (input.name && input.name !== LOCALTRY_TOOL) {
    if ((LOCALTRY_BLOCKED as readonly string[]).includes(input.name)) throw new RuntimeFailure('tool_unavailable', 'The LocalTry CRM catalog is not registered.', 409);
    throw new RuntimeFailure('tool_unavailable', `${input.name} is not the pre-registered LocalTry tool.`, 409);
  }
  const query = (input.query ?? '').trim();
  if (query.length < 2 || query.length > 500) throw new RuntimeFailure('invalid_arguments', 'LocalTry query is 2 to 500 characters.', 400);
  const platform = input.platform ?? 'web';
  if (!(LOCALTRY_PLATFORMS as readonly string[]).includes(platform)) throw new RuntimeFailure('invalid_arguments', 'LocalTry takes one named platform.', 400);
  if (input.approved !== true) throw new RuntimeFailure('approval_required', 'LocalTry saves the search and needs an approved task.', 403);
  return { providerId: LOCALTRY_PROVIDER_ID, method: 'tools/call' as const, params: { name: LOCALTRY_TOOL, arguments: { query, platform } } };
}

export async function callLocalTryTool(input: Parameters<typeof prepareLocalTryCall>[0], client: { callTool: (call: { name: string; arguments: Record<string, unknown> }) => Promise<unknown> }) {
  const call = prepareLocalTryCall(input);
  const result = await client.callTool({ name: call.params.name, arguments: call.params.arguments });
  return { call, result };
}
