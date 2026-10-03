/**
 * Teable's model catalog has no version or tier fields, so both come from the id:
 * aiGateway@openai/gpt-<version>[-<tier>]@teable. A higher version always wins. Within a version,
 * a tier ranks by the largest default size (lg, md, sm) Teable assigns it in any GPT version, and
 * tiers Teable assigns to no size rank last. Equal ranks keep catalog order.
 */
const OPENAI_GPT = /^aiGateway@openai\/gpt-(\d+(?:\.\d+)*)(?:-([a-z0-9][a-z0-9.-]*))?@teable$/i;
const SIZE_RANK = { lg: 3, md: 2, sm: 1 } as const;

type CatalogDefaults = { sm?: string; md?: string; lg?: string };

export function parseOpenAiGpt(id: string) {
  const match = OPENAI_GPT.exec(id);
  return match ? { version: match[1].split('.').map(Number), tier: (match[2] ?? '').toLowerCase() } : null;
}

function tierRanks(defaults?: CatalogDefaults) {
  const ranks = new Map<string, number>();
  for (const size of ['lg', 'md', 'sm'] as const) {
    const id = defaults?.[size];
    const parsed = typeof id === 'string' ? parseOpenAiGpt(id) : null;
    if (parsed && !ranks.has(parsed.tier)) ranks.set(parsed.tier, SIZE_RANK[size]);
  }
  return ranks;
}

function compareVersions(a: number[], b: number[]) {
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

/** The newest OpenAI GPT among Teable system models, or undefined so callers keep their default order. BYOK models are never eligible. */
export function latestOpenAiGpt<T extends { model?: unknown; isInstance?: unknown }>(models: readonly T[], defaults?: CatalogDefaults): (T & { model: string }) | undefined {
  const ranks = tierRanks(defaults);
  let best: { entry: T & { model: string }; version: number[]; rank: number } | undefined;
  for (const entry of models) {
    if (entry.isInstance !== true || typeof entry.model !== 'string') continue;
    const parsed = parseOpenAiGpt(entry.model);
    if (!parsed) continue;
    const rank = ranks.get(parsed.tier) ?? 0;
    if (!best || (compareVersions(parsed.version, best.version) || rank - best.rank) > 0) best = { entry: entry as T & { model: string }, version: parsed.version, rank };
  }
  return best?.entry;
}
