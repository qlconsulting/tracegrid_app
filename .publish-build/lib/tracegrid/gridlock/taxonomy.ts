import taxonomy from './tool-taxonomy.json';
import { registryServer } from '../mcp-registry';
import { abstractMcpCategories, isAbstractMcpCategory, type AbstractMcpCategory } from './categories';

type Taxonomy = {
  toolKeys: Record<string, string[]>; servers: Record<string, string[]>; clusters: Record<string, string>;
  keywords: Record<string, string[]>; default: string;
};
const TAXONOMY = taxonomy as unknown as Taxonomy;

/** What the Mission Tool Map knows about a row. */
export type CategorySubject = { key: string; providerId?: string; provider?: string; name?: string; capability?: string };
export type CategoryRule = 'tool key' | 'server' | 'registry cluster' | 'keywords' | 'default';

/**
 * Map keys are `provider_<server>:<tool>` for connected tools and `registry:<server>` for servers not connected yet.
 * TraceGrid's native tools use `native:<tool>` and are categorized by their tool key.
 */
export function serverIdFromKey(key: string): string | undefined {
  if (key.startsWith('registry:')) return key.slice('registry:'.length);
  if (key.startsWith('provider_')) return key.slice('provider_'.length).split(':')[0] || undefined;
  return undefined;
}

function keyMatches(key: string, pattern: string): boolean {
  return pattern.endsWith('*') ? key.startsWith(pattern.slice(0, -1)) : key === pattern;
}

function mentions(text: string, word: string): boolean {
  return new RegExp(`(?<![a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text);
}

/** The Abstract MCP Category for a Mission Tool Map row, and the migration rule that decided it. */
export function abstractCategoryFor(subject: CategorySubject): { category: AbstractMcpCategory; rule: CategoryRule } {
  for (const [category, patterns] of Object.entries(TAXONOMY.toolKeys)) {
    if (isAbstractMcpCategory(category) && patterns.some(pattern => keyMatches(subject.key, pattern))) return { category, rule: 'tool key' };
  }
  const server = subject.providerId || serverIdFromKey(subject.key);
  if (server) {
    for (const [category, servers] of Object.entries(TAXONOMY.servers)) {
      if (isAbstractMcpCategory(category) && servers.includes(server)) return { category, rule: 'server' };
    }
    const clustered = TAXONOMY.clusters[registryServer(server)?.domain ?? ''];
    if (isAbstractMcpCategory(clustered)) return { category: clustered, rule: 'registry cluster' };
  }
  const text = [subject.provider, subject.name, subject.capability].filter(Boolean).join(' ');
  let best: AbstractMcpCategory | undefined;
  let hits = 0;
  for (const category of abstractMcpCategories) {
    const found = (TAXONOMY.keywords[category] ?? []).filter(word => mentions(text, word)).length;
    if (found > hits) { best = category; hits = found; }
  }
  if (best) return { category: best, rule: 'keywords' };
  return { category: isAbstractMcpCategory(TAXONOMY.default) ? TAXONOMY.default : 'OPEN_WEB_INTEL', rule: 'default' };
}
