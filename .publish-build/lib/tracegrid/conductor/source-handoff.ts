import { unauthorizedSources } from '../agent-contracts';
import { AGENT_REPLICA_COUNT, replicaRoom, type SplitOps } from '../governance/split-ops';
import { collectedEvidenceUrl } from '../source-retrieval/url';
import { type SourceId } from '../source-governance';

const privateChannels = new Set<string>(unauthorizedSources);

/** Browser Collector, Signal Monitor, Entity Discovery, and Entity Research. Support agents start when these collectors report. */
export const EXTERNAL_COLLECTOR_IDS = ['a3', 'a4', 'a5', 'a7'] as const;

/** Planning overhead plus collection preparation/dispatch, validation, extraction and QA checkpoints per source. */
export const MISSION_STEP_LIMIT = 512 + EXTERNAL_COLLECTOR_IDS.length * 512 * 5;

export function isExternalCollector(agentId: string) {
  return (EXTERNAL_COLLECTOR_IDS as readonly string[]).includes(agentId);
}

/** How many source replicas one parent collector may open. */
export const SOURCE_REPLICA_LIMIT = AGENT_REPLICA_COUNT;
/** How many times a parent may continue its source search after queueing replicas. */
export const SEARCH_CONTINUE_LIMIT = 8;

export const EXTERNAL_SEARCH_DIRECTIVE = 'On every mission and every run, search only for sources and signals. One source per replica, using your tools, mediums, and applied Axiom Forge specification. When that replica finishes, give it the next waiting source until no new source can be found. Never task a source already tasked on this mission. The same information in a different source stays, so recurrence can substantiate the evidence. If a search finds no source, search again up to three times. Record failure only when no credible source remains.';

export type HandoffTask = {
  agentId: string;
  toolId: string;
  task: string;
  sources: SourceId[];
  duty?: 'search' | 'extract';
  sourceRef?: string;
};

/** Record and official mediums fan out the same way web and social do. Private channels stay excluded. */
export function searchesExternal(sources: readonly SourceId[]) {
  return sources.some(id => !privateChannels.has(id));
}

const JSON_TEXT = /^\s*[[{]/;

function mcpBlocks(record: Record<string, unknown>): Record<string, unknown>[] {
  return (Array.isArray(record.content) ? record.content : []).filter((block): block is Record<string, unknown> => Boolean(block) && typeof block === 'object');
}

/**
 * A provider result, read once: the objects that may hold its rows (the result itself, an MCP result's structured content,
 * JSON an MCP server returned as text, and resource links) and the text it returned that is not JSON. A list counts as a
 * list of results. Nothing is fetched or followed.
 */
function readResult(data: unknown): { bodies: Record<string, unknown>[]; text: string[] } {
  const bodies: Record<string, unknown>[] = [], text: string[] = [];
  const add = (value: unknown) => {
    if (Array.isArray(value)) bodies.push({ results: value });
    else if (value && typeof value === 'object') bodies.push(value as Record<string, unknown>);
  };
  add(data);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { bodies, text };
  const record = data as Record<string, unknown>;
  add(record.structuredContent);
  for (const block of mcpBlocks(record)) {
    if (block.type === 'text' && typeof block.text === 'string') {
      let parsed: unknown;
      if (JSON_TEXT.test(block.text)) { try { parsed = JSON.parse(block.text); } catch { parsed = undefined; } }
      // Text that only looks like JSON, such as a markdown page that starts with a link, stays text.
      if (parsed && typeof parsed === 'object') add(parsed); else text.push(block.text);
    }
    if (block.type === 'resource_link' && typeof block.uri === 'string') bodies.push({ results: [{ url: block.uri }] });
  }
  return { bodies, text };
}

/** A public web address, normalized; private, credential and reserved addresses are dropped. */
function publicPage(value: unknown): string | null {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value.trim())) return null;
  try { return collectedEvidenceUrl(value.trim()).href.slice(0, 300); } catch { return null; }
}

