import { createHash } from 'node:crypto';
import type { IntelligenceDictionary } from './dictionary-types';

/** A stable reference for the browser. The internal tool id stays on the server. */
export function publicToolRef(toolId: string) {
  return createHash('sha256').update(`tracegrid-tool\0${toolId}`).digest('hex').slice(0, 12);
}

export type DashboardReference = { toolId: string; country: string; alert: string };
export type ResolvedReference = DashboardReference & { toolName: string; countryName: string };

type Invertible = { refs?: DashboardReference[] };
type HashMaps = { tools: Record<string, string>; countries: Record<string, string> };

let cache: { snapshot: object; dictionary: IntelligenceDictionary; result: object } | undefined;
const indexes = new WeakMap<IntelligenceDictionary, HashMaps>();

/** One plain object per dictionary. A tool id or country code is a direct property read. */
export function intelligenceHashMaps(dictionary: IntelligenceDictionary): HashMaps {
  const existing = indexes.get(dictionary);
  if (existing) return existing;
  const tools: Record<string, string> = Object.create(null);
  const countries: Record<string, string> = Object.create(null);
  for (const tool of dictionary.tools) tools[tool.toolId] = tool.name;
  for (const country of dictionary.countries) countries[country.name.toLowerCase()] = country.name;
  const built = { tools, countries };
  indexes.set(dictionary, built);
  return built;
}

/** Joins journal references to the session dictionary. The same pair returns the same object. */
export function invertSnapshot<T extends Invertible>(snapshot: T, dictionary: IntelligenceDictionary | null): T & { intelligence?: { references: ResolvedReference[] } } {
  if (!dictionary || !snapshot.refs?.length) return snapshot;
  if (cache && cache.snapshot === snapshot && cache.dictionary === dictionary) return cache.result as T & { intelligence: { references: ResolvedReference[] } };
  const maps = intelligenceHashMaps(dictionary);
  const references = snapshot.refs.map(reference => ({
    ...reference,
    toolName: maps.tools[reference.toolId] ?? reference.toolId,
    countryName: maps.countries[reference.country.toLowerCase()] ?? reference.country,
  }));
  const result = { ...snapshot, intelligence: { references } };
  cache = { snapshot, dictionary, result };
  return result;
}

export function resetInversionForTests() {
  cache = undefined;
}
