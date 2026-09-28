/**
 * @file native-fact-check.ts
 * @module lib/tracegrid/native-fact-check
 *
 * @security COGNITIVE LAYER & PARAMETER BOUNDARY POLICY
 *
 * 1. KEY RETRIEVAL DOMAIN:
 *    The `GOOGLE_FACT_CHECK_TOOLS_KEY` variable MUST be loaded strictly via safe
 *    server-side environment injection (e.g., process.env.GOOGLE_FACT_CHECK_TOOLS_KEY).
 *
 * 2. PARAMETER CONTAINMENT:
 *    Do NOT expose the API key string inside any exposed agent execution parameter,
 *    client-side payload, tool configuration argument, or validation schema descriptor.
 *
 * 3. JOURNAL SECURITY (ANTI-LEAK GUARD):
 *    The key token MUST be processed exclusively inside private network transport headers
 *    (e.g., 'X-Goog-Api-Key'). Passing the token within user-facing text logs, tool-call
 *    arguments, or the immutable TraceGrid Mission Journal is an immediate compliance
 *    failure and violates the Workspace Containment Directive.
 *
 * @example
 * // Correct Header Implementation Pattern:
 * const key = process.env.GOOGLE_FACT_CHECK_TOOLS_KEY;
 * if (!key) throw new Error("GOOGLE_FACT_CHECK_TOOLS_KEY is not available in this server runtime.");
 * const url = new URL("https://factchecktools.googleapis.com/v1alpha1/claims:search");
 * url.searchParams.set("query", query);
 * const response = await fetch(url, {
 *   headers: {
 *     "X-Goog-Api-Key": key,
 *     "Accept": "application/json"
 *   }
 * });
 * // In TraceGrid these steps are TeableCredentialVault.resolve, which reads the key only after confirming this app's
 * // Teable grant, and the direct-provider transport, which pins this origin and path before it attaches the header.
 */
import type { ApiTool } from './provider-catalog';
import type { JsonObject } from './runtime/contracts';

/** The native claim search and the Mission Tool Map row it declares. */
export const NATIVE_FACT_CHECK = {
  providerId: 'google-fact-check-api',
  key: 'native:google_fact_check',
  toolId: 'tool_native_gfactcheck_09282026_info_integrity',
  remoteName: 'fact_check:search_claims',
  title: 'Google Fact Check API (Native)',
  provider: 'native_platform',
  capability: 'Programmatically queries global cross-referenced verification items and truth verdicts using the Google Fact Check Explorer ecosystem.',
} as const;

/** TraceGrid's native tools. Each keeps one static Mission Tool Map row under its `native:` key, connected or not. */
export const NATIVE_MAP_TOOLS = [NATIVE_FACT_CHECK] as const;
export type NativeMapTool = typeof NATIVE_MAP_TOOLS[number];

export function nativeMapTool(providerId: string | undefined, remoteName: string): boolean {
  return NATIVE_MAP_TOOLS.some(tool => tool.providerId === providerId && tool.remoteName === remoteName);
}

/** claims:search needs a query, so the connection check is one free search with these fixed, valid arguments. */
export const NATIVE_FACT_CHECK_PROBE: JsonObject = { query: 'fact check' };

const text = (minLength: number, maxLength: number): JsonObject => ({ type: 'string', minLength, maxLength });

export function nativeFactCheckTools(): ApiTool[] {
  return [{
    id: NATIVE_FACT_CHECK.toolId, remoteName: NATIVE_FACT_CHECK.remoteName, title: NATIVE_FACT_CHECK.title, effect: 'read', approvedForHarmlessTest: false,
    inputSchema: {
      type: 'object',
      properties: { query: text(1, 2000), reviewPublisher: text(3, 253), maxAgeDays: { type: 'integer', minimum: 1, maximum: 36500 }, languageCode: text(2, 35) },
      anyOf: [{ required: ['query'] }, { required: ['reviewPublisher'] }],
      additionalProperties: false,
    },
    // Google's pageToken cannot be offered: the safe transport refuses any query parameter whose name looks like a credential.
    api: { method: 'GET', path: '/v1alpha1/claims:search', queryKeys: ['query', 'reviewPublisher', 'maxAgeDays', 'languageCode'], queryNames: { reviewPublisher: 'reviewPublisherSiteFilter' }, sendJsonBody: false },
  }];
}
