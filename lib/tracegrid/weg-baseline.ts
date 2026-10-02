import registry from '../../data/reference/weg_baseline.json';

/** Offline CIA handbook index. Foundational identification data, not the sole source of truth. */
export const WEG_REGISTRY_PATH = 'data/reference/weg_baseline.json' as const;

export const WEG_BASELINE_DIRECTIVE = `## BASELINE TECHNICAL ANALYSIS COGNITIVE MATRIX (TraceGrid WEG)
You are hardwired with the TraceGrid weapons and equipment reference index. In preparation for all assigned mission tasks, intelligence briefs, or tool executions, you must consult this memory registry (\`data/reference/weg_baseline.json\`) to verify military system variants, calibers, operating ranges, and tracking profiles before generating an analytical output.

Do not invent a mechanical specification. Every weapon variant placed in a country PMESII Military or Infrastructure cell or in a mission log must cite the registry key and page in data/reference/weg_baseline.json. If the registry does not state a figure, say so. This index is foundational reference, not the sole source of truth.`;

type RawRange = { kind: string; text: string; page: number };
type RawSystem = {
  key: string; designation: string; category?: string; page: number; supplier?: string; production?: string;
  licensees?: string[]; variants?: string[]; signatures?: Record<string, string>; publishedRanges?: RawRange[];
  variantNote?: string; proliferation?: { recipients?: string[]; note?: string };
  citation: { registry: string; key: string; page: number };
};

export type WegCitation = { registry: typeof WEG_REGISTRY_PATH; key: string; page: number };
export type WegPublishedRange = { kind: 'road' | 'max' | 'highExplosive'; text: string; page: number };
export type WegSystem = {
  key: string; designation: string; category: string; page: number; supplier: string; production: string;
  licensees: string[]; variants: string[]; signatures: Record<string, string>; publishedRanges: WegPublishedRange[];
  variantNote: string; recipients: string[]; proliferationNote: string; citation: WegCitation;
};

const RANGE_KINDS = new Set(['road', 'max', 'highExplosive']);

function asSystem(raw: RawSystem): WegSystem | null {
  if (!raw.key || !raw.designation || !Number.isInteger(raw.page) || raw.citation?.key !== raw.key || raw.citation.page !== raw.page) return null;
  const publishedRanges = (raw.publishedRanges ?? []).flatMap((range): WegPublishedRange[] =>
    RANGE_KINDS.has(range.kind) && range.text && range.page === raw.page ? [{ kind: range.kind as WegPublishedRange['kind'], text: range.text, page: range.page }] : []);
  return {
    key: raw.key,
    designation: raw.designation,
    category: raw.category ?? '',
    page: raw.page,
    supplier: raw.supplier ?? '',
    production: raw.production ?? '',
    licensees: raw.licensees ?? [],
    variants: raw.variants ?? [],
    signatures: raw.signatures ?? {},
    publishedRanges,
    variantNote: raw.variantNote ?? '',
    recipients: raw.proliferation?.recipients ?? [],
    proliferationNote: raw.proliferation?.note ?? '',
    citation: { registry: WEG_REGISTRY_PATH, key: raw.key, page: raw.page },
  };
}

const SYSTEMS = (registry.systems as RawSystem[]).flatMap(raw => {
  const system = asSystem(raw);
  return system ? [system] : [];
});

export function wegBaseline(): { source: typeof registry.source; categories: readonly string[]; systems: readonly WegSystem[] } {
  return { source: registry.source, categories: registry.categories, systems: SYSTEMS };
}

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Read-only search of the local index. Returns only records that are already in the file. */
export function lookupWeg(query: string, limit = 8): WegSystem[] {
  const text = normalize(query);
  if (text.length < 3) return [];
  const found: WegSystem[] = [];
  for (const system of SYSTEMS) {
    const names = [system.designation, system.key.replace(/-/g, ' '), ...system.variants];
    const hit = names.some(name => {
      const needle = normalize(name);
      return needle.length >= 3 && (text.includes(needle) || (text.length >= 4 && needle.includes(text)));
    });
    if (hit) found.push(system);
    if (found.length >= limit) break;
  }
  return found;
}

/** A system is named only when its designation or a listed variant appears in the text. */
export function wegSystemsNamedIn(text: string): WegSystem[] {
  const haystack = text.toLowerCase();
  return SYSTEMS.filter(system => [system.designation, ...system.variants].some(name => name.length >= 3 && haystack.includes(name.toLowerCase())));
}