/** The names search providers give their result lists, and the objects some of them nest those lists in (Brave's `web`, Bing's `webPages`). */
const RESULT_LISTS = ['results', 'organic', 'organic_results', 'items', 'hits', 'documents', 'articles', 'news', 'news_results', 'search_results', 'sources', 'citations', 'references', 'value', 'data', 'web'] as const;
const RESULT_CONTAINERS = ['web', 'webPages', 'news', 'data', 'result', 'response', 'search'] as const;
const ROW_ADDRESSES = ['url', 'link', 'href', 'sourceUrl', 'source_url', 'uri', 'permalink', 'canonicalUrl', 'canonical_url', 'webUrl', 'web_url'] as const;
/** At most this many sources are taken from one provider result. */
export const RESULT_SOURCE_LIMIT = 200;
/** A page opens at most this many links that are not already claimed or waiting; at most this many of its links are read. */
export const PAGE_LINK_LIMIT = 25;
export const PAGE_LINK_SCAN_LIMIT = 1000;

/** The public page address of a row: a string, or an object's address field. */
function rowAddress(item: unknown): string | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return publicPage(item);
  const row = item as Record<string, unknown>;
  for (const key of ROW_ADDRESSES) { const address = publicPage(row[key]); if (address) return address; }
  return null;
}

/** A link without the punctuation that ends the sentence around it. A loop, not a pattern: a long run of dots stays linear. */
function trimEnd(value: string, characters: string) {
  let end = value.length;
  while (end > 0 && characters.includes(value[end - 1])) end--;
  return value.slice(0, end);
}

