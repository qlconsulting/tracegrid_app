import type { Connection } from './runtime/contracts';

/** Reviewed from the provider's public server card and actual MCP tools/list. */
export const BLITZREELS_MEDIA_READS = [
  'content_performance_list', 'projects_list', 'projects_get', 'projects_inspect',
  'media_list', 'media_transcript_get', 'media_assets_get', 'media_assets_preview',
  'clips_candidates_list', 'clips_presets_list', 'clips_get', 'clips_status_get', 'clips_list', 'clips_inspect',
  'captions_themes_list', 'captions_words_list', 'exports_list', 'exports_caption_track_get',
  'generation_jobs_get', 'editor_snapshot_get', 'video_storyboard_get', 'recording_sets_list', 'recording_sets_get',
] as const;
export const BLITZREELS_ACCOUNT_PROBE = 'workspaces_list';
export const BLITZREELS_TOOLS: readonly string[] = [...BLITZREELS_MEDIA_READS, BLITZREELS_ACCOUNT_PROBE];
export const BLITZREELS_PROBE_ARGUMENTS = { limit: 1, offset: 0 };

/** Both documented hosts name the same OAuth-protected resource. No redirects or token forwarding are needed. */
export function blitzReelsConnection(connection: Pick<Connection, 'providerId' | 'endpoint'>): boolean {
  return connection.providerId === 'blitzreels-mcp' || ['https://blitzreels.com/api/mcp', 'https://www.blitzreels.com/api/mcp'].includes(connection.endpoint);
}
export function mcpCatalogProvider(connection: Pick<Connection, 'providerId' | 'endpoint'>): string | undefined {
  return blitzReelsConnection(connection) ? 'blitzreels-mcp' : connection.providerId;
}
