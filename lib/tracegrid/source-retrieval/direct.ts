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

/** One GET, public DNS resolved once and pinned into the actual HTTP/1.1 socket. */
export function requestPublicPage(url: URL, address: Address, signal: AbortSignal): Promise<RemotePage> {
  return new Promise((resolve, reject) => {
    const options: https.RequestOptions & { ALPNProtocols: string[] } = {
      signal, agent: false, family: address.family, ALPNProtocols: ['http/1.1'],
      lookup: (_host, _options, callback) => callback(null, address.address, address.family),
      headers: { 'User-Agent': 'TraceGrid/1.0 (public source retrieval)', Accept: 'text/html,application/xhtml+xml,text/plain,application/pdf;q=0.9,*/*;q=0.5', 'Accept-Encoding': 'identity' },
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
function plainText(element: Element) {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('br').forEach(node => node.replaceWith('\n'));
  copy.querySelectorAll('p,div,section,article,li,tr,h1,h2,h3,h4,blockquote').forEach(node => node.append('\n'));
  return (copy.textContent || '').split('\n').map(line => line.replace(/[\t\r ]+/g, ' ').trim()).filter(Boolean).join('\n\n');
}
/** Main/article extraction. Metadata alone never stands in for a body. */
export function extractPublicHtml(html: string, url: URL) {
  const { document } = parseHTML(html);
  Object.defineProperty(document, 'documentURI', { value: url.href });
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
    try { response = await (dependencies.request ?? requestPublicPage)(current, address, signal); }
    catch (error) { if (error instanceof RuntimeFailure) throw error; throw new RecoverableSourceError(signal.aborted ? 'Direct GET timed out.' : 'Direct GET could not read the public page.'); }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      if (!response.headers.location || hop === 4) throw rejected('The source exceeds the four-redirect limit.', 400);
      current = publicSourceUrl(new URL(response.headers.location, current).href); continue;
    }
    if ([401, 403, 429, 451].includes(response.status) || response.status >= 500) throw new RecoverableSourceError(`Direct GET returned HTTP ${response.status}.`);
    if (response.status < 200 || response.status >= 300) throw rejected(`The source returned HTTP ${response.status}. Check the URL.`);
    if (response.body.length > FILE_LIMIT) throw rejected('The source exceeds 10 MB.', 413);
    const mimeType = String(response.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    let extracted;
    if (['text/html', 'application/xhtml+xml'].includes(mimeType)) {
      const charset = String(response.headers['content-type']).match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] || 'utf-8';
      let html: string; try { html = new TextDecoder(charset).decode(response.body); } catch { throw rejected('The source uses an unsupported text encoding.', 415); }
      extracted = extractPublicHtml(html, current);
    } else {
      const formats: Record<string, string> = { 'application/pdf': 'pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx', 'text/plain': 'txt', 'text/markdown': 'md', 'text/csv': 'csv' };
      const extension = formats[mimeType]; if (!extension) throw rejected('This URL does not return a supported webpage or text document.', 415);
      const file = await extractReferenceFile({ name: `Source.${extension}`, size: response.body.length, arrayBuffer: async () => Uint8Array.from(response.body).buffer });
      extracted = { name: `${current.hostname}${current.pathname}`.slice(0, 300), text: file.text, ...(file.coverage ? {coverage:file.coverage} : {}), pageType: ['txt', 'md', 'csv'].includes(extension) ? 'text' as const : 'document' as const };
    }
    signal.throwIfAborted();
    return retrievedSourceSchema.parse({ ...extracted, url: original.href, resolvedUrl: current.href, retrievedAt: new Date().toISOString(), mimeType });
  }
  throw rejected('The source could not be retrieved.');
}
