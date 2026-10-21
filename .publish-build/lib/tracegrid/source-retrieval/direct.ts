import { prepareSourceContent, SOURCE_TEXT_LIMIT } from '../intake/source-content';
import 'server-only';
import https from 'node:https';
import type { IncomingHttpHeaders as Headers } from 'node:http';
import { createGunzip, createInflate, createBrotliDecompress } from 'node:zlib';
import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';
import { RuntimeFailure } from '../runtime/contracts';
import { publicSourceUrl, resolvePublicSource } from './url';
import { extractReferenceFile, FILE_LIMIT } from '../intake/source-extraction';
import { readablePageText, UnreadablePage } from './readers';
import { retrievedSourceSchema } from './contracts';

export class RecoverableSourceError extends RuntimeFailure {
  constructor(message: string) { super('unavailable', message, 422); }
}
type Address = { address: string; family: number };
type RemotePage = { status: number; headers: Headers; body: Buffer };
const rejected = (message: string, status = 422) => new RuntimeFailure('invalid_arguments', message, status);
const pageHeaders = { 'User-Agent': 'TraceGrid/1.0 (public source retrieval)', Accept: 'text/html,application/xhtml+xml,text/plain,application/pdf;q=0.9,*/*;q=0.5', 'Accept-Encoding': 'identity' };
const onWorkers = () => typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';

/** One GET, public DNS resolved once and pinned into the actual HTTP/1.1 socket. */
export function requestPublicPage(url: URL, address: Address, signal: AbortSignal): Promise<RemotePage> {
  return new Promise((resolve, reject) => {
    const options: https.RequestOptions & { ALPNProtocols: string[] } = {
      signal, agent: false, family: address.family, ALPNProtocols: ['http/1.1'],
      lookup: (_host, _options, callback) => callback(null, address.address, address.family),
      headers: pageHeaders,
    };
    const request = https.get(url, options, response => {
      const status = response.statusCode || 502;
      if (status < 200 || status >= 300) { response.destroy(); resolve({ status, headers: response.headers, body: Buffer.alloc(0) }); return; }
      if (Number(response.headers['content-length'] || 0) > FILE_LIMIT) { reject(rejected('This URL returns more than 10 MB.', 413)); response.destroy(); return; }
      const encoding = response.headers['content-encoding'];
      const decoder = encoding === 'gzip' ? createGunzip() : encoding === 'deflate' ? createInflate() : encoding === 'br' ? createBrotliDecompress() : undefined;
      if (encoding && !decoder && encoding !== 'identity') { reject(rejected('The source uses an unsupported content encoding.', 415)); response.destroy(); return; }
      const stream = decoder ? response.pipe(decoder) : response;
      const chunks: Buffer[] = []; let bytes = 0; let wireBytes = 0;
      const stop = (error: Error) => { reject(error); stream.destroy(); response.destroy(); request.destroy(); };
      response.on('data', (chunk: Buffer) => { wireBytes += chunk.length; if (wireBytes > FILE_LIMIT) stop(rejected('The source exceeds 10 MB in transit.', 413)); });
      response.on('error', reject);
      response.on('aborted', () => { decoder?.destroy(); reject(new RecoverableSourceError('The website closed the connection before its content arrived.')); });
      stream.on('data', (chunk: Buffer) => { bytes += chunk.length; if (bytes > FILE_LIMIT) stop(rejected('The source exceeds 10 MB after decompression.', 413)); else chunks.push(chunk); });
      stream.on('error', reject);
      stream.on('end', () => resolve({ status, headers: response.headers, body: Buffer.concat(chunks) }));
    });
    request.on('error', reject);
  });
}

/**
 * One GET on Cloudflare Workers, whose `node:https` rejects a pinned `lookup`. The socket cannot be pinned there, so the
 * worker's `global_fetch_strictly_public` flag keeps the request on the public internet. The caller still checks every
 * hop's DNS answers first, and a redirect comes back unfollowed.
 */