/** Text a search answered with: its bare links, as search servers list them ("URL: https://…"). Markdown and HTML link targets are a page's navigation and are not read. */
function listedLinks(text: string): string[] {
  const bare = text.replace(/\]\(\s{0,16}[^()\s]{1,2048}\s{0,16}\)/g, '](#)').replace(/\bhref\s*=\s*(["'])[^"'<>]{0,2048}\1/gi, 'href=""');
  return [...bare.matchAll(/https?:\/\/[^\s<>"'`)\]]+/gi)].map(match => trimEnd(match[0], '.,;:!?'));
}

/**
 * The sources a search returned. A result with a top-level `signals` or `sourcesFound` field is read exactly as before:
 * an empty or invalid list means no sources. Otherwise:
 * - such a list inside an MCP result, when it lists something, gives its public addresses;
 * - else the provider's own result list gives each row's public page address (an empty list means none);
 * - else the bare public links of a text answer (an MCP text block, or a search API's `answer`) other than the result's own.
 */
export function identifiedSources(data: unknown): string[] {
  if (data && typeof data === 'object' && !Array.isArray(data) && ('signals' in data || 'sourcesFound' in data)) {
    const record = data as Record<string, unknown>;
    const raw = record.signals ?? record.sourcesFound;
    if (!Array.isArray(raw)) return [];
    const ids: string[] = [];
    for (const item of raw) {
      if (typeof item === 'string' && item.trim()) ids.push(item.trim().slice(0, 300));
      else if (item && typeof item === 'object') {
        const row = item as Record<string, unknown>;
        const value = row.url ?? row.id ?? row.source ?? row.name;
        if (typeof value === 'string' && value.trim()) ids.push(value.trim().slice(0, 300));
      }
    }
    return [...new Set(ids)];
  }
  const { bodies, text } = readResult(data);
  const capped = (values: (string | null)[]) => [...new Set(values.filter((value): value is string => Boolean(value)))].slice(0, RESULT_SOURCE_LIMIT);
  for (const body of bodies.slice(data && typeof data === 'object' && !Array.isArray(data) ? 1 : 0)) {
    const raw = body.signals ?? body.sourcesFound;
    if (!Array.isArray(raw) || !raw.length) continue;
    return capped(raw.map(item => {
      if (!item || typeof item !== 'object') return publicPage(item);
      const row = item as Record<string, unknown>;
      return rowAddress(row) ?? publicPage(row.id) ?? publicPage(row.source) ?? publicPage(row.name);
    }));
  }
  const lists = bodies.flatMap(body => [
    ...RESULT_LISTS.map(key => body[key]),
    ...RESULT_CONTAINERS.flatMap(key => {
      const inner = body[key];
      return inner && typeof inner === 'object' && !Array.isArray(inner) ? RESULT_LISTS.map(name => (inner as Record<string, unknown>)[name]) : [];
    }),
  ]).filter((value): value is unknown[] => Array.isArray(value));
  if (lists.length) return capped(lists.flatMap(list => list.map(rowAddress)));
  const own = new Set(bodies.flatMap(body => [publicPage(body.url), publicPage(body.sourceUrl)]).filter(Boolean));
  const answers = [...text, ...bodies.map(body => body.answer).filter((value): value is string => typeof value === 'string')];
  return capped(answers.flatMap(listedLinks).map(publicPage).filter(address => !own.has(address)));
}

/** A result asks the Conductor to keep searching, also inside an MCP result. */
export function searchShouldContinue(data: unknown) {
  return readResult(data).bodies.some(body => body.continueSearch === true);
}

/**
 * Public links cited on a collected page. Unsafe, private, and credential URLs are dropped, the page's own URL is not a new
 * source, and files a page loads (style sheets, scripts, images, fonts, media) are not pages it cites. A page returned as an MCP result is read from its structured content, JSON or markdown text,
 * and relative links on it resolve against `pageUrl`, the address the task fetched, when it does not name its own. A
 * plain result is read as before.
 */
export function pageLinks(data: unknown, pageUrl?: string): string[] {
  const { bodies, text } = readResult(data);
  const plain = data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : undefined;
  const own = (body?: Record<string, unknown>) => typeof body?.url === 'string' ? body.url : typeof body?.sourceUrl === 'string' ? body.sourceUrl : '';
  const derived = bodies.filter(body => body !== plain);
  const fetched = own(plain) || derived.map(own).find(Boolean) || pageUrl || '';
  const links = [
    ...(plain ? linksOn(plain, own(plain)) : []),
    ...derived.flatMap(body => linksOn(body, own(body) || fetched)),
    ...(text.length ? linksOn({ text: text.join('\n') }, fetched) : []),
  ];
  return [...new Set(links)].slice(0, PAGE_LINK_SCAN_LIMIT);
}

/** Files a page loads, not pages it cites. */
const ASSET = /\.(?:css|js|mjs|png|jpe?g|gif|svg|webp|avif|ico|bmp|woff2?|ttf|otf|eot|mp3|mp4|webm|zip)(?:[?#]|$)/i;

function linksOn(data: unknown, pageUrl: string): string[] {
  if (!data || typeof data !== 'object') return [];
  const record = data as Record<string, unknown>;
  const base = typeof record.url === 'string' ? record.url : typeof record.sourceUrl === 'string' ? record.sourceUrl : pageUrl;
  let baseHref = '';
  try { if (base) baseHref = collectedEvidenceUrl(base).href; } catch { baseHref = ''; }
  const listed = [record.links, record.pageLinks, record.citedLinks].flatMap(value => Array.isArray(value) ? value : []);
  const candidates: string[] = [];
  for (const item of listed) {
    if (typeof item === 'string') candidates.push(item);
    else if (item && typeof item === 'object') {
      const row = item as Record<string, unknown>;
      const value = row.url ?? row.href;
      if (typeof value === 'string') candidates.push(value);
    }
  }
  for (const [key, blob] of ['text', 'markdown', 'html', 'content'].map(name => [name, record[name]] as const)) {
    if (typeof blob !== 'string') continue;
    for (const match of blob.matchAll(/https:\/\/[^\s<>"')\]]+/gi)) candidates.push(trimEnd(match[0], '.,;:'));
    for (const match of blob.matchAll(/\bhref\s*=\s*(["'])([^"'<>]{1,2048})\1/gi)) candidates.push(match[2]);
    // Relative markdown link targets, as MCP page readers return them. HTML is not read this way: script code looks alike.
    if (key !== 'html') for (const match of blob.matchAll(/\]\(\s{0,16}((?:\.{0,2}\/)[^()\s]{0,2047})\s{0,16}\)/g)) candidates.push(match[1]);
  }
  const ids: string[] = [];
  for (const value of candidates) {
    const trimmed = value.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    let absolute = trimmed;
    if (base && !/^https?:\/\//i.test(trimmed)) {
      try { absolute = new URL(trimmed, base).href; } catch { continue; }
    }
    try {
      const url = collectedEvidenceUrl(absolute);
      const href = url.href.slice(0, 300);
      if (href !== baseHref && !ASSET.test(url.pathname)) ids.push(href);
    } catch { /* Unsafe, private, or credential links are not opened. */ }
  }
  return [...new Set(ids)];
}

type UpdatedTask<T extends HandoffTask> = Omit<T, 'duty' | 'sourceRef'> & HandoffTask;

export function applyExternalSearchDirective<T extends HandoffTask>(tasks: T[]): UpdatedTask<T>[] {
  return tasks.map(task => {
    if (!isExternalCollector(task.agentId) || !searchesExternal(task.sources) || task.duty === 'extract' || task.task.includes(EXTERNAL_SEARCH_DIRECTIVE)) return task;
    return { ...task, duty: 'search' as const, task: `${task.task} ${EXTERNAL_SEARCH_DIRECTIVE}`.slice(0, 3000) };
  });
}

export function extractTaskText(sourceRef: string, openedFromPage = false) {
  const follow = openedFromPage
    ? 'This page was opened from a link on a collected source. Capture every fact, quotation, date, name, and figure on it that bears on the mission. Do not open links found on this page.'
    : 'Capture every fact, quotation, date, name, and figure on it that bears on the mission. Return every public link cited on this page so each linked page is opened once and its information is captured.';
  return `Own only this source: ${sourceRef}. ${follow} Reuse the parent collector’s connected tools, search mediums, and the Mission Conductor’s applied Axiom Forge specification. Do not search for additional sources. When this source is finished, take the next source still waiting.`.slice(0, 3000);
}

function openReplicaTools(tasks: readonly HandoffTask[], agentId: string) {
  return tasks.filter(item => item.duty === 'extract' && item.agentId === agentId).map(item => item.toolId);
}

/**
 * Each parent opens at most 32 replicas. Sources beyond that wait until one of that parent's replicas finishes and is re-tasked.
 * Another parent keeps its own 32. Under TraceGrid split ops each half opens at most 16, only on its own tools.
 */
export function queueSourceReplicas<T extends HandoffTask>(tasks: T[], index: number, found: readonly string[], claimed: ReadonlySet<string> = new Set(), splitOps?: SplitOps): { tasks: UpdatedTask<T>[]; added: number; waiting: string[] } {
  const task = tasks[index];
  if (!task || task.duty === 'extract' || !isExternalCollector(task.agentId) || !searchesExternal(task.sources)) return { tasks, added: 0, waiting: [] as string[] };
  const owned = new Set<string>([...claimed, ...tasks.filter(item => item.duty === 'extract').map(item => item.sourceRef).filter((id): id is string => Boolean(id))]);
  const fresh = found.filter(id => !owned.has(id));
  const room = replicaRoom(openReplicaTools(tasks, task.agentId), task.toolId, splitOps);
  const accepted = fresh.slice(0, room);
  const replicas = accepted.map(sourceRef => ({ ...task, duty: 'extract' as const, sourceRef, task: extractTaskText(sourceRef) }));
  const next: UpdatedTask<T>[] = tasks.slice();
  next.splice(index + 1, 0, ...replicas);
  return { tasks: next, added: replicas.length, waiting: fresh.slice(room) };
}

/**
 * Links found on a collected page. One hop only: the caller does not pass links from a page that was itself opened from a
 * link. At most 25 of a page's links that are not already claimed, tasked or in `claimed` open or wait, so a page full of
 * navigation cannot queue hundreds of calls, and the next page from the same site still reaches links of its own.
 */
export function queuePageLinks<T extends HandoffTask>(tasks: T[], index: number, found: readonly string[], claimed: ReadonlySet<string> = new Set(), splitOps?: SplitOps): { tasks: UpdatedTask<T>[]; added: number; waiting: string[]; opened: string[] } {
  const task = tasks[index];
  if (!task || task.duty !== 'extract' || !isExternalCollector(task.agentId)) return { tasks, added: 0, waiting: [] as string[], opened: [] as string[] };
  const owned = new Set<string>([...claimed, ...tasks.filter(item => item.duty === 'extract').map(item => item.sourceRef).filter((id): id is string => Boolean(id))]);
  const fresh = found.filter(id => !owned.has(id)).slice(0, PAGE_LINK_LIMIT);
  const room = replicaRoom(openReplicaTools(tasks, task.agentId), task.toolId, splitOps);
  const accepted = fresh.slice(0, room);
  const replicas = accepted.map(sourceRef => ({ ...task, duty: 'extract' as const, sourceRef, task: extractTaskText(sourceRef, true) }));
  const next: UpdatedTask<T>[] = tasks.slice();
  next.splice(index + 1, 0, ...replicas);
  return { tasks: next, added: replicas.length, waiting: fresh.slice(room), opened: accepted };
}

/** The replica that just finished takes the next waiting source. The same tools and specification stay in place. */
export function retaskReplica<T extends HandoffTask>(task: T, sourceRef: string, openedFromPage = false): UpdatedTask<T> & { duty: 'extract'; sourceRef: string } {
  return { ...task, duty: 'extract', sourceRef, task: extractTaskText(sourceRef, openedFromPage) };
}
