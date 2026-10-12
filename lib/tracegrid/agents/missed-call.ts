import { RuntimeFailure } from '../runtime/contracts';

/**
 * Why a base call has no answer. `failed` is used only when the request is known not to have left TraceGrid, or when
 * the provider itself answered. `timeout` and `dropped` mean the request may have been sent without a confirmed answer.
 */
export type MissedReason = 'timeout' | 'refused' | 'failed' | 'dropped';

/** Thrown in place of a base request the step window no longer has room for. Nothing was sent, and it is not recorded. */
export class BaseWindowClosed extends Error {
  constructor() { super('The step window ended before this base call was sent.'); this.name = 'BaseWindowClosed'; }
}

// The connection never opened: name resolution, refusal, routing, connect timeout, or the TLS handshake.
const NOT_CONNECTED = /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|EADDRNOTAVAIL|UND_ERR_CONNECT_TIMEOUT|ERR_TLS_|ERR_SSL_|CERT_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_)/;
// The safe transport's own DNS check refused the destination before connecting (`runtime/network.ts`).
const LOOKUP_REFUSED = /^(Destination resolution failed|Private network destination blocked|Destination mismatch)$/;
// Refused before sending (no coordination slot, not recorded, blocked destination, invalid request), or answered by the provider.
const KNOWN_FAILURE = new Set(['task_busy', 'unavailable', 'destination_blocked', 'invalid_arguments', 'authentication_required', 'provider_error', 'mcp_error']);

export function missedReason(error: unknown): MissedReason {
  if (error instanceof RuntimeFailure) {
    if (error.code === 'timeout') return 'timeout';
    if (error.code === 'permission_denied') return 'refused';
    return KNOWN_FAILURE.has(error.code) ? 'failed' : 'dropped';
  }
  if (error instanceof Error && /abort|timeout/i.test(error.name)) return 'timeout';
  if (error instanceof TypeError) {
    const cause = (error as { cause?: { code?: unknown; message?: unknown } }).cause;
    if (typeof cause?.code === 'string' && NOT_CONNECTED.test(cause.code)) return 'failed';
    if (typeof cause?.message === 'string' && LOOKUP_REFUSED.test(cause.message)) return 'failed';
  }
  // Anything else may have happened after the request was sent.
  return 'dropped';
}

type Network = { fetch: typeof globalThis.fetch; close: () => Promise<void> };

/**
 * Bounds a base transport by the step window. A request is not started once the signal has fired, and a request in
 * flight is aborted with it, so base reads end before the step's closing saves.
 */
export function withinWindow<T extends Network>(network: T, signal?: AbortSignal): T {
  if (!signal) return network;
  const fetch: typeof globalThis.fetch = async (input, init) => {
    if (signal.aborted) throw new BaseWindowClosed();
    return network.fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, signal]) : signal });
  };
  return { ...network, fetch };
}
