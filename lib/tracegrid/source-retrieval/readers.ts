import 'server-only';
import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';
import { PROVIDERS } from '../provider-catalog';
import { RuntimeFailure, type Connection, type ToolDefinition } from '../runtime/contracts';
import type { RuntimeState } from '../runtime/persistence-types';
import { digest, validateArguments } from '../runtime/validation';
import { retrievedSourceSchema, type RetrievedSource, type RetrievalSelection, type SourceProvider } from './contracts';
import { publicSourceUrl, resolvePublicSource } from './url';

export class UnreadablePage extends RuntimeFailure {
  constructor(message: string) { super('provider_error', message, 422); }
}
const readerEndpoints: Record<SourceProvider, { providerId: string; endpoint: string }> = {
  rtrvr: { providerId: 'rtrvr-mcp', endpoint: 'https://mcp.rtrvr.ai/' },
  customjs: { providerId: 'customjs-mcp', endpoint: 'https://mcp.customjs.space/customjs/mcp' },
  search1: { providerId: 'search1api-mcp', endpoint: 'https://mcp.search1api.com/mcp' },
  notte: { providerId: 'notte-mcp', endpoint: 'https://api.notte.cc/mcp/' },
};
export function isPublicReaderConnection(connection: Connection, provider: SourceProvider) {
  const reader = readerEndpoints[provider];
  return connection.kind === 'mcp' && connection.providerId === reader.providerId && connection.endpoint === reader.endpoint;
}
/** Page text only. No agent goal, login, session, or mission-field extraction. */
export function publicReadArguments(provider: SourceProvider, tool: ToolDefinition, url: string): Record<string, unknown> | null {
  const properties = (tool.inputSchema.properties ?? {}) as Record<string, unknown>;
  const required = (tool.inputSchema.required as string[] | undefined) ?? [];
  let args: Record<string, unknown> | null = null;
  if (provider === 'rtrvr' && tool.remoteName === 'cloud_scrape' && properties.urls && !required.includes('authToken')) args = { urls: [url], timeoutMs: 20000, settings: { extractionConfig: { onlyTextContent: true } }, response: { inlineOutputMaxBytes: 300000 } };
  if (provider === 'customjs' && tool.remoteName === 'customjs_scrape_html' && properties.url && !required.includes('commands')) args = { url };
  if (provider === 'search1' && tool.remoteName === 'crawl' && properties.url && required.every(key => key === 'url')) args = { url };
  if (provider === 'notte' && tool.remoteName === 'browser_scrape' && properties.url && !required.includes('browser_id')) args = { url, only_main_content: true, scrape_links: false, scrape_images: false, instructions: null, response_schema: null };
  if (!args) return null;
  try { validateArguments(tool.inputSchema, args); return args; } catch { return null; }
}
export function isReviewedPublicRead(provider: SourceProvider, tool: ToolDefinition, args: Record<string, unknown>): boolean {
  const url = typeof args.url === 'string' ? args.url : Array.isArray(args.urls) && typeof args.urls[0] === 'string' ? args.urls[0] : '';
  const expected = url ? publicReadArguments(provider, tool, url) : null;
  return Boolean(expected) && digest(expected) === digest(args);
}
export function selectPublicReader(state: RuntimeState, provider: SourceProvider, url: string): RetrievalSelection | string {
  const connections = state.connections.filter(connection => isPublicReaderConnection(connection, provider));
  if (!connections.length) return `No ${provider} public-page provider is registered.`;
  if (!state.agents.some(agent => agent.id === 'a1' && agent.enabled)) return 'Mission Conductor learning oversight is unavailable.';
  let reason = `${provider} has no registered single-call public-page reader. Browser creation, navigation and interaction are outside this request.`;
  for (const connection of connections) {
    if (!connection.enabled || connection.health !== 'Connected' || !connection.lastCheckedAt) { reason = `${provider} is disabled or has no current successful connection check.`; continue; }
    if (connection.credential.kind === 'none' || !connection.credential.alias) { reason = `${provider} has no configured runtime credential.`; continue; }
    for (const tool of state.tools.filter(tool => tool.connectionId === connection.id)) {
      const args = publicReadArguments(provider, tool, url); if (!args) continue;
      if (!tool.available || tool.connectionRevision !== connection.revision || digest(tool.inputSchema) !== tool.schemaDigest) { reason = `${provider}'s public-page contract is unavailable or has changed.`; continue; }
      if (tool.effect === 'write' || tool.effect === 'unknown' && !isReviewedPublicRead(provider, tool, args)) { reason = `${provider}'s public-page tool is classified ${tool.effect}. This request authorizes only page text, not an assessed or mutating call.`; continue; }
      const denied = (agentId: string) => state.grants.some(grant => !grant.enabled && grant.agentId === agentId && grant.connectionId === connection.id && grant.toolId === tool.id);
      const current = state.grants.find(grant => grant.enabled && grant.connectionId === connection.id && grant.toolId === tool.id && grant.schemaDigest === tool.schemaDigest && grant.connectionRevision === connection.revision && state.agents.some(agent => agent.id === grant.agentId && agent.enabled) && !denied(grant.agentId));
      const catalog = PROVIDERS.find(item => item.id === connection.providerId)?.agentIds;
      const preferred = catalog?.length ? catalog : state.agents.map(agent => agent.id).filter(id => id !== 'a1');
      const agentId = current?.agentId ?? preferred.find(id => state.agents.some(agent => agent.id === id && agent.enabled) && !denied(id) && !state.grants.some(grant => grant.agentId === id && grant.connectionId === connection.id && grant.toolId === tool.id));
      if (!agentId) { reason = `${provider}'s public-page reader is revoked or has no enabled agent. No tool permission was added.`; continue; }
      return { provider, agentId, connectionId: connection.id, toolId: tool.id, connectionRevision: connection.revision, schemaDigest: tool.schemaDigest, arguments: args };
    }
  }
  return reason;
}
const interstitial = /(?:access denied|just a moment|attention required|verify (?:that )?you are human|checking your browser|captcha|sign in to (?:continue|view|access)|log in to (?:continue|view|access)|enable javascript and cookies|authentication required)/i;
export function readablePageText(text: string, title = '') {
  if (text.length > 60000) throw new UnreadablePage('The page exceeds 60,000 characters; no content was silently truncated.');
  const value = text.replace(/\u0000/g, '').trim();
  if (value.length < 100 || interstitial.test(title) || interstitial.test(value.slice(0, 600))) throw new UnreadablePage('The provider returned insufficient page text or a login, CAPTCHA or access interstitial.');
  return value;
}
export function extractPageHtml(html: string): { name: string; text: string; pageType: 'article' | 'collection' | 'page'; publishedAt?: string } {
  const { document } = parseHTML(html);
  const name = (document.querySelector('meta[property="og:title"]')?.getAttribute('content') || document.title || '').trim();
  if (!name || interstitial.test(name) || document.querySelector('input[type="password"],iframe[src*="captcha"],form[action*="login"]')) throw new UnreadablePage('The page is a login, access interstitial or lacks readable page metadata.');
  const article = new Readability(document as unknown as Document).parse();
  const main = document.querySelector('main,[role="main"],article') || document.body;
  if (!main) throw new UnreadablePage('No page body was returned.');
  main.querySelectorAll('script,style,noscript,iframe,svg,canvas,nav,footer,form,button,aside,[hidden],[aria-hidden="true"]').forEach(node => node.remove());
  main.querySelectorAll('p,div,section,article,li,tr,h1,h2,h3,h4,blockquote,br').forEach(node => node.append('\n'));
  const fallbackText = (main.textContent || '').split('\n').map(line => line.replace(/[\t\r ]+/g, ' ').trim()).filter(Boolean).join('\n\n');
  const text = readablePageText(article?.textContent?.trim() || fallbackText, name);
  const published = document.querySelector('meta[property="article:published_time"]')?.getAttribute('content');
  return { name: name.slice(0, 300), text, pageType: document.querySelector('meta[property="og:type"]')?.getAttribute('content') === 'article' ? 'article' : document.querySelectorAll('article').length > 1 ? 'collection' : 'page', ...(published && Number.isFinite(Date.parse(published)) ? { publishedAt: new Date(published).toISOString() } : {}) };
}
function rawPage(data: unknown, requested: string, expectedFinal: string): Record<string, unknown> {
  let value: any = data;
  if (value?.structuredContent) value = value.structuredContent;
  else if (Array.isArray(value?.content)) {
    if (value.content.length !== 1 || value.content[0].type !== 'text') throw new UnreadablePage('The browser returned an unsupported page envelope.');
    const text = String(value.content[0].text ?? '');
    try { value = JSON.parse(text); } catch { return /<(?:html|body|article|main|p)\b/i.test(text) ? { html: text, title: '', finalUrl: expectedFinal, url: requested } : { text, title: '', finalUrl: expectedFinal, url: requested }; }
  }
  for (let depth = 0; depth < 4; depth++) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.truncated || value.isTruncated || value.model || value.generated || value.summary || value.answer || value.searchResults || value.snippets || value.error || value.success === false) throw new UnreadablePage('The browser returned incomplete, generated or non-page content.');
    if (value.data && typeof value.data === 'object') { value = value.data; continue; }
    const pages = value.pages ?? value.results;
    if (pages) { if (!Array.isArray(pages) || pages.length !== 1) throw new UnreadablePage('Recovery must return exactly the selected page.'); value = pages[0]; continue; }
    return value;
  }
  throw new UnreadablePage('The browser response nesting is unsupported.');
}
export async function parseBrowserPage(data: unknown, requested: string, expectedFinal: string, checkUrl = resolvePublicSource): Promise<RetrievedSource> {
  const page = rawPage(data, requested, expectedFinal); const final = page.resolvedUrl ?? page.finalUrl;
  if (typeof final !== 'string') throw new UnreadablePage('The browser did not return an actual final page URL.');
  const resolved = publicSourceUrl(final); await checkUrl(resolved);
  if (resolved.href !== expectedFinal || page.url && publicSourceUrl(String(page.url)).href !== requested && publicSourceUrl(String(page.url)).href !== expectedFinal) throw new UnreadablePage('The browser returned a different page or an unverified redirect.');
  const content = typeof page.html === 'string' ? extractPageHtml(page.html) : { name: String(page.title ?? page.name ?? '').trim(), text: readablePageText(typeof page.textContent === 'string' ? page.textContent : typeof page.markdown === 'string' ? page.markdown : typeof page.text === 'string' ? page.text : '', String(page.title ?? page.name ?? '')), pageType: 'page' as const };
  const parsed = retrievedSourceSchema.safeParse({ ...content, url: requested, resolvedUrl: resolved.href, retrievedAt: new Date().toISOString(), ...(typeof page.mimeType === 'string' ? { mimeType: page.mimeType } : {}) });
  if (!parsed.success) throw new UnreadablePage('The browser page does not satisfy the readable-source contract.');
  return parsed.data;
}
