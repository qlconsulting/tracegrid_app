import { createHash } from 'node:crypto';
import type { IntelligenceDictionary } from './dictionary-types';

/** A stable reference for the browser. The internal tool id stays on the server. */
export function publicToolRef(toolId: string) {
  return createHash('sha256').update(`tracegrid-tool\0${toolId}`).digest('hex').slice(0, 12);
}

export type DashboardReference = { toolId: string; country: string; alert: string };
export type ResolvedReference = DashboardReference & { toolName: string; countryName: string };

type Invertible = { refs?: DashboardReference[] };

let cache: { snapshot: object; dictionary: IntelligenceDictionary; result: object } | undefined;

/** Joins journal references to the session dictionary. The same pair returns the same object. */
export function invertSnapshot<T extends Invertible>(snapshot: T, dictionary: IntelligenceDictionary | null): T & { intelligence?: { references: ResolvedReference[] } } {
  if (!dictionary || !snapshot.refs?.length) return snapshot;
  if (cache && cache.snapshot === snapshot && cache.dictionary === dictionary) return cache.result as T & { intelligence: { references: ResolvedReference[] } };
  const tools = new Map(dictionary.tools.map(tool => [tool.toolId, tool.name]));
  const countries = new Map(dictionary.countries.map(country => [country.name.toLowerCase(), country.name]));
  const references = snapshot.refs.map(reference => ({
    ...reference,
    toolName: tools.get(reference.toolId) ?? reference.toolId,
    countryName: countries.get(reference.country.toLowerCase()) ?? reference.country,
  }));
  const result = { ...snapshot, intelligence: { references } };
  cache = { snapshot, dictionary, result };
  return result;
}

export function resetInversionForTests() {
  cache = undefined;
}
