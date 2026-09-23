import type { JsonObject } from './runtime/contracts';

export const YORBY_PROVIDER_ID = 'anything-yorby-mcp';
export const ANYTHING_ENDPOINT = 'https://anything.notte.cc/mcp';
export const YORBY_FUNCTION_ID = '431dfc6b-5a91-409d-95b3-7d5e27b18598';
export const YORBY_TEAM_NAME = 'TraceGrid';
export const YORBY_SETUP_NOTE = 'Yorby function verification is pending. The supplied ID is not publicly listed; its schema, access and execution duration must be reviewed before enabling runs. Supply the actual TraceGrid team slug with each approved mission.';

// Proposed mission fields reflect the user's requested inputs. Exact provider
// names, types and platform casing still require authoritative verification.
// Public discovery confirmed only the generic run envelope; spec could not
// verify this function. No mission value or team slug is inferred or defaulted.
export const yorbyInputSchema: JsonObject = {
  type: 'object',
  properties: {
    function_id: { type: 'string', const: YORBY_FUNCTION_ID, description: 'Only the supplied Yorby Account Spy function is permitted.' },
    variables: {
      type: 'object',
      properties: {
        username: { type: 'string', minLength: 1, maxLength: 128, description: 'The specific creator username required by this mission; not a URL or search query.' },
        platform: { type: 'string', enum: ['tiktok', 'instagram'], description: 'The platform selected for this mission. Provider value casing remains subject to function-schema verification.' },
        tracked_video_count: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER, description: 'Explicit number of videos to track for this mission.' },
        refresh_interval_days: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER, description: 'Explicit tracking refresh interval for this mission. Creates or changes a schedule.' },
        team_slug: { type: 'string', minLength: 1, maxLength: 200, description: 'Verified slug of the TraceGrid team in Yorby. The display name TraceGrid is not proof of its slug.' },
      },
      required: ['username', 'platform', 'tracked_video_count', 'refresh_interval_days', 'team_slug'],
      additionalProperties: false,
    },
  },
  required: ['function_id', 'variables'],
  additionalProperties: false,
};
export function pendingYorbyTool() {
  return { remoteName: 'run', title: 'Yorby Account Spy · TikTok / Instagram tracking', inputSchema: yorbyInputSchema, effect: 'unknown' as const, approvedForHarmlessTest: false, available: false, source: 'declared-mcp-function' as const };
}
