import { featureIds, type StoredRun } from '../conductor/contracts';
import type { RuntimeState } from '../runtime/persistence-types';
import type { SourceId } from '../source-governance';
import type { IntakeState, WorkspaceMission } from './gateway';

// A selected source category is a narrower collection focus. General web and intelligence sources add none.
const SOURCE_FOCUS: Partial<Record<SourceId, string>> = {
  'us-media': 'News', 'foreign-media': 'News', 'us-local': 'News', 'foreign-local': 'News', 'media-journals': 'News',
  'think-tanks': 'Academic', academic: 'Academic', 'us-government': 'Government', 'foreign-government': 'Government',
};
const SOCIAL: readonly SourceId[] = ['facebook', 'instagram', 'x', 'threads', 'bluesky', 'tiktok', 'youtube', 'linkedin', 'reddit', 'snapchat', 'pinterest', 'discord', 'telegram', 'whatsapp', 'signal', 'twitch', 'mastodon', 'wechat', 'weibo', 'vk', 'line'];

/** GRIDLOCK's intake for a mission: its wording, the analytical features switched on and its collection focus. */
export function missionIntake(record: Pick<StoredRun, 'input' | 'mission'>): IntakeState {
  const request = record.input.missionRequest;
  const scope = request.searchScope;
  const text = [request.objective, request.text, request.expectedDeliverable?.specifics, ...(scope?.keywords ?? []), ...(scope?.targets ?? []).map(target => target.value)]
    .filter((value): value is string => typeof value === 'string' && Boolean(value.trim())).join('\n');
  const selected = scope?.mode === 'selected' ? scope.sources : [];
  const focus = new Set<string>(record.mission?.focus ?? []);
  for (const source of selected) {
    const implied = SOCIAL.includes(source) ? 'Social Media' : SOURCE_FOCUS[source];
    if (implied) focus.add(implied);
  }
  return { raw_text_prompt: text, ui_feature_scopes: featureIds.filter(id => record.input.features[id]), ui_collection_focus: [...focus], ...(selected.length ? { ui_source_scope: [...selected] } : {}) };
}

/** The caller's last three missions in this workspace, started before this one and newest first. */
export function workspaceHistory(state: Pick<RuntimeState, 'conductorRuns'>, record: Pick<StoredRun, 'caller' | 'run'>, depth = 3): WorkspaceMission[] {
  const started = Date.parse(record.run.createdAt);
  return (state.conductorRuns ?? [])
    .filter(other => other.run.id !== record.run.id && other.caller.subject === record.caller.subject && Date.parse(other.run.createdAt) < started)
    .sort((left, right) => Date.parse(right.run.createdAt) - Date.parse(left.run.createdAt) || left.run.id.localeCompare(right.run.id))
    .slice(0, depth)
    .map(other => missionIntake(other));
}
