import type { Evidence } from '../runtime/contracts';

/** How many times the Conductor sends an agent back before it stops without recording a failure. */
export const SEARCH_AGAIN_LIMIT = 3;

export const SEARCH_AGAIN_DIRECTIVE = 'Another agent already provided this source. Search again until you find a new source. Report failure only when no credible source can be found. A repeated source is not a failure.';

export const NO_CREDIBLE_SOURCE = 'no-credible-source';

export const NO_FAILURE_NOTE = 'No failure was recorded because the search did not report that no credible source remains.';

export type SearchDecision = 'keep' | 'search-again' | 'no-credible-source';

/** Publisher, source id, or page URL. A missing identity is not a second source. */
export function sourceIdentity(item: Pick<Evidence, 'data' | 'governance'>): string | null {
  const identifier = item.governance?.sourceIdentifier?.trim();
  if (identifier) return `id:${identifier.toLowerCase()}`;
  const data = item.data;
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    for (const key of ['sourceUrl', 'url', 'resolvedUrl']) {
      const value = record[key];
      if (typeof value === 'string' && /^https?:\/\//i.test(value)) {
        try {
          const url = new URL(value);
          url.search = '';
          url.hash = '';
          return `url:${url.href.toLowerCase()}`;
        } catch { /* An unreadable URL is not a second source. */ }
      }
    }
  }
  const publisher = item.governance?.publisher?.trim();
  return publisher ? `publisher:${publisher.toLowerCase()}` : null;
}

/**
 * The result reports that no credible source remains: at its top level, or inside an MCP result's structured content or
 * JSON text. Kept here rather than read through the source handoff, which this module must not import (agent contracts
 * load this module, and the handoff reads them).
 */
export function reportsNoCredibleSource(data: unknown) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const record = data as Record<string, unknown>;
  const bodies: unknown[] = [record, record.structuredContent];
  for (const block of Array.isArray(record.content) ? record.content : []) {
    const text = block && typeof block === 'object' && (block as Record<string, unknown>).type === 'text' ? (block as Record<string, unknown>).text : undefined;
    if (typeof text === 'string' && /^\s*\{/.test(text)) { try { bodies.push(JSON.parse(text)); } catch { /* Not JSON. */ } }
  }
  const outcome = bodies.map(body => body && typeof body === 'object' ? (body as Record<string, unknown>).outcome : undefined).find(value => value !== undefined);
  return outcome === NO_CREDIBLE_SOURCE;
}

/** Another agent's source sends this agent back out. A different source is kept. Failure is only the explicit no-credible-source report. */
export function collectionSearchDecision(prior: readonly Evidence[], next: Evidence): SearchDecision {
  if (reportsNoCredibleSource(next.data)) return 'no-credible-source';
  const nextSource = sourceIdentity(next);
  const repeated = prior.some(item => {
    if (item.agentId === next.agentId || item.id === next.id) return false;
    const priorSource = sourceIdentity(item);
    if (nextSource && priorSource && nextSource === priorSource) return true;
    if (item.digest === next.digest && !(nextSource && priorSource && nextSource !== priorSource)) return true;
    return false;
  });
  return repeated ? 'search-again' : 'keep';
}

export function collectionSearchStep(attempts: number, decision: SearchDecision): 'search-again' | 'advance' {
  if (decision === 'search-again' && attempts < SEARCH_AGAIN_LIMIT) return 'search-again';
  return 'advance';
}
