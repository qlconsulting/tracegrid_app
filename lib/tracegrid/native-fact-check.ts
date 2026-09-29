/**
 * Google Fact Check claims search, adapted from qlconsulting/tracegrid_app
 * at 0f30000a07599aaac1e42b04ce07bc05c0fd8e91.
 *
 * Credentials are resolved server-side only after the app grant is verified.
 * The direct transport pins Google's origin and path and sends X-Goog-Api-Key.
 * Keys must never enter tool arguments, URLs, client payloads or mission records.
 */
import type { ApiTool } from './provider-catalog';
import type { JsonObject } from './runtime/contracts';

export const NATIVE_FACT_CHECK = {
  providerId: 'google-fact-check-api',
  toolId: 'tool_native_gfactcheck_09282026_info_integrity',
  remoteName: 'fact_check:search_claims',
  title: 'Google Fact Check API (Native)',
} as const;

/** An explicit administrator connection check makes one bounded claim search. */
export const NATIVE_FACT_CHECK_PROBE: JsonObject = { query: 'fact check' };
const text = (minLength: number, maxLength: number): JsonObject => ({ type: 'string', minLength, maxLength });

export function nativeFactCheckTools(): ApiTool[] {
  return [{
    id: NATIVE_FACT_CHECK.toolId,
    remoteName: NATIVE_FACT_CHECK.remoteName,
    title: NATIVE_FACT_CHECK.title,
    effect: 'read',
    approvedForHarmlessTest: false,
    inputSchema: {
      type: 'object',
      properties: {
        query: text(1, 2000),
        reviewPublisher: text(3, 253),
        maxAgeDays: { type: 'integer', minimum: 1, maximum: 36500 },
        languageCode: text(2, 35),
      },
      anyOf: [{ required: ['query'] }, { required: ['reviewPublisher'] }],
      additionalProperties: false,
    },
    api: {
      method: 'GET', path: '/v1alpha1/claims:search',
      queryKeys: ['query', 'reviewPublisher', 'maxAgeDays', 'languageCode'],
      queryNames: { reviewPublisher: 'reviewPublisherSiteFilter' },
      sendJsonBody: false,
    },
  }];
}
