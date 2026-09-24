import 'server-only';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { authorizeDestination, createSafeTransport, isPublicAddress, type SafeTransport } from '../runtime/network';
import { RuntimeFailure } from '../runtime/contracts';
import { deadline } from '../runtime/sanitize';

export function publicSourceUrl(value: string): URL {
  if (typeof value !== 'string' || value.length > 2048) throw new RuntimeFailure('destination_blocked', 'Use a public HTTPS page URL of at most 2,048 characters.', 400);
  let parsed: URL;
  try { parsed = new URL(value.trim()); } catch { throw new RuntimeFailure('destination_blocked', 'Use a complete public HTTPS page URL.', 400); }
  const url = authorizeDestination(parsed.href, [parsed.origin], true);
  const host = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (!host.includes('.') && !isIP(host) || /(^|\.)(localhost|local|internal|home|lan|test|invalid)$/.test(host)) throw new RuntimeFailure('destination_blocked', 'Private and internal source destinations are not allowed.', 400);
  if ([...url.searchParams.keys()].some(key => /^(?:key|auth|credential|signature|sig|session|jwt|code)$/i.test(key) || /token|secret|password|api.?key|authorization|credential/i.test(key))) throw new RuntimeFailure('destination_blocked', 'Source URLs cannot contain credential or session parameters.', 400);
  return url;
}
export type PublicResolver = (host: string) => Promise<{ address: string; family: number }[]>;
export async function resolvePublicSource(url: URL, resolver: PublicResolver = host => lookup(host, { all: true, verbatim: true })) {
  const host = publicSourceUrl(url.href).hostname.replace(/^\[|\]$/g, '');
  let addresses;
  try { addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await deadline(resolver(host), 5000); }
  catch { throw new RuntimeFailure('destination_blocked', 'The public source address could not be verified. No browser provider was called.', 400); }
  if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) throw new RuntimeFailure('destination_blocked', 'The source must resolve exclusively to public network addresses.', 400);
}
export type PageTransportFactory = (url: URL) => SafeTransport;
export const pageTransport: PageTransportFactory = url => createSafeTransport(url.origin, [url.origin], { 'User-Agent': 'TraceGrid/1.0 (public source retrieval)', Accept: 'text/html,text/plain,application/pdf;q=0.9' }, 10000, { inspectRedirects: true });

/** Inspect a bounded redirect chain without forwarding cookies or credentials. Socket DNS is guarded too. */
export async function inspectPublicSource(value: string, signal: AbortSignal, dependencies: { resolver?: PublicResolver; transport?: PageTransportFactory } = {}) {
  const original = publicSourceUrl(value); let current = original; const visited = new Set<string>();
  for (let hop = 0; hop <= 4; hop++) {
    signal.throwIfAborted();
    if (visited.has(current.href)) throw new RuntimeFailure('destination_blocked', 'The source redirects in a loop.', 400);
    visited.add(current.href); await resolvePublicSource(current, dependencies.resolver);
    const transport = (dependencies.transport ?? pageTransport)(current);
    let response: Response;
    try { response = await transport.fetch(current.href, { method: 'HEAD', signal }); await response.body?.cancel(); }
    catch (error) { if (error instanceof RuntimeFailure && error.code === 'destination_blocked') throw error; throw new RuntimeFailure('not_configured', 'The source redirect chain could not be checked safely. Browser recovery was not dispatched.', 409); }
    finally { await transport.close(); }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location || hop === 4) throw new RuntimeFailure('destination_blocked', 'The source redirect chain exceeds the bounded safety check.', 400);
      current = publicSourceUrl(new URL(location, current).href); continue;
    }
    // A 403 is an access response, not proof that the page is unreadable in a browser.
    if (response.status >= 300 && response.status < 400) throw new RuntimeFailure('destination_blocked', 'The source returned an unsupported redirect.', 400);
    return { url: original.href, resolvedUrl: current.href, status: response.status };
  }
  throw new RuntimeFailure('destination_blocked', 'The source destination could not be verified.', 400);
}
/** Read a public page body. A block, challenge, or transport failure returns null so a page scraper can try. */
export async function fetchPublicPage(value: string, signal: AbortSignal, dependencies: { resolver?: PublicResolver; transport?: PageTransportFactory } = {}): Promise<{ url: string; resolvedUrl: string; contentType: string; body: string } | null> {
  const inspected = await inspectPublicSource(value, signal, dependencies);
  if (inspected.status === 401 || inspected.status === 403 || inspected.status === 429 || inspected.status >= 500) return null;
  if (inspected.status !== 200) throw new RuntimeFailure('destination_blocked', 'The public page did not return readable content.', 400);
  const current = publicSourceUrl(inspected.resolvedUrl);
  const transport = (dependencies.transport ?? pageTransport)(current);
  try {
    const response = await transport.fetch(current.href, { method: 'GET', signal });
    const body = await response.text();
    if (response.status === 401 || response.status === 403 || response.status === 429 || response.status >= 500) return null;
    if (response.status !== 200) throw new RuntimeFailure('destination_blocked', 'The public page did not return readable content.', 400);
    return { url: inspected.url, resolvedUrl: inspected.resolvedUrl, contentType: response.headers.get('content-type') ?? '', body };
  } catch (error) {
    if (error instanceof RuntimeFailure && error.code === 'destination_blocked') throw error;
    return null;
  } finally { await transport.close(); }
}
