/** The Abstract MCP Categories GRIDLOCK routes to. Tools join a category in the Mission Tool Map, never in code. */
export const abstractMcpCategories = [
  'GEOPOLITICAL_RISK', 'OPEN_WEB_INTEL', 'REALTIME_MONITORING', 'CORPORATE_REGISTRY', 'PEOPLE_SOURCING', 'POLICY_RESEARCH',
  'BOOKS_WIKI', 'FINANCIAL_MARKETS', 'CRIME_PUBLIC_SAFETY', 'INFORMATION_INTEGRITY', 'MEDIA_EXTRACTION', 'REFERENCE_HOLDINGS',
] as const;
export type AbstractMcpCategory = typeof abstractMcpCategories[number];

export function isAbstractMcpCategory(value: unknown): value is AbstractMcpCategory {
  return typeof value === 'string' && (abstractMcpCategories as readonly string[]).includes(value);
}

/** The owner's feature scope names and the intake form's feature ids they stand for. */
export const featureScopeIds = {
  FIRST_ALERT_FEED: 'signals',
  SOURCE_DISCOVERY: 'discovery',
  GEOSPATIAL_OPERATING_PICTURE: 'map',
  TEMPORAL_INTEGRITY: 'temporal',
  ATTRIBUTION_ASSESSMENT: 'attribution',
  VISUAL_EVIDENCE_REVIEW: 'visual',
  POLARIZATION_ASSESSMENT: 'polarization',
  PERSPECTIVE_ASSESSMENT: 'bias',
} as const;
export type FeatureScopeName = keyof typeof featureScopeIds;

/** Accepts either form ("FIRST_ALERT_FEED" or "signals") and returns the intake form's feature id. */
export function featureScopeId(value: string): string {
  const upper = value.trim().toUpperCase().replace(/[\s-]+/g, '_');
  return (featureScopeIds as Record<string, string>)[upper] ?? value.trim().toLowerCase();
}
