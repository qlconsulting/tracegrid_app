import { EQUIBLES_TOOLS, EQUIBLES_ACCOUNT_TOOLS, EQUIBLES_DERIVED_TOOLS, EQUIBLES_PROBE } from '../equibles-provider';
import { WORLD_MONITOR_TOOLS, WORLD_MONITOR_DERIVED, WORLD_MONITOR_METADATA } from '../worldmonitor-provider';
import { unauthorizedSources } from '../agent-contracts';
import { NATIVE_MAP_TOOLS } from '../native-fact-check';
import { providerAccountTool } from '../provider-account-tools';
import { sourceIds, type SourceId } from '../source-governance';
import { housekeeping } from './binding';
import { serverIdFromKey } from './taxonomy';

/** The Mission Tool Map's Source Scope fields. The ids are fixed at creation so the app writes them like the other fields. */
export const SOURCE_SCOPE_FIELD = { id: 'fldSourceScopeInput', name: 'Source_Scope', dbFieldName: 'Source_Scope' } as const;
export const SOURCE_REACH_FIELD = { id: 'fldSourceScopeReach', name: 'Source_Reach', dbFieldName: 'Source_Reach' } as const;

/** The Source Scope inputs as the intake screen labels them, in `sourceIds` order. The table stores these labels. */
export const SOURCE_LABELS: Readonly<Record<SourceId, string>> = {
  facebook: 'Facebook', instagram: 'Instagram', x: 'X', threads: 'Threads', bluesky: 'Bluesky', tiktok: 'TikTok', youtube: 'YouTube',
  linkedin: 'LinkedIn', reddit: 'Reddit', snapchat: 'Snapchat', pinterest: 'Pinterest', discord: 'Discord', telegram: 'Telegram',
  whatsapp: 'WhatsApp', signal: 'Signal', twitch: 'Twitch', mastodon: 'Mastodon', wechat: 'WeChat', weibo: 'Weibo', vk: 'VK', line: 'LINE',
  'us-media': 'US national media', 'foreign-media': 'Foreign national media', 'us-local': 'US local media', 'foreign-local': 'Foreign local media',
  'think-tanks': 'Think tanks', academic: 'Academic journals', web: 'Web', intelligence: 'Intelligence reports',
  'us-government': 'US government releases', 'foreign-government': 'Foreign government releases', 'media-journals': 'Media & industry journals',
};
export const SOURCE_SCOPE_CHOICES: readonly string[] = sourceIds.map(id => SOURCE_LABELS[id]);

/** Direct: built for that platform or source class. Broad: a general web collector that reaches the input's public pages. */
export type SourceReach = 'direct' | 'broad';
export const SOURCE_REACH_LABELS: Readonly<Record<SourceReach, string>> = { direct: 'Direct', broad: 'Broad' };
export const SOURCE_REACH_CHOICES: readonly string[] = [SOURCE_REACH_LABELS.direct, SOURCE_REACH_LABELS.broad];

/** Inputs that name a class of publisher rather than a platform. A general web collector serves each of them beside any direct tool. */
export const VAGUE_SOURCES: readonly SourceId[] = ['think-tanks', 'web', 'intelligence', 'us-government', 'foreign-government', 'media-journals'];

/** TraceGrid does not collect these private channels, so GRIDLOCK binds no tool for them even when a tool names one. */
export const unassignableSource = (source: SourceId) => (unauthorizedSources as readonly string[]).includes(source);

export type SourceSubject = { key: string; providerId?: string; remoteName?: string; name?: string; capability?: string };
export type SourceMapping = { sources: SourceId[]; reach?: SourceReach };

const NEWS: readonly SourceId[] = ['us-media', 'foreign-media', 'us-local', 'foreign-local', 'media-journals'];
/** Everything a general web collector can open: public news and research sites, and social networks whose pages are public. */
const OPEN_WEB: readonly SourceId[] = ['mastodon', 'weibo', 'vk', ...NEWS, 'think-tanks', 'academic', 'web', 'intelligence', 'us-government', 'foreign-government'];

