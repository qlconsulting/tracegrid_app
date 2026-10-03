import { prepareSourceContent, type SourceCoverage } from '../intake/source-content';
import 'server-only';
import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';
import { preferredAgents, agentMayUse, connectionScope } from '../tool-access';
import { RuntimeFailure, type Connection, type ToolDefinition } from '../runtime/contracts';
import { authorizeDestination } from '../runtime/network';
import type { RuntimeState } from '../runtime/persistence-types';
import { digest, validateArguments } from '../runtime/validation';
import { retrievedSourceSchema, type RetrievedSource, type RetrievalSelection, type SourceProvider } from './contracts';
import { publicSourceUrl, resolvePublicSource } from './url';
import { publicReaderEndpoints, reviewedReaderArguments, reviewedPublicPageRead } from './public-read-contract';

export class UnreadablePage extends RuntimeFailure {
  constructor(message: string) { super('provider_error', message, 422); }
}
export function isPublicReaderConnection(connection: Connection, provider: SourceProvider) {
  return connection.kind === 'mcp' && connection.providerId === `${provider}-mcp` && connection.endpoint === publicReaderEndpoints[provider];
}
/** No agent instructions, account state, login, saved sessions, crawl or agent tools. */
export function publicReadArguments(provider: SourceProvider, tool: ToolDefinition, url: string): Record<string, unknown> | null {
  const properties = (tool.inputSchema.properties ?? {}) as Record<string, unknown>;
  if (provider === 'notte' && tool.remoteName === 'browser_scrape' && properties.url && !(tool.inputSchema.required as string[] | undefined)?.includes('browser_id')) {
    const args = { url, only_main_content: true, scrape_links: false, scrape_images: false, instructions: null, response_schema: null };
    try { validateArguments(tool.inputSchema, args); return args; } catch { return null; }
  }
  return reviewedReaderArguments(provider, tool, url);
}
export function selectPublicReader(state: RuntimeState, provider: SourceProvider, url: string): RetrievalSelection | string {
  const connections = state.connections.filter(connection => isPublicReaderConnection(connection, provider));
  if (!connections.length) return `No ${provider} public-page provider is registered.`;
  if (!state.agents.some(agent => agent.id === 'a1' && agent.enabled)) return 'Mission Conductor learning oversight is unavailable.';
  let reason = `${provider} has no registered single-call public-page reader. Browser creation, navigation and interaction are outside this request.`;
  for (const connection of connections) {
    if (!connection.enabled || connection.health !== 'Connected' || !connection.lastCheckedAt) { reason = `${provider} is disabled or has no current successful connection check.`; continue; }
    try { authorizeDestination(connection.endpoint, state.approvedOrigins); }
    catch { reason = `${provider}'s public-page endpoint is not an approved HTTPS destination. Review its connection before retrieval.`; continue; }
    if (connection.credential.kind === 'none' || !connection.credential.alias) { reason = `${provider} has no configured runtime credential.`; continue; }
    for (const tool of state.tools.filter(tool => tool.connectionId === connection.id)) {
      const args = publicReadArguments(provider, tool, url); if (!args) continue;
      if (!tool.available || tool.connectionRevision !== connection.revision || digest(tool.inputSchema) !== tool.schemaDigest) { reason = `${provider}'s public-page contract is unavailable or has changed.`; continue; }
      if (tool.effect !== 'read' && !reviewedPublicPageRead(connection,tool,args)) { reason = `${provider}'s public-page contract needs review before source retrieval.`; continue; }
      const denied = (agentId: string) => !agentMayUse(connectionScope(connection),agentId,state.toolAccess) || state.grants.some(grant => !grant.enabled && grant.agentId === agentId && grant.connectionId === connection.id && grant.toolId === tool.id);
      const current = state.grants.find(grant => grant.enabled && grant.connectionId === connection.id && grant.toolId === tool.id && grant.schemaDigest === tool.schemaDigest && grant.connectionRevision === connection.revision && state.agents.some(agent => agent.id === grant.agentId && agent.enabled) && !denied(grant.agentId));
      const catalog = connection.providerId ? preferredAgents(connection.providerId, state.agents.map(agent => agent.id), state.toolAccess).filter(id => id !== 'a1') : undefined;
      const preferred = catalog?.length ? catalog : state.agents.map(agent => agent.id).filter(id => id !== 'a1');
      const agentId = current?.agentId ?? preferred.find(id => state.agents.some(agent => agent.id === id && agent.enabled) && !denied(id) && !state.grants.some(grant => grant.agentId === id && grant.connectionId === connection.id && grant.toolId === tool.id));
      if (!agentId) { reason = `${provider}'s public-page reader is revoked or has no enabled agent. No tool permission was added.`; continue; }
      return { provider, agentId, connectionId: connection.id, toolId: tool.id, connectionRevision: connection.revision, schemaDigest: tool.schemaDigest, arguments: args };
    }
  }
  return reason;
}
const interstitial = /(?:access denied|just a moment|attention required|verify (?:that )?you are human|checking your browser|captcha|sign in to (?:continue|view|access)|log in to (?:continue|view|access)|enable javascript and cookies|authentication required)/i;
// Consent and subscription walls. Checked only on short pages so a long article that mentions cookies or subscriptions is still read.
const wall = /(?:before you continue|we value your privacy|your privacy choices|accept all cookies|consent to (?:the use of )?cookies|manage (?:your )?(?:cookie|consent|privacy) (?:settings|preferences|choices)|subscribe to (?:continue|keep) reading|(?:continue|keep) reading with a subscription|already a subscriber\??\s*(?:sign|log) in|you(?:'|’)ve reached your (?:free )?(?:article )?limit|(?:only )?available (?:only )?to subscribers)/i;
export function readablePageText(text: string, title = '') {
  if (text.length > 10 * 1024 * 1024) throw new UnreadablePage('The page exceeds the bounded extraction size. Supply a focused section.');
  const value = text.replace(/\u0000/g, '').trim();
  if (value.length < 100 || interstitial.test(title) || interstitial.test(value.slice(0, 600)) || value.length < 2000 && (wall.test(title) || wall.test(value.slice(0, 600)))) throw new UnreadablePage('The provider returned insufficient page text or a login, CAPTCHA, consent or subscription interstitial.');
  return value;
}
export function extractPageHtml(html: string): { name: string; text: string; coverage?: SourceCoverage; pageType: 'article' | 'collection' | 'page'; publishedAt?: string } {
  const { document } = parseHTML(html);
  const name = (document.querySelector('meta[property="og:title"]')?.getAttribute('content') || document.title || '').trim();
  if (!name || interstitial.test(name) || document.querySelector('input[type="password"],iframe[src*="captcha"],form[action*="login"]')) throw new UnreadablePage('The page is a login, access interstitial or lacks readable page metadata.');
  const article = new Readability(document.cloneNode(true) as unknown as Document).parse();
  const main = document.querySelector('main,[role="main"],article') || document.body;
  if (!main) throw new UnreadablePage('No page body was returned.');
  main.querySelectorAll('script,style,noscript,iframe,svg,canvas,nav,footer,form,button,aside,[hidden],[aria-hidden="true"]').forEach(node => node.remove());
  main.querySelectorAll('p,div,section,article,li,tr,h1,h2,h3,h4,blockquote,br').forEach(node => node.append('\n'));
  const fallbackText = (main.textContent || '').split('\n').map(line => line.replace(/[\t\r ]+/g, ' ').trim()).filter(Boolean).join('\n\n');
  const text = readablePageText(article?.textContent?.trim() || fallbackText, name);
  const published = document.querySelector('meta[property="article:published_time"]')?.getAttribute('content');
  return { name: name.slice(0, 300), ...prepareSourceContent(text), pageType: document.querySelector('meta[property="og:type"]')?.getAttribute('content') === 'article' ? 'article' : document.querySelectorAll('article').length > 1 ? 'collection' : 'page', ...(published && Number.isFinite(Date.parse(published)) ? { publishedAt: new Date(published).toISOString() } : {}) };
}
function rawPage(data: unknown, provider?: SourceProvider): Record<string, unknown> {
  let value: any = data;
  if (value?.structuredContent) value = value.structuredContent;
  else if (Array.isArray(value?.content)) {
    if (value.content.length !== 1 || value.content[0].type !== 'text') throw new UnreadablePage('The browser returned an unsupported page envelope.');
    if(provider==='customjs'){
      const match=/^HTML scraped successfully from (https:\/\/\S+)\. Length: (\d+) characters\.\n\n([\s\S]+)$/.exec(value.content[0].text);
      if(!match||match[3].length!==Number(match[2]))throw new UnreadablePage('The HTML reader returned an incomplete or unrecognized page.');
      return {url:match[1],finalUrl:match[1],html:match[3]};
    }
    try { value = JSON.parse(value.content[0].text); } catch { throw new UnreadablePage('The browser response has no verifiable page URL metadata.'); }
  }
  for (let depth = 0; depth < 4; depth++) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.truncated || value.isTruncated || value.outputTooLarge || value.metadata?.outputTooLarge || value.responseRef || value.metadata?.responseRef || value.outputRef || value.resultRef || value.model || value.generated || value.summary || value.answer || value.searchResults || value.snippets || value.error || value.success === false) throw new UnreadablePage('The browser returned incomplete, generated or non-page content.');
    if (value.data && typeof value.data === 'object') { value = value.data; continue; }
    if(value.tabs){
      if(value.success!==true||(value.status&&value.status!=='success')||!Array.isArray(value.tabs)||value.tabs.length!==1)throw new UnreadablePage('Recovery must return exactly one successful page.');
      const tab=value.tabs[0];
      if(!tab||tab.status!=='success'||tab.error||tab.truncated||tab.isTruncated||typeof tab.url!=='string'||typeof tab.title!=='string'||typeof tab.content!=='string')throw new UnreadablePage('The browser tab has no complete readable page.');
      return {...tab,finalUrl:tab.url,text:tab.content,mimeType:tab.contentType};
    }
    const pages = value.pages ?? value.results;
    if (pages) { if (!Array.isArray(pages) || pages.length !== 1) throw new UnreadablePage('Recovery must return exactly the selected page.'); value = pages[0]; continue; }
    if(provider==='search1api'&&typeof value.url==='string'&&typeof value.title==='string'&&typeof value.content==='string')return {...value,finalUrl:value.url,text:value.content};
    return value;
  }
  throw new UnreadablePage('The browser response nesting is unsupported.');
}
export async function parseBrowserPage(data: unknown, requested: string, expectedFinal: string, checkUrl = resolvePublicSource, provider?: SourceProvider): Promise<RetrievedSource> {
  const page = rawPage(data,provider); const final = page.resolvedUrl ?? page.finalUrl;
  if (typeof final !== 'string') throw new UnreadablePage('The browser did not return an actual final page URL.');
  const resolved = publicSourceUrl(final); await checkUrl(resolved);
  if (resolved.href !== expectedFinal || page.url && publicSourceUrl(String(page.url)).href !== requested && publicSourceUrl(String(page.url)).href !== expectedFinal) throw new UnreadablePage('The browser returned a different page or an unverified redirect.');
  const content = typeof page.html === 'string' ? extractPageHtml(page.html) : { name: String(page.title ?? page.name ?? '').trim(), text: readablePageText(typeof page.textContent === 'string' ? page.textContent : typeof page.markdown === 'string' ? page.markdown : typeof page.text === 'string' ? page.text : '', String(page.title ?? page.name ?? '')), pageType: 'page' as const };
  const parsed = retrievedSourceSchema.safeParse({ ...content, ...(!('coverage' in content) ? prepareSourceContent(content.text) : {}), url: requested, resolvedUrl: resolved.href, retrievedAt: new Date().toISOString(), ...(typeof page.mimeType === 'string' ? { mimeType: page.mimeType } : {}) });
  if (!parsed.success) throw new UnreadablePage('The browser page does not satisfy the readable-source contract.');
  return parsed.data;
}
