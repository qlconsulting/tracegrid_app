import type { SourceId } from '../source-governance';
import type { AbstractMcpCategory } from './categories';
import type { GatewayResult } from './gateway';
import type { SourceReach } from './source-scope';

/**
 * A Mission Tool Map row as GRIDLOCK sees it: a tool, its category, and the Source Scope inputs it collects. Renderable
 * rows are connected and usable.
 */
export type CategoryToolRow = {
  key: string; toolId: string; name: string; provider: string; category: AbstractMcpCategory; renderable: boolean; agentIds: string[]; capability?: string;
  sources?: SourceId[]; reach?: SourceReach;
};

/** Reads the Mission Tool Map by category. GRIDLOCK finds tools only this way, so servers can change without a code edit. */
export interface MissionToolMapReader {
  rowsForCategories(categories: readonly AbstractMcpCategory[]): Promise<CategoryToolRow[]>;
}

export type CategoryBinding = {
  category: AbstractMcpCategory; priority: 'primary' | 'secondary'; active: CategoryToolRow[]; planned: CategoryToolRow[];
};
export type ToolBinding = {
  categories: CategoryBinding[];
  toolIds: string[];
  /** PASS: every category has a connected tool. PARTIAL: some have only planned servers or none, and a tool is usable. FAIL: nothing usable. */
  status: 'PASS' | 'PARTIAL' | 'FAIL';
};

// Account and health tools stay bound but are listed after the tools that collect.
// Words that name the provider's own service rather than anything it collects.
const SERVICE_SUBJECTS = new Set(['health', 'healthz', 'healthcheck', 'heartbeat', 'uptime', 'ping', 'account', 'accounts', 'billing', 'usage', 'credit',
  'credits', 'quota', 'quotas', 'status', 'feedback', 'login', 'logout',
  // The account's balance, plan, limits and keys, who it is, the server's own tools and the connection to it ("get_balance", "get_rate_limits",
  // "whoami", "list_tools", "check_connection", "api_key_info", "get_remaining_requests").
  'balance', 'plan', 'plans', 'subscription', 'subscriptions', 'limit', 'limits', 'remaining', 'key', 'whoami', 'tool', 'tools', 'connection', 'connectivity']);
// Words that may stand beside a service subject without naming something collected ("get current credits", "session status",
// "usage stats", "billing history", "check crawl status").
const SERVICE_WORDS = new Set(['get', 'check', 'show', 'fetch', 'list', 'read', 'view', 'query', 'submit', 'send', 'manage', 'my', 'current', 'remaining',
  'api', 'service', 'server', 'system', 'info', 'details', 'settings', 'plan', 'plans', 'stats', 'statistics', 'history', 'index', 'balance', 'limit', 'limits',
  'rate', 'user', 'me', 'whoami', 'sign', 'in', 'out', 'log', 'and', 'the', 'a', 'of', 'for', 'pool', 'pools',
  'agent', 'actor', 'deep', 'test', 'keys']);
// Subjects that name the provider's own account whatever brand precedes them ("Acme billing history", "Paperguide account
// usage"). "Account" alone does not: "twitter account info" collects.
const ACCOUNT_SUBJECTS = new Set(['billing', 'usage', 'credit', 'credits', 'quota', 'quotas', 'balance']);
// The provider's own work queue: a job, run or session and what it is doing ("deep research status", "check crawl status").
const QUEUE_WORDS = new Set(['job', 'jobs', 'task', 'tasks', 'run', 'runs', 'session', 'sessions', 'request', 'requests', 'batch', 'operation', 'process',
  'workflow', 'queue', 'sync', 'build', 'deployment', 'research', 'crawl', 'scrape', 'extraction', 'export', 'import', 'upload', 'download', 'render',
  'generation', 'analysis', 'transcription', 'conversion']);
const serviceWord = (word: string) => SERVICE_SUBJECTS.has(word) || SERVICE_WORDS.has(word) || QUEUE_WORDS.has(word);
// Verbs that only stop or clean up work, whatever they act on.
const STOPPING = new Set(['abort', 'cancel', 'delete', 'remove', 'login', 'logout']);