// A platform named in a tool's own name. Private messaging needs authorization, so no word maps to it.
const PLATFORM_WORDS: Readonly<Record<string, SourceId>> = {
  facebook: 'facebook', fb: 'facebook', instagram: 'instagram', insta: 'instagram', twitter: 'x', x: 'x', tweet: 'x', tweets: 'x',
  threads: 'threads', bluesky: 'bluesky', bsky: 'bluesky', tiktok: 'tiktok', youtube: 'youtube', linkedin: 'linkedin',
  reddit: 'reddit', subreddit: 'reddit', snapchat: 'snapchat', pinterest: 'pinterest', telegram: 'telegram', twitch: 'twitch',
  mastodon: 'mastodon', weibo: 'weibo', vk: 'vk', vkontakte: 'vk',
};
// Tools that make or change something rather than read a source.
const MAKES = new Set(['create', 'update', 'delete', 'save', 'unsave', 'upload', 'schedule', 'trigger', 'publish', 'send', 'generate', 'host', 'manage', 'set', 'add', 'remove', 'clone', 'dub', 'narrate', 'synthesize']);

type Rule = { providers: readonly string[]; tools: RegExp; sources: readonly SourceId[]; reach: SourceReach };
/** Providers whose tools name no platform. Each rule lists the reviewed tools that collect, and nothing else. */
const RULES: readonly Rule[] = [
  { providers: ['rtrvr-mcp'], tools: /^(cloud_scrape|cloud_agent|scrape|agent)$/, sources: OPEN_WEB, reach: 'broad' },
  { providers: ['rtrvr-api'], tools: /^agent$/, sources: OPEN_WEB, reach: 'broad' },
  { providers: ['notte-mcp'], tools: /^browser_(scrape|observe|screenshot)$/, sources: OPEN_WEB, reach: 'broad' },
  { providers: ['customjs-mcp'], tools: /^customjs_(scrape_html|screenshot)$/, sources: OPEN_WEB, reach: 'broad' },
  { providers: ['customjs-api'], tools: /^(scrape|screenshot)$/, sources: OPEN_WEB, reach: 'broad' },
  { providers: ['search1api-mcp'], tools: /^(search|crawl|sitemap)$/, sources: OPEN_WEB, reach: 'broad' },
  { providers: ['search1api-mcp'], tools: /^news$/, sources: NEWS, reach: 'direct' },
  { providers: ['search1api-mcp'], tools: /^trending$/, sources: ['web'], reach: 'broad' },
  { providers: ['exa-mcp', 'parallel-search-mcp', 'keenable-mcp', 'keenable-api', 'perplexity-mcp', 'tavily-mcp'], tools: /./, sources: OPEN_WEB, reach: 'broad' },
  { providers: ['crawlbase-mcp'], tools: /^crawl/, sources: OPEN_WEB, reach: 'broad' },
  { providers: ['brightdata-mcp'], tools: /^(search_engine(_batch)?|scrape_(as_markdown|as_html|batch)|extract)$/, sources: OPEN_WEB, reach: 'broad' },
  { providers: ['apify-business-mcp'], tools: /^apify--(rag-web-browser|web-fetch)$/, sources: OPEN_WEB, reach: 'broad' },
  { providers: ['scrapecreators-mcp'], tools: /^v1_google_search$/, sources: OPEN_WEB, reach: 'broad' },
  { providers: ['brave-search-api'], tools: /^web-search$/, sources: OPEN_WEB, reach: 'broad' },
  { providers: ['brave-search-api'], tools: /^news-search$/, sources: NEWS, reach: 'direct' },
  { providers: ['brave-search-api'], tools: /^video-search$/, sources: ['youtube'], reach: 'broad' },
  { providers: ['brave-search-api'], tools: /^(image|place)-search$/, sources: ['web'], reach: 'broad' },
  { providers: ['newsmcp'], tools: /^(news|get_story|check_coverage)$/, sources: ['us-media', 'foreign-media'], reach: 'direct' },
  { providers: ['newzai'], tools: /^(search_news|get_news_headlines|get_news_by_category|get_full_article|get_related_news)$/, sources: ['us-media', 'foreign-media', 'us-local', 'foreign-local'], reach: 'direct' },
  { providers: ['google-fact-check-api'], tools: /./, sources: ['us-media', 'foreign-media'], reach: 'direct' },
  { providers: ['pubmed-mcp'], tools: /^pubmed_(search_articles|fetch_articles|fetch_fulltext|find_related|lookup_citation|europepmc_search|europepmc_fetch)$/, sources: ['academic'], reach: 'direct' },
  { providers: ['springer-meta-api', 'springer-openaccess-api', 'arxiv-api'], tools: /./, sources: ['academic'], reach: 'direct' },
  { providers: ['paperguide-api', 'paperguide-mcp'], tools: /search|paper|read|fetch/, sources: ['academic'], reach: 'direct' },
  { providers: ['fbi-crime-mcp', 'fbi-cde-mcp', 'govinfo-mcp', 'legismcp'], tools: /./, sources: ['us-government'], reach: 'direct' },
  { providers: ['off-nadir-delta-mcp'], tools: /^(get_world_brief|ask_analyst|get_analyst_job|query_developments|get_event_thread|query_signals|assess_signal|search_entities|get_entity)$/, sources: ['intelligence'], reach: 'direct' },
  { providers: ['connectsafely-mcp', 'connectsafely-api', 'chooseflow-mcp'], tools: /search|profile|compan|group|school|people|person/, sources: ['linkedin'], reach: 'direct' },
];
/** Servers that are registered but not connected yet, by what they would collect once an administrator connects them. */
const PLANNED: Readonly<Record<string, SourceMapping>> = {
  'world-intel-mcp': { sources: ['intelligence'], reach: 'direct' },
  'census-mcp': { sources: ['us-government'], reach: 'direct' },
  'fbi-nibrs-mcp': { sources: ['us-government'], reach: 'direct' },
  'arxiv-mcp': { sources: ['academic'], reach: 'direct' },
  'google-scholar-mcp': { sources: ['academic'], reach: 'direct' },
  'linkedin-session-mcp': { sources: ['linkedin'], reach: 'direct' },
};

