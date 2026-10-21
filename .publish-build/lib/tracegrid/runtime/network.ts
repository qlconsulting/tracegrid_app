import { authenticatedMcpUrl, type McpQueryAuth } from './provider-query-auth';
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { Agent, fetch as undiciFetch, setGlobalDispatcher } from "undici";
import { RuntimeFailure } from "./contracts";
import { withApiCoordination } from './api-call';

// Loading undici v8 makes its HTTP/2 agent the dispatcher for Node's built-in fetch too, and those responses lose their
// content-encoding, so compressed bodies (Teable grant checks, AI calls) arrive undecoded. Node's own default is HTTP/1.1.
export const globalFetchDispatcher = new Agent({ allowH2: false });
setGlobalDispatcher(globalFetchDispatcher);

export function isPublicAddress(address: string): boolean {
  try {
    const parsed = ipaddr.process(address);
    return parsed.range() === "unicast";
  } catch { return false; }
}
export function authorizeDestination(input: string, allowedOrigins: readonly string[], permitQuery = false): URL {
  let url: URL;
  try { url = new URL(input); } catch { throw new RuntimeFailure("destination_blocked", "Enter a valid HTTPS destination.", 400); }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || url.username || url.password || url.hash || (!permitQuery && url.search) || !allowedOrigins.includes(url.origin) || (url.port && url.port !== "443")) throw new RuntimeFailure("destination_blocked", "The destination must be an approved HTTPS origin without embedded credentials, query tokens, or redirects.", 400);
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || (isIP(host) && !isPublicAddress(host))) throw new RuntimeFailure("destination_blocked", "Private and local network destinations are not allowed.", 400);
  if ([...url.searchParams.keys()].some(key => /token|secret|password|api.?key|authorization/i.test(key))) throw new RuntimeFailure("destination_blocked", "Credentials may not be sent in a URL.", 400);
  return url;
}

export type SafeTransport = { fetch: typeof globalThis.fetch; close: () => Promise<void> };
/** DNS answers are validated inside the actual connection lookup, closing DNS rebinding gaps. */
export function createSafeTransport(endpoint: string, allowedOrigins: readonly string[], headers: Record<string, string>, timeoutMs = 15000, options: { inspectRedirects?: boolean; springerApiKey?: string; mcpQueryAuth?: McpQueryAuth } = {}): SafeTransport {
  const destination = authorizeDestination(endpoint, allowedOrigins);
  if (options.mcpQueryAuth) authenticatedMcpUrl(destination, 'POST', options.mcpQueryAuth);
  if(options.springerApiKey!==undefined&&(destination.origin!=='https://api.springernature.com'||!options.springerApiKey.trim()||/[\r\n]/.test(options.springerApiKey)))throw new RuntimeFailure('destination_blocked','Query authentication is restricted to the reviewed scholarly provider.',400);
  const dispatcher = new Agent({
    connect: {
      lookup(hostname, options, callback) {
        if (hostname.toLowerCase() !== destination.hostname.replace(/^\[|\]$/g, "").toLowerCase()) return callback(new Error("Destination mismatch"), "", 4);
        lookup(hostname, { all: true, verbatim: true }).then(addresses => {
          if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) return callback(new Error("Private network destination blocked"), "", 4);
          if (options.all) callback(null, addresses);
          else callback(null, addresses[0].address, addresses[0].family);
        }).catch(() => callback(new Error("Destination resolution failed"), "", 4));
      },
    },
    connections: 2, pipelining: 0,
  });
  const guardedFetch: typeof globalThis.fetch = async (input, init) => {
    const requested = input instanceof Request ? input.url : String(input);
    const url = authorizeDestination(requested, allowedOrigins, true);
    if (url.origin !== destination.origin) throw new RuntimeFailure("destination_blocked", "Credential forwarding to another host is forbidden.", 400);
    const outgoing = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((value, key) => outgoing.set(key, value));
    // Credentials are attached only after the destination is checked; incoming caller cookies are never forwarded.
    outgoing.delete("cookie");
    outgoing.delete("authorization");
    for (const [key, value] of Object.entries(headers)) outgoing.set(key, value);
    const callerSignal = init?.signal ?? undefined;
    // Springer requires query authentication. Caller URLs still pass the blanket
    // credential-URL rejection above; only this server-owned value is injected.
    if(options.springerApiKey){
      if((init?.method??(input instanceof Request?input.method:'GET')).toUpperCase()!=='GET'||!['/meta/v2/json','/openaccess/json','/openaccess/jats'].includes(url.pathname))throw new RuntimeFailure('destination_blocked','This scholarly endpoint cannot receive the credential.',400);
      url.searchParams.set('api_key',options.springerApiKey);
    }
    const outgoingUrl = options.mcpQueryAuth ? authenticatedMcpUrl(url, (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase(), options.mcpQueryAuth) : url;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    // The request's own timer starts once its api_jobs record is written: recording time is TraceGrid's, not the provider's.
    // The caller's signal still bounds the whole request, recording included. A request that cannot be recorded is not sent.
    const response = await withApiCoordination(destination.hostname, `https-${method.toLowerCase()}`, () => {
      const signal = AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(callerSignal ? [callerSignal] : [])]);
      return undiciFetch(outgoingUrl, { ...init, headers: outgoing, dispatcher, redirect: "manual", signal } as Parameters<typeof undiciFetch>[1]);
    }, { signal: callerSignal ?? AbortSignal.timeout(timeoutMs + 60_000) });
    if (response.status >= 300 && response.status < 400 && !options.inspectRedirects) {
      await response.body?.cancel();
      throw new RuntimeFailure("destination_blocked", "Redirects are not supported. Configure the server's final authorized URL.");
    }
    let bytes = 0;
    const source = response.body as unknown as ReadableStream<Uint8Array> | null;
    const body = source?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > 2 * 1024 * 1024) { controller.error(new RuntimeFailure("unavailable", "The remote response exceeds the two-megabyte limit.")); return; }
      controller.enqueue(chunk);
    } }));
    return new Response(body, { status: response.status, statusText: response.statusText, headers: Object.fromEntries(response.headers) });
  };
  return { fetch: guardedFetch, close: () => dispatcher.destroy() };
}
