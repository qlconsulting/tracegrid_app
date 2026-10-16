import type { AbstractMcpCategory } from './gridlock/categories';

/*
 * System-embedded tools: work now executed by a system-embedded native API, so the Mission Tool Map does not offer these
 * tools to mission agents. GRIDLOCK still ROUTES to the need — the category remains a valid routing target — but the
 * system, not an agent, fulfils it, and agents enrich from every other medium (see docs/governance/agent-specialization
 * and the system-embedded API spec). This is distinct from the Contextual Intelligence Layer, which is the tailored
 * Teable base. This mirrors `providerAccountTool`: a small, explicit classifier the catalog build consults.
 *
 * Pure and import-light (only a type import, erased at build) so the classification is unit-testable on its own.
 */

/** The owner decided (2026-10-16) people sourcing is owned by the encoded LeadOcean path, so its tools leave the agent catalog.
 *  CORPORATE_REGISTRY is intentionally NOT embedded: official registries are the verification-grade medium agents enrich with. */
const SYSTEM_EMBEDDED_CATEGORIES: ReadonlySet<AbstractMcpCategory> = new Set<AbstractMcpCategory>(['PEOPLE_SOURCING']);

/** Social media is owned by the encoded Scrape Creators path. Social has no GRIDLOCK category, so it is excluded by
 *  provider id (the owner approved an explicit provider list over inventing a SOCIAL category). Extend as social
 *  providers are added; keep non-social providers out so general web/URL collection stays with the agents. */
const SYSTEM_EMBEDDED_PROVIDERS: ReadonlySet<string> = new Set<string>(['scrapecreators-mcp']);

export const SYSTEM_EMBEDDED_RULE = 'People sourcing (encoded via LeadOcean) and social-media lookups (encoded via Scrape Creators) are executed by the system, so their tools are not offered to mission agents. GRIDLOCK still routes to the need; the system fulfils it, agents enrich from other mediums, and no successfully covered medium is re-collected.';

/** Whether an Abstract MCP Category is owned by an encoded native API. */
export function systemEmbeddedCategory(category: string | undefined): boolean {
  return Boolean(category && SYSTEM_EMBEDDED_CATEGORIES.has(category as AbstractMcpCategory));
}

/** Whether a provider id is owned by an encoded native API. */
export function systemEmbeddedProviderId(providerId: string | undefined): boolean {
  return Boolean(providerId && SYSTEM_EMBEDDED_PROVIDERS.has(providerId));
}

/** A Mission Tool Map row's provider id: connection ids are `provider_<id>` and keys are `provider_<id>:<tool>` or `registry:<id>`. */
export function toolMapProviderId(row: { connectionId?: string; key?: string }): string | undefined {
  const fromConnection = row.connectionId?.startsWith('provider_') ? row.connectionId.slice('provider_'.length) : undefined;
  if (fromConnection) return fromConnection;
  const key = row.key ?? '';
  if (key.startsWith('registry:')) return key.slice('registry:'.length);
  if (key.startsWith('provider_')) return key.slice('provider_'.length).split(':')[0];
  return undefined;
}

/** Whether a Mission Tool Map row is system-embedded and must not reach the agent catalog. */
export function systemEmbeddedRow(row: { abstractCategory?: string; connectionId?: string; key?: string }): boolean {
  return systemEmbeddedCategory(row.abstractCategory) || systemEmbeddedProviderId(toolMapProviderId(row));
}