export const sourceWords = (text: string) => text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const ordered = (sources: readonly SourceId[]) => sourceIds.filter(id => sources.includes(id));

/** The Source Scope inputs a Mission Tool Map row collects, and how it reaches them. Account, housekeeping and making tools collect none. */
export function sourceScopeFor(subject: SourceSubject): SourceMapping {
  if (subject.key.startsWith('registry:')) {
    const planned = PLANNED[subject.key.slice('registry:'.length)];
    return planned ? { sources: ordered(planned.sources), reach: planned.reach } : { sources: [] };
  }
  const remote = subject.remoteName || subject.key.split(':').slice(1).join(':');
  const name = subject.name || remote;
  if (!remote || housekeeping(remote) || housekeeping(name) || providerAccountTool({ remoteName: remote, title: name })) return { sources: [] };
  const providerId = subject.providerId || serverIdFromKey(subject.key) || NATIVE_MAP_TOOLS.find(tool => tool.key === subject.key)?.providerId;
  if (providerId === 'equibles-mcp') {
    if (!EQUIBLES_TOOLS.includes(remote) || EQUIBLES_ACCOUNT_TOOLS.has(remote) || EQUIBLES_DERIVED_TOOLS.has(remote) || remote === EQUIBLES_PROBE || remote === 'GetMarketHolidayCalendar') return { sources: [] };
    const government = ['GetCftcPositioning', 'GetLatestCftcPositioning', 'SearchCftcMarkets', 'GetGovernmentContracts', 'GetTopGovernmentContractors', 'GetFdaAdvisoryCommitteeMeetings', 'GetCongressionalTrades', 'GetMarketWideCongressionalActivity', 'GetMemberTrades', 'GetMemberNetWorth', 'SearchCongressMembers', 'GetFinancialStatement', 'GetFinancialFact', 'CompareFinancialFact', 'GetFormDOfferings', 'GetForm144ProposedSales', 'GetInsiderTransactions', 'GetFundNcenReports', 'GetInvestmentAdviser', 'SearchInvestmentAdvisers'];
    if (government.includes(remote)) return { sources: ['us-government'], reach: 'direct' };
    if (['ListFilings', 'SearchDocument', 'SearchDocuments', 'ReadDocumentLines'].includes(remote)) return { sources: ordered(['intelligence', 'us-government']), reach: 'direct' };
    return { sources: ['intelligence'], reach: 'direct' };
  }
  if (providerId === 'worldmonitor') {
    if (!WORLD_MONITOR_TOOLS.includes(remote) || WORLD_MONITOR_DERIVED.has(remote) || WORLD_MONITOR_METADATA.has(remote) || remote.startsWith('search_flight')) return { sources: [] };
    if (remote === 'list_x_feed') return { sources: ['x'], reach: 'direct' };
    if (remote === 'get_social_velocity') return { sources: ['reddit'], reach: 'direct' };
    if (['get_news_intelligence', 'get_news_clusters', 'get_keyword_spikes'].includes(remote)) return { sources: ordered(['us-media', 'foreign-media']), reach: 'direct' };
    return { sources: ['intelligence'], reach: 'direct' };
  }
  const words = new Set([...sourceWords(remote), ...sourceWords(name)]);
  if ([...words].some(word => MAKES.has(word))) return { sources: [] };
  const platforms = [...words].flatMap(word => PLATFORM_WORDS[word] ? [PLATFORM_WORDS[word]] : []);
  if (platforms.length) return { sources: ordered(platforms), reach: 'direct' };
  const rule = RULES.find(item => item.providers.includes(providerId ?? '') && item.tools.test(remote));
  return rule ? { sources: ordered(rule.sources), reach: rule.reach } : { sources: [] };
}