// Tool names come back in every sort, every mission and every coverage check, so each is judged once; the cache stays small for a server that runs
// for months (it is cleared when it holds 20,000 names).
const HOUSEKEEPING_SEEN = new Map<string, boolean>();
/**
 * A tool that serves the provider's own account, health or work queue rather than collecting: health, ping, abort, cancel,
 * delete, remove, account, billing, usage, credit, quota, status, feedback, login, logout. Only the tool's own name counts,
 * not its provider or a price note after a middle dot ("· 25 credits"). A housekeeping word that qualifies something the
 * tool collects ("get aviation status", "health signals", "twitter account lookup") does not make it housekeeping.
 */
export function housekeeping(name: string): boolean {
  const seen = HOUSEKEEPING_SEEN.get(name);
  if (seen !== undefined) return seen;
  const result = judgedHousekeeping(name);
  if (HOUSEKEEPING_SEEN.size >= 20_000) HOUSEKEEPING_SEEN.clear();
  HOUSEKEEPING_SEEN.set(name, result);
  return result;
}
function judgedHousekeeping(name: string): boolean {
  const own = name.slice(name.lastIndexOf(':') + 1).split('\u00b7')[0];
  // Each word, and whether it came from a capitalized or camel-case name ("ViralSky", "Paperguide").
  const parts = own.split(/[^A-Za-z0-9]+/).filter(Boolean).flatMap(token => {
    const split = token.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(' ');
    return split.map(word => ({ word, brand: /^[A-Z]/.test(token) && /[a-z]/.test(token) }));
  });
  const words = parts.map(part => part.word);
  if (words.some(word => STOPPING.has(word))) return true;
  const service = (part: string[]) => part.some(word => SERVICE_SUBJECTS.has(word)) && part.every(serviceWord);
  if (service(words)) return true;
  // A provider's brand may stand in the name: its first word, or a capitalized name anywhere ("firecrawl check crawl status",
  // "Read ViralSky credits"). The rest counts when it is about a job or the provider's own account.
  const ownService = (rest: string[]) => service(rest) && rest.some(word => QUEUE_WORDS.has(word) || ACCOUNT_SUBJECTS.has(word));
  if (words.length >= 2 && !serviceWord(words[0]) && ownService(words.slice(1))) return true;
  const brand = parts.map((part, index) => part.brand && !serviceWord(part.word) ? index : -1).filter(index => index >= 0);
  return brand.length > 0 && brand.length <= 2 && brand[brand.length - 1] - brand[0] === brand.length - 1
    && ownService(words.filter((_word, index) => !brand.includes(index)));
}
const byUsefulness = (left: CategoryToolRow, right: CategoryToolRow) =>
  Number(housekeeping(left.key)) - Number(housekeeping(right.key)) || left.key.localeCompare(right.key);

export async function bindTools(result: GatewayResult, reader: MissionToolMapReader): Promise<ToolBinding> {
  const wanted = result.categories.map(item => item.category);
  if (!wanted.length) return { categories: [], toolIds: [], status: 'FAIL' };
  const rows = await reader.rowsForCategories(wanted);
  const categories = result.categories.map(item => {
    const inCategory = rows.filter(row => row.category === item.category).sort(byUsefulness);
    return { category: item.category, priority: item.priority, active: inCategory.filter(row => row.renderable && row.agentIds.length), planned: inCategory.filter(row => !row.renderable) };
  });
  const toolIds = [...new Set(categories.flatMap(item => item.active.map(row => row.toolId)))];
  const everyActive = categories.every(item => item.active.length);
  // FAIL means nothing usable. A category with no row at all, beside one with usable tools, is PARTIAL.
  return { categories, toolIds, status: everyActive ? 'PASS' : toolIds.length ? 'PARTIAL' : 'FAIL' };
}

/** An in-memory Mission Tool Map, for tests and for runs without Teable. */
export function memoryToolMap(rows: CategoryToolRow[]): MissionToolMapReader {
  return { rowsForCategories: async categories => rows.filter(row => categories.includes(row.category)) };
}