export async function fetchPublicPage(url: URL, _address: Address, signal: AbortSignal): Promise<RemotePage> {
  const response = await fetch(url, { redirect: 'manual', signal, headers: pageHeaders });
  // Workers fetch decodes the body itself, so the encoding header no longer describes it.
  const headers: Headers = {};
  response.headers.forEach((value, key) => { if (key !== 'content-encoding') headers[key] = value; });
  if (response.status < 200 || response.status >= 300) { await response.body?.cancel(); return { status: response.status, headers, body: Buffer.alloc(0) }; }
  if (Number(response.headers.get('content-length') || 0) > FILE_LIMIT) { await response.body?.cancel(); throw rejected('This URL returns more than 10 MB.', 413); }
  const chunks: Uint8Array[] = []; let bytes = 0;
  const reader = response.body?.getReader();
  for (;reader;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > FILE_LIMIT) { await reader.cancel(); throw rejected('The source exceeds 10 MB in transit.', 413); }
    chunks.push(value);
  }
  return { status: response.status, headers, body: Buffer.concat(chunks) };
}
function plainText(element: Element) {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('br').forEach(node => node.replaceWith('\n'));
  copy.querySelectorAll('p,div,section,article,li,tr,h1,h2,h3,h4,blockquote').forEach(node => node.append('\n'));
  return (copy.textContent || '').split('\n').map(line => line.replace(/[\t\r ]+/g, ' ').trim()).filter(Boolean).join('\n\n');
}
const structuredTypes = /^(?:(?:News|Report|Scholarly|Tech|Opinion|Analysis|Background|Review)?Article|BlogPosting|LiveBlogPosting|SocialMediaPosting|DiscussionForumPosting)$/;
/** Article text a publisher embeds as JSON-LD, used when the served HTML body is only a script shell. */
export function structuredArticleText(document: Document) {
  const parts: string[] = []; let visited = 0, characters = 0;
  const visit = (value: unknown, depth: number): void => {
    if (depth > 8 || ++visited > 5000 || characters > SOURCE_TEXT_LIMIT || !value || typeof value !== 'object') return;
    if (Array.isArray(value)) { for (const item of value) visit(item, depth + 1); return; }
    const item = value as Record<string, unknown>;
    // Text the publisher marks as subscriber-only is never read around its paywall.
    if (item.isAccessibleForFree === false || String(item.isAccessibleForFree).toLowerCase() === 'false') return;
    const types = ([] as unknown[]).concat(item['@type'] ?? []);
    if (types.some(type => typeof type === 'string' && structuredTypes.test(type))) {
      for (const key of ['headline', 'articleBody', 'text']) {
        const field = item[key]; if (typeof field !== 'string' || !field.trim()) continue;
        const text = plainText(parseHTML(`<html><body><p>${field}</p></body></html>`).document.body);
        if (text && !parts.includes(text)) { parts.push(text); characters += text.length; }
      }
    }
    for (const key of ['@graph', 'mainEntity', 'liveBlogUpdate', 'hasPart', 'itemListElement']) visit(item[key], depth + 1);
  };
  for (const script of Array.from(document.querySelectorAll('script[type="application/ld+json"]')).slice(0, 20)) {
    const raw = script.textContent ?? '';
    if (!raw.trim() || raw.length > 2 * 1024 * 1024) continue;
    try { visit(JSON.parse(raw), 0); } catch { /* Malformed structured data is ignored. */ }
  }
  return parts.join('\n\n');
}
/** Main/article extraction. Metadata alone never stands in for a body. */
export function extractPublicHtml(html: string, url: URL) {
  const { document } = parseHTML(html);
  Object.defineProperty(document, 'documentURI', { value: url.href });
  const structured = structuredArticleText(document as unknown as Document);
  const name = (document.querySelector('meta[property="og:title"]')?.getAttribute('content') || document.title || url.hostname).trim().slice(0, 300);
  const published = document.querySelector('meta[property="article:published_time"]')?.getAttribute('content');
  const articlePage = document.querySelector('meta[property="og:type"]')?.getAttribute('content') === 'article' || !!published;
  const articleCount = document.querySelectorAll('article').length;
  const clone = document.cloneNode(true) as unknown as Document;
  const main = document.querySelector('main,[role="main"]') || document.body;
  if (!main) throw new RecoverableSourceError('Direct GET returned no readable page body.');
  main.querySelectorAll('script,style,noscript,iframe,svg,canvas,nav,footer,form,button,aside,[hidden],[aria-hidden="true"],[role="navigation"],[role="banner"],[role="contentinfo"]').forEach(node => node.remove());
  let readable: Element = main; let body = plainText(main);
  if (articlePage || articleCount > 0) {
    const article = new Readability(clone, { charThreshold: 100 }).parse();
    if (article?.content && (article.textContent?.length || 0) >= 100) {
      const element = parseHTML(`<html><body>${article.content}</body></html>`).document.body;
      const text = plainText(element);
      if (text.length >= 100) { readable = element; body = text; }
    }
  }
  const usable = (text: string) => { try { readablePageText(text, name); return true; } catch (error) { if (error instanceof UnreadablePage) return false; throw error; } };
  if (structured && (body.length < 1500 && structured.length > body.length * 2 || !usable(body)) && usable(structured)) body = structured;
  try { readablePageText(body, name); } catch (error) { if (error instanceof UnreadablePage) throw new RecoverableSourceError(error.message); throw error; }
  const links = new Map<string, string>();
  for (const link of Array.from(readable.querySelectorAll('a[href]'))) {
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#')) continue;
    const label = (link.textContent?.replace(/\s+/g, ' ').trim() || href).slice(0, 220);
    if (!label) continue;
    try { const target = publicSourceUrl(new URL(href, url).href); if (target.href !== url.href) links.set(target.href, label); } catch { /* Not a safe public reference. Never followed. */ }
  }
  const lines: string[] = [];
  let omitted = 0;
  const header = '\n\nLinks cited on this page:\n';
  for (const [href, label] of links) {
    const line = `${label}: ${href}`;
    if (`${name}\n\n${body}${header}${[...lines, line].join('\n')}`.length > SOURCE_TEXT_LIMIT - 100) { omitted = links.size - lines.length; break; }
    lines.push(line);
  }
  const text = `${name}\n\n${body}${lines.length ? `${header}${lines.join('\n')}${omitted ? `\n${omitted} additional public links on this page were not listed.` : ''}` : ''}`;
  return { name, ...prepareSourceContent(text), pageType: articlePage ? 'article' as const : articleCount > 1 || links.size >= 8 ? 'collection' as const : 'page' as const, ...(published && Number.isFinite(Date.parse(published)) ? { publishedAt: new Date(published).toISOString() } : {}) };
}
const documentFormats: Record<string, string> = { 'application/pdf': 'pdf', 'application/x-pdf': 'pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx', 'text/plain': 'txt', 'text/markdown': 'md', 'text/csv': 'csv' };
const genericTypes = new Set(['', 'application/octet-stream', 'binary/octet-stream', 'application/download', 'application/force-download', 'application/x-download']);
/** A redirect that lands on a consent, sign-in or subscription page is not the requested source. */
function walledRedirect(current: URL, original: URL) {
  const host = current.hostname.toLowerCase();
  if (host !== original.hostname.toLowerCase() && (/(?:^|[.-])(?:consent|guce|cmp|login|signin|sso|auth|accounts)[.-]/.test(host) || host.includes('consent'))) return true;
  return current.pathname !== original.pathname && /\/(?:login|log-in|signin|sign-in|subscribe|subscription|paywall|consent)(?:\/|$)/i.test(current.pathname);
}
export async function retrievePublicSource(value: string, dependencies: { resolve?: typeof resolvePublicSource; request?: typeof requestPublicPage; signal?: AbortSignal } = {}) {
  const original = publicSourceUrl(value); let current = original;
  const signal = AbortSignal.any([AbortSignal.timeout(30000), ...(dependencies.signal ? [dependencies.signal] : [])]);
  const visited = new Set<string>();
  for (let hop = 0; hop <= 4; hop++) {
    signal.throwIfAborted();
    if (visited.has(current.href)) throw rejected('The source redirects in a loop.', 400);
    visited.add(current.href);
    const address = await (dependencies.resolve ?? resolvePublicSource)(current);
    let response: RemotePage;
    try { response = await (dependencies.request ?? (onWorkers() ? fetchPublicPage : requestPublicPage))(current, address, signal); }
    catch (error) { if (error instanceof RuntimeFailure) throw error; throw new RecoverableSourceError(signal.aborted ? 'Direct GET timed out.' : 'Direct GET could not read the public page.'); }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      if (!response.headers.location) throw rejected('The source returned a redirect without a destination.', 400);
      if (hop === 4) throw rejected('The source exceeds the four-redirect limit.', 400);
      current = publicSourceUrl(new URL(response.headers.location, current).href); continue;
    }
    if ([401, 403, 429, 451].includes(response.status) || response.status >= 500) throw new RecoverableSourceError(`Direct GET returned HTTP ${response.status}.`);
    if (response.status < 200 || response.status >= 300) throw rejected(`The source returned HTTP ${response.status}. Check the URL.`);
    if (response.body.length > FILE_LIMIT) throw rejected('The source exceeds 10 MB.', 413);
    if (walledRedirect(current, original)) throw new RecoverableSourceError('The website redirected to a consent, sign-in or subscription interstitial instead of the requested page.');
    const declared = String(response.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const mimeType = genericTypes.has(declared) && response.body.subarray(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf' : declared;
    let extracted;
    if (['text/html', 'application/xhtml+xml'].includes(mimeType)) {
      const headerCharset = String(response.headers['content-type']).match(/charset\s*=\s*["']?([\w-]+)/i)?.[1];
      const pageCharset = response.body.subarray(0, 4096).toString('latin1').match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1];
      let html: string;
      try { html = new TextDecoder(headerCharset || pageCharset || 'utf-8').decode(response.body); }
      catch { if (headerCharset) throw rejected('The source uses an unsupported text encoding.', 415); html = new TextDecoder('utf-8').decode(response.body); }
      extracted = extractPublicHtml(html, current);
    } else {
      const extension = documentFormats[mimeType]; if (!extension) throw rejected('This URL does not return a supported webpage or text document.', 415);
      const file = await extractReferenceFile({ name: `Source.${extension}`, size: response.body.length, arrayBuffer: async () => Uint8Array.from(response.body).buffer });
      extracted = { name: `${current.hostname}${current.pathname}`.slice(0, 300), text: file.text, ...(file.coverage ? {coverage:file.coverage} : {}), pageType: ['txt', 'md', 'csv'].includes(extension) ? 'text' as const : 'document' as const };
    }
    signal.throwIfAborted();
    return retrievedSourceSchema.parse({ ...extracted, url: original.href, resolvedUrl: current.href, retrievedAt: new Date().toISOString(), mimeType });
  }
  throw rejected('The source could not be retrieved.');
}
