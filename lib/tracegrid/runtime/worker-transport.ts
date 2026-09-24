import { createPrivateKey, sign } from 'node:crypto';
import { providerDefinition, WORKER_PROTOCOL, WORKER_URL } from '../provider-catalog';
import { RuntimeFailure, type Connection } from './contracts';
import { createSafeTransport, type SafeTransport } from './network';
export function workerSignature(body: string, timestamp: string, key = process.env.TRACEGRID_WORKER_SIGNING_KEY) {
  if (!key) throw new RuntimeFailure('authentication_required', 'The worker signing key is not loaded. Refresh the managed Preview environment.', 503);
  try { return sign(null, Buffer.from(`${WORKER_PROTOCOL}\n${timestamp}\nPOST\n/api/tracegrid-tools\n${body}`), createPrivateKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'pkcs8' })).toString('base64url'); }
  catch { throw new RuntimeFailure('authentication_required', 'The worker signing key is unavailable.', 503); }
}
export function createWorkerTransport(connection: Connection, options: { network?: SafeTransport; signingKey?: string; operation?: 'request' | 'probe' } = {}): SafeTransport {
  const credential = connection.credential;
  if (credential.kind !== 'worker') throw new RuntimeFailure('authentication_required', 'This connection is not configured for the Netlify worker.', 401);
  const provider = providerDefinition(credential.provider);
  if (!provider?.credentialKey || provider.endpoint !== connection.endpoint || credential.audience !== connection.endpoint || credential.alias !== connection.id || provider.kind !== connection.kind) throw new RuntimeFailure('destination_blocked', 'The worker provider does not match the registered connection.', 400);
  const network = options.network ?? createSafeTransport(WORKER_URL, [new URL(WORKER_URL).origin], {}, 50000);
  return { close: network.close, fetch: async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== new URL(provider.endpoint).origin || url.username || url.password || url.hash) throw new RuntimeFailure('destination_blocked', 'This worker connection cannot change provider origin.', 400);
    const headers = new Headers(input instanceof Request ? input.headers : undefined); new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
    const forwarded: Record<string, string> = {};
    for (const key of ['accept', 'content-type', 'mcp-session-id', 'mcp-protocol-version', 'last-event-id']) { const value = headers.get(key); if (value) forwarded[key] = value; }
    if (init?.body !== undefined && typeof init.body !== 'string') throw new RuntimeFailure('invalid_arguments', 'Worker requests require a JSON text body.', 400);
    const teableCredential = provider.id === 'creator-insights-mcp' ? process.env.CREATOR_INSIGHTS_API_KEY : undefined;
    if (provider.id === 'creator-insights-mcp' && (!teableCredential || /[\r\n]/.test(teableCredential))) throw new RuntimeFailure('authentication_required', 'The Creator Insights key granted to TraceGrid is not loaded. Refresh the managed environment.', 503);
    const body = JSON.stringify({ protocol: WORKER_PROTOCOL, providerId: provider.id, operation: options.operation ?? 'request', method: init?.method ?? (input instanceof Request ? input.method : 'GET'), path: url.pathname + url.search, ...(init?.body !== undefined ? { body: init.body } : {}), headers: forwarded, ...(teableCredential ? { credential: teableCredential } : {}) });
    const timestamp = String(Date.now());
    const response = await network.fetch(WORKER_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-tracegrid-timestamp': timestamp, 'x-tracegrid-signature': workerSignature(body, timestamp, options.signingKey) }, body, signal: init?.signal });
    if (response.headers.get('x-tracegrid-worker') !== WORKER_PROTOCOL) { await response.body?.cancel(); throw new RuntimeFailure('not_configured', 'Deploy the prepared TraceGrid tools route to the strats-sight Netlify worker, then test this connection.', 409); }
    if (response.status === 503) { await response.body?.cancel(); throw new RuntimeFailure('authentication_required', 'The provider key is not available to the deployed Netlify worker. Check its Functions scope and redeploy.', 503); }
    return response;
  } };
}
