import type { RuntimeState, Completion } from '../runtime/persistence-types';
import type { Identity } from '../runtime/contracts';
import { providerAccountTool } from '../provider-account-tools';
import { gridCommands, gridMediaKind, gridUrl, type GridAsset, type GridArticle, type GridLibrary } from './contracts';

/** Only explicit source/media fields from owned mission evidence become Grid records. */
export function gridLibrary(state: RuntimeState, completions: Completion[], actor: Identity): GridLibrary {
  const owned = new Set((state.conductorRuns ?? []).filter(item => item.caller.subject === `tracegrid-user:${actor.subject}`).map(item => item.run.id));
  for (const mission of state.missions) if (mission.authorizedSubjects.includes(actor.subject)) owned.add(mission.id);
  const missions = state.missions.filter(item => owned.has(item.id)).map(item => ({ id: item.id, name: item.name }));
  const names = new Map(missions.map(item => [item.id, item.name]));
  const excluded = new Set(state.tools.filter(tool => providerAccountTool(tool)).map(item => item.id));
  const assets = new Map<string, GridAsset>(), articles = new Map<string, GridArticle>();
  const records = completions.filter(item => owned.has(item.invocation.missionId) && !item.invocation.administratorOnly).flatMap(item => item.evidence);
  const seen = new Set<string>();
  for (const record of records) {
    if (!owned.has(record.missionId) || excluded.has(record.toolId) || seen.has(record.id)) continue;
    seen.add(record.id);
    let count = 0;
    const context = { missionId: record.missionId, missionName: names.get(record.missionId) || 'Saved mission', collectedAt: record.collectedAt };
    function walk(value: unknown, depth = 0) {
      if (depth > 7 || count++ > 400 || assets.size + articles.size >= 1000) return;
      if (typeof value === 'string' && value.length < 300_000 && /^[\[{]/.test(value.trim())) { try { walk(JSON.parse(value), depth + 1); } catch {} return; }
      if (Array.isArray(value)) { value.slice(0, 100).forEach(item => walk(item, depth + 1)); return; }
      if (!value || typeof value !== 'object') return;
      const item = value as Record<string, unknown>;
      const text = (key: string, limit = 2000) => typeof item[key] === 'string' ? item[key].replace(/<[^>]*>/g, '').slice(0, limit) : '';
      const title = text('title', 250) || text('headline', 250) || text('name', 250);
      const url = gridUrl(item.sourceUrl) || gridUrl(item.url) || gridUrl(item.link);
      const mime = text('mediaType', 100) || text('mimeType', 100) || text('mime', 100);
      const addAsset = (link: string, kind: GridAsset['kind']) => {
        const key = `${record.missionId}:${kind}:${link}`;
        if (!assets.has(key)) assets.set(key, { ...context, id: key, kind, title: title || `${kind === 'image' ? 'Image' : kind === 'audio' ? 'Audio' : 'Video'} from ${context.missionName}`, url: link, sourceUrl: url || link, origin: 'mission', mime, transcript: text('transcript', 40000) || undefined });
      };
      const kind = url ? gridMediaKind(url, mime) : null;
      if (url && kind) addAsset(url, kind);
      for (const [key, kind] of [['imageUrl', 'image'], ['image_url', 'image'], ['image', 'image'], ['audioUrl', 'audio'], ['audio_url', 'audio'], ['videoUrl', 'video'], ['video_url', 'video'], ['mediaUrl', null]] as const) {
        const link = gridUrl(item[key]); if (link) { const inferred = kind || gridMediaKind(link, mime); if (inferred) addAsset(link, inferred); }
      }
      const properties = item.properties && typeof item.properties === 'object' ? item.properties as Record<string, unknown> : null;
      const imageSource = properties ? gridUrl(properties.url) : null;
      if (imageSource && (gridMediaKind(imageSource) === 'image' || typeof properties?.width === 'number')) addAsset(imageSource, 'image');
      const thumbnail = item.thumbnail && typeof item.thumbnail === 'object' ? item.thumbnail as Record<string, unknown> : null;
      const thumbnailUrl = thumbnail ? gridUrl(thumbnail.src) || gridUrl(thumbnail.url) : null;
      if (thumbnailUrl && !imageSource && !kind) addAsset(thumbnailUrl, 'image');
      if (url && title && !kind) {
        const key = `${record.missionId}:${url}`, summary = text('description') || text('summary') || text('snippet');
        const published = Date.parse(text('publishedAt', 100) || text('published_at', 100) || text('date', 100));
        if (!articles.has(key)) articles.set(key, { ...context, id: key, title, summary, url, outlet: new URL(url).hostname.replace(/^www\./, ''), publishedAt: Number.isFinite(published) ? new Date(published).toISOString() : null, commands: gridCommands(`${title} ${summary} ${text('country')} ${text('command')}`), origin: 'mission' });
      }
      for (const key of ['data', 'results', 'result', 'items', 'news', 'articles', 'images', 'videos', 'audio', 'media', 'content', 'web']) if (item[key] && typeof item[key] === 'object' || typeof item[key] === 'string' && /^[\[{]/.test(String(item[key]).trim())) walk(item[key], depth + 1);
    }
    walk(record.data);
  }
  return { assets: [...assets.values()].sort((a, b) => b.collectedAt.localeCompare(a.collectedAt)), articles: [...articles.values()].sort((a, b) => b.collectedAt.localeCompare(a.collectedAt)), missions };
}