/** Search tools lead, then readers of a named page, profile or brief; sub-resources such as comments or followers come last. */
export function collectionRank(name: string): number {
  const words = sourceWords(name);
  let rank = words.includes('search') ? 3 : words.some(word => /^(fetch|get|read|scrape|crawl|extract|news|headlines|story|brief|query|lookup|agent|observe)$/.test(word)) ? 2 : 1;
  if (words.some(word => /^(comments?|replies|followers|following|song|shop|products?|reviews?|embed|highlights?|typeahead|suggestions|count|audio|region|live|showcase|audience|sponsors)$/.test(word))) rank -= 1;
  return rank;
}

export const sourceLabels = (sources: readonly SourceId[]) => ordered(sources).map(id => SOURCE_LABELS[id]);

/** Reads a stored Source_Scope cell: Teable returns a multiple select as an array or as its JSON text. Labels and ids are both accepted. */
export function parseSourceScope(value: unknown): SourceId[] {
  let items: unknown = value;
  if (typeof value === 'string') {
    try { items = JSON.parse(value); } catch { items = value.split(','); }
  }
  if (!Array.isArray(items)) return [];
  const wanted = new Set(items.map(item => String(item).trim()));
  return sourceIds.filter(id => wanted.has(id) || wanted.has(SOURCE_LABELS[id]));
}

export function parseSourceReach(value: unknown): SourceReach | undefined {
  const text = String(value ?? '').trim().toLowerCase();
  return text === 'direct' || text === 'broad' ? text : undefined;
}
