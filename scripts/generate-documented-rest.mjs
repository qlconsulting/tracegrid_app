import { readFileSync, writeFileSync } from 'node:fs';

const doc = readFileSync('docs/agents/direct-api-instructions.md', 'utf8');
const section = (heading) => {
  const start = doc.indexOf(heading);
  if (start < 0) throw new Error(`missing ${heading}`);
  const rest = doc.slice(start + heading.length);
  const next = rest.search(/\n## /);
  return next < 0 ? rest : rest.slice(0, next);
};

const empty = { type: 'object', properties: {}, additionalProperties: false };
const text = (max = 4000) => ({ type: 'string', minLength: 1, maxLength: max });
function objectSchema(properties, required = [], loose = false) {
  return { type: 'object', maxProperties: loose ? 40 : undefined, properties, required, additionalProperties: loose };
}
function clean(schema) {
  if (schema.maxProperties === undefined) delete schema.maxProperties;
  return schema;
}

function remoteName(method, path) {
  const slug = path.replace(/[{}]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${method.toLowerCase()}-${slug}`.slice(0, 100);
}
function pathKeys(path) {
  return [...path.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map(match => match[1]);
}
function titleFrom(line, path) {
  const text = line.replace(/`[^`]+`/g, '').replace(/\s+/g, ' ').replace(/^[- ]*/, '').trim();
  const sentence = text.split('. ')[0]?.replace(/\.$/, '').trim();
  const title = (sentence && sentence.length > 8 ? sentence : path).slice(0, 160);
  return title || path;
}

function tool(method, path, title, { query = [], required = [], properties = {}, loose = false, probe = false, effect } = {}) {
  const keys = pathKeys(path);
  const props = { ...properties };
  for (const key of keys) if (!props[key]) props[key] = text(200);
  const must = [...new Set([...keys, ...required])];
  const schema = clean(Object.keys(props).length || loose ? objectSchema(props, must, loose) : empty);
  const apiEffect = effect ?? (method === 'GET' || method === 'HEAD' ? 'read' : method === 'DELETE' || method === 'PATCH' ? 'write' : 'unknown');
  if ((apiEffect === 'read') !== (method === 'GET' || method === 'HEAD')) throw new Error(`${method} ${path} effect ${apiEffect}`);
  if (probe && (must.length || apiEffect !== 'read')) throw new Error(`probe ${path} is not an empty GET`);
  return {
    remoteName: remoteName(method, path),
    title: title.slice(0, 160),
    inputSchema: schema,
    effect: apiEffect,
    approvedForHarmlessTest: probe,
    api: { method, path, queryKeys: query, sendJsonBody: !['GET', 'HEAD'].includes(method), ...(keys.length ? { pathKeys: keys } : {}) },
  };
}

function bullets(text, { stopHeading } = {}) {
  const body = stopHeading ? text.slice(0, text.indexOf(stopHeading)) : text;
  const out = [];
  let skip = false;
  for (const line of body.split(/\n/)) {
    if (/^### company-monitoring/.test(line) || /^### Platform endpoints/.test(line)) skip = true;
    else if (/^### /.test(line)) skip = false;
    if (skip || /\(deprecated\)/i.test(line)) continue;
    const found = [...line.matchAll(/`(GET|POST|PUT|PATCH|DELETE|HEAD) ([^`]+)`/g)];
    if (!line.startsWith('- ') || !found.length) continue;
    for (const match of found) out.push({ method: match[1], path: match[2].trim(), title: titleFrom(line, match[2].trim()), line });
  }
  return out;
}

function unique(tools, id) {
  const seen = new Set();
  tools = tools.filter(item => {
    const key = `${item.api.method} ${item.api.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const names = new Set();
  for (const item of tools) {
    if (names.has(item.remoteName)) throw new Error(`${id} duplicate ${item.remoteName}`);
    names.add(item.remoteName);
    if (!/^[a-zA-Z0-9_.-]{1,100}$/.test(item.remoteName)) throw new Error(`${id} bad name ${item.remoteName}`);
  }
  return tools.sort((left, right) => Number(right.approvedForHarmlessTest) - Number(left.approvedForHarmlessTest));
}

const providers = {};

providers['tavily-api'] = unique([
  tool('GET', '/usage', 'Tavily credit totals for the current period', { probe: true }),
  tool('POST', '/search', 'Search', { required: ['query'], properties: { query: text(400), search_depth: { type: 'string', enum: ['advanced', 'basic', 'fast', 'ultra-fast'] }, topic: { type: 'string', enum: ['general', 'news', 'finance'] }, time_range: { type: 'string', enum: ['day', 'week', 'month', 'year', 'd', 'w', 'm', 'y'] } }, loose: true }),
  tool('POST', '/extract', 'Extract', { required: ['urls'], properties: { urls: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'string', maxLength: 2000 } }, extract_depth: { type: 'string', enum: ['basic', 'advanced'] } }, loose: true }),
  tool('POST', '/map', 'Map a site before crawl', { required: ['url'], properties: { url: text(2000) }, loose: true }),
  tool('POST', '/crawl', 'Crawl', { required: ['url'], properties: { url: text(2000), extract_depth: { type: 'string', enum: ['basic', 'advanced'] }, format: { type: 'string', enum: ['markdown', 'text'] } }, loose: true }),
  tool('POST', '/research', 'Research', { required: ['input'], properties: { input: text(4000), model: { type: 'string', enum: ['mini', 'pro', 'auto'] } }, loose: true }),
  tool('GET', '/research/{request_id}', 'Read a research task'),
  tool('POST', '/feedback', 'Send feedback', { loose: true }),
  tool('POST', '/logs', 'Per-request logs', { loose: true }),
  tool('POST', '/org-usage', 'Organization usage', { required: ['organization_name'], properties: { organization_name: text(200) }, loose: true }),
], 'tavily-api');

providers['parallel-api'] = unique([
  tool('POST', '/v1/search', 'Search', { required: ['search_queries'], properties: { search_queries: { type: 'array', minItems: 1, maxItems: 5, items: text(200) }, objective: text(2000), mode: { type: 'string', enum: ['turbo', 'fast', 'basic', 'advanced'] } }, loose: true }),
  tool('POST', '/v1/extract', 'Extract pages', { required: ['urls'], properties: { urls: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'string', maxLength: 2000 } } }, loose: true }),
], 'parallel-api');

const off = section('## Off-Nadir Delta (official REST)');
const offReads = off.slice(off.indexOf('### Reads'));
providers['off-nadir-delta-api'] = unique(bullets(offReads, { stopHeading: '### Off a normal mission' }).map(item => tool(item.method, item.path, item.title, { probe: item.path === '/api/v1/version', loose: item.method !== 'GET' })), 'off-nadir-delta-api');

providers['tubeonai-api'] = unique([
  tool('GET', '/api/developer/v1/usage', 'Usage stats', { probe: true }),
  tool('GET', '/api/developer/v1/usage/credits', 'Credit balance'),
  tool('GET', '/api/developer/v1/summaries', 'List summaries'),
  tool('GET', '/api/developer/v1/summaries/{id}', 'Check one summary'),
  tool('POST', '/api/developer/v1/summaries', 'Create a summary', { required: ['url'], properties: { url: text(2000), type: { type: 'string', enum: ['youtube', 'article', 'document', 'rumble'] } }, loose: true }),
  tool('POST', '/api/developer/v1/repurpose', 'Repurpose an existing summary', { required: ['summary_id'], properties: { summary_id: text(200), format: { type: 'string', enum: ['linkedin', 'twitter', 'blog', 'email', 'bullet_points', 'custom'] } }, loose: true }),
], 'tubeonai-api');

const pearch = section('## Pearch (official REST)');
providers['pearch-api'] = unique(bullets(pearch, { stopHeading: '### Off a normal mission' })
  .filter(item => !['/v1/user', '/v1/delete_jobs', '/v1/upsert_jobs'].includes(item.path))
  .map(item => tool(item.method, item.path, item.title, { probe: item.path === '/v1/api_keys/capabilities', loose: item.method !== 'GET' })), 'pearch-api');

const news = section('## NewsAPI.ai (official REST)');
const newsTools = { event: [], analytics: [] };
for (const item of bullets(news)) {
  const host = item.line.includes('analytics.eventregistry.org') ? 'analytics' : 'event';
  const path = host === 'analytics' ? `/api/v1${item.path}` : item.path;
  const extra = path.endsWith('/annotate') ? { query: ['text'], required: ['text'], properties: { text: text(8000) } } : path.endsWith('/minuteStreamArticles') ? { query: ['recentActivityArticlesMaxArticleCount', 'recentActivityArticlesNewsUpdatesAfterUri', 'recentActivityArticlesBlogUpdatesAfterUri', 'recentActivityArticlesPrUpdatesAfterUri'], properties: { recentActivityArticlesMaxArticleCount: { type: 'integer', minimum: 1, maximum: 2000 }, recentActivityArticlesNewsUpdatesAfterUri: text(500), recentActivityArticlesBlogUpdatesAfterUri: text(500), recentActivityArticlesPrUpdatesAfterUri: text(500) } } : {};
  newsTools[host].push(tool(item.method, path, item.title, extra));
}
providers['newsapi-ai'] = unique(newsTools.event, 'newsapi-ai');
providers['newsapi-ai-analytics'] = unique(newsTools.analytics, 'newsapi-ai-analytics');

const exaReads = new Set(['/search', '/contents', '/answer']);
const exa = section('## Exa (official REST)');
providers['exa-api'] = unique(bullets(exa).filter(item => {
  if (item.path === '/findSimilar' || item.path.startsWith('/v0/webhooks') || item.path.includes('/imports')) return false;
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(item.method) && !exaReads.has(item.path)) return false;
  return !item.path.startsWith('/v0/websets') || item.method === 'GET';
}).map(item => tool(item.method, item.path, item.title, { loose: item.method !== 'GET' })), 'exa-api');

const equibles = section('## Equibles');
const equiblesReads = equibles.slice(equibles.indexOf('### Reads'));
providers['equibles-api'] = unique(bullets(equiblesReads, { stopHeading: '### Off a normal mission' }).filter(item => item.method === 'GET').map(item => tool(item.method, item.path, item.title)), 'equibles-api');

providers['brightdata-api'] = unique([
  tool('GET', '/dca/collectors_list', 'List Scraper Studio scrapers', { probe: true }),
  tool('POST', '/datasets/v3/scrape', 'Synchronous scrape', { query: ['dataset_id'], properties: { dataset_id: text(200) }, loose: true }),
  tool('POST', '/datasets/v3/trigger', 'Asynchronous scrape', { query: ['dataset_id'], properties: { dataset_id: text(200) }, loose: true }),
  tool('GET', '/datasets/v3/progress/{snapshot_id}', 'Async scrape progress'),
  tool('GET', '/datasets/v3/snapshot/{snapshot_id}', 'Download an async snapshot'),
  tool('POST', '/request', 'Web Unlocker or SERP request', { loose: true }),
  tool('POST', '/datasets/search/{dataset_id}', 'Dataset Marketplace search', { loose: true }),
  tool('POST', '/datasets/filter', 'Dataset Marketplace bulk filter', { loose: true }),
], 'brightdata-api');

providers['apollo-api'] = unique([
  tool('GET', '/api/v1/auth/health', 'Test the Apollo key', { probe: true }),
  tool('POST', '/api/v1/people/match', 'Match a person', { loose: true }),
  tool('POST', '/api/v1/people/bulk_match', 'Bulk match people', { loose: true }),
  tool('GET', '/api/v1/organizations/enrich', 'Enrich one organization', { loose: false }),
  tool('POST', '/api/v1/organizations/bulk_enrich', 'Bulk enrich organizations', { loose: true }),
  tool('POST', '/api/v1/mixed_people/api_search', 'Search people', { loose: true }),
  tool('POST', '/api/v1/mixed_companies/search', 'Search companies', { loose: true }),
  tool('GET', '/api/v1/organizations/{organization_id}/job_postings', 'Organization job postings'),
  tool('GET', '/api/v1/organizations/{id}', 'Read one organization'),
  tool('GET', '/api/v1/people/{id}', 'Read one person'),
  tool('POST', '/api/v1/news_articles/search', 'Search news articles', { loose: true }),
  tool('POST', '/api/v1/accounts/search', 'Search saved accounts', { loose: true }),
  tool('GET', '/api/v1/accounts/{id}', 'Read one account'),
  tool('GET', '/api/v1/account_stages', 'List account stages'),
  tool('POST', '/api/v1/contacts/search', 'Search saved contacts', { loose: true }),
  tool('GET', '/api/v1/contacts/{contact_id}', 'View a contact'),
  tool('GET', '/api/v1/contact_stages', 'List contact stages'),
  tool('GET', '/api/v1/users/search', 'Search users'),
  tool('GET', '/api/v1/users/api_profile', 'Read the acting user'),
  tool('POST', '/api/v1/usage_stats/api_usage_stats', 'API usage stats', { loose: true }),
  tool('POST', '/api/v1/usage_stats/credit_usage_stats', 'Credit usage stats', { loose: true }),
  tool('GET', '/api/v1/webhook_result/{request_id}', 'Read a webhook result'),
], 'apollo-api');

const world = section('## World Monitor');
providers['worldmonitor-api'] = unique([
  tool('GET', '/api/health', 'Freshness of registered seed keys', { probe: true }),
  tool('GET', '/api/version', 'Latest desktop release'),
  tool('GET', '/api/geo', 'Geo-IP country for the caller'),
  tool('GET', '/api/reverse-geocode', 'Lat/lon to nearest country and city'),
  ...bullets(world, { stopHeading: '### Platform endpoints' }).filter(item => item.method === 'GET').map(item => tool(item.method, item.path, item.title)),
], 'worldmonitor-api');

const leadQuery = {
  '/v1/people/search': ['keywords', 'limit', 'count', 'cursor', 'reveal_email'],
  '/v1/companies/search': ['limit', 'count', 'cursor'],
  '/v1/companies/count': [],
  '/v1/companies/{domain}/people': ['limit', 'cursor'],
  '/v1/people/enrich': ['linkedin_url', 'email', 'phone', 'person_id', 'reveal_email'],
  '/v1/people/phone': ['linkedin_url', 'email', 'phone', 'person_id'],
  '/v1/companies/enrich': ['domain', 'linkedin_url'],
  '/v2/people/email/work': ['linkedin_url', 'email', 'phone', 'person_id'],
  '/v2/people/email/personal': ['linkedin_url', 'email', 'phone', 'person_id'],
  '/v2/people/phone': ['linkedin_url', 'email', 'phone', 'person_id'],
  '/v2/people/reverse': ['email', 'phone'],
  '/v1/filters': [],
  '/v1/filters/people': [],
  '/v1/filters/companies': [],
  '/v1/enums': [],
  '/v1/enums/{name}': ['q', 'limit'],
  '/coverage': [],
};
const leadTitles = {
  '/v1/people/search': 'Search people',
  '/v1/companies/search': 'Search companies',
  '/v1/companies/count': 'Count companies',
  '/v1/companies/{domain}/people': 'People at one company',
  '/v1/people/enrich': 'Enrich one person',
  '/v1/people/phone': 'Phone numbers for one person',
  '/v1/companies/enrich': 'Enrich one company',
  '/v2/people/email/work': 'Current work email',
  '/v2/people/email/personal': 'Personal email',
  '/v2/people/phone': 'Phone numbers',
  '/v2/people/reverse': 'Reverse lookup',
  '/v1/filters': 'List filters',
  '/v1/filters/people': 'People filters',
  '/v1/filters/companies': 'Company filters',
  '/v1/enums': 'List enums',
  '/v1/enums/{name}': 'Find an enum value',
  '/coverage': 'Dataset coverage',
};
providers['leadocean-api'] = unique(Object.keys(leadQuery).map(path => {
  const query = leadQuery[path];
  const properties = Object.fromEntries(query.map(name => [name, name === 'limit' ? { type: 'integer', minimum: 1, maximum: 10000 } : name === 'count' || name === 'reveal_email' ? { type: 'boolean' } : text(500)]));
  if (path === '/v1/enums/{name}') properties.name = { type: 'string', enum: ['industry', 'company_type', 'employee_range', 'funding_type', 'job_function', 'job_level', 'continent', 'sales_region', 'country', 'seniority', 'email_type', 'reachable', 'email_status', 'tech_category', 'naics_sector'] };
  return tool('GET', path, leadTitles[path], { query, properties, probe: path === '/coverage' });
}), 'leadocean-api');

providers['altgen-api'] = unique([
  tool('POST', '/v1/scraper/scan', 'Scan a page', { required: ['url'], properties: { url: text(2000) } }),
  tool('POST', '/v1/images/generate', 'Generate images', { required: ['url'], properties: { url: text(2000), style: { type: 'string', enum: ['terse', 'concise', 'direct', 'elaborated'] }, preset: { type: 'string', enum: ['ecommerce', 'real_estate', 'food_restaurant', 'travel_hospitality', 'fashion', 'art_gallery', 'medical_healthcare', 'news_editorial', 'social_media', 'technical_documentation'] }, customPrompt: text(300) }, loose: true }),
  tool('POST', '/v1/upload/file', 'Request an upload URL', { required: ['key'], properties: { key: text(300) } }),
  tool('POST', '/v1/batches', 'Create a batch', { required: ['images'], loose: true, properties: { images: { type: 'array', minItems: 1, maxItems: 5000 } } }),
  tool('GET', '/v1/batches', 'List batches'),
  tool('GET', '/v1/batches/{id}', 'Read a batch'),
  tool('POST', '/v1/batches/{id}/retry-failed', 'Retry failed batch images'),
  tool('GET', '/v1/images', 'List images'),
  tool('GET', '/v1/images/{id}', 'Read one image'),
  tool('PATCH', '/v1/images/{id}', 'Update one image', { loose: true }),
  tool('DELETE', '/v1/images/{id}', 'Delete one image'),
  tool('POST', '/v1/images/{id}/retry', 'Retry one image'),
  tool('GET', '/v1/export', 'Export images', { query: ['format'], required: ['format'], properties: { format: text(40) } }),
], 'altgen-api');

const social = section('## SocialClaw');
const socialCalls = social.slice(social.indexOf('### Mission calls'));
providers['socialclaw-api'] = unique(bullets(socialCalls, { stopHeading: '### Off a normal mission' })
  .filter(item => !item.path.includes('/oauth/') && !item.path.startsWith('/media/') && !item.path.startsWith('/previews/'))
  .map(item => tool(item.method, item.path, item.title, { probe: item.path === '/health', loose: !['GET', 'HEAD'].includes(item.method) })), 'socialclaw-api');

const lines = [];
lines.push(`import type { ApiBinding, JsonObject } from './runtime/contracts';`);
lines.push(`/** Reviewed operations from docs/agents/direct-api-instructions.md. Paths and argument names come from that file. */`);
lines.push(`export type DocumentedRestTool = { remoteName: string; title: string; inputSchema: JsonObject; effect: 'read' | 'write' | 'unknown'; approvedForHarmlessTest: boolean; api: ApiBinding };`);
lines.push(`const TOOLS: Record<string, DocumentedRestTool[]> = ${JSON.stringify(providers, null, 2)};`);
lines.push(`export function documentedRestTools(id: string): DocumentedRestTool[] { return TOOLS[id] ?? []; }`);
writeFileSync('lib/tracegrid/documented-rest.ts', `${lines.join('\n')}\n`);
const counts = Object.fromEntries(Object.entries(providers).map(([id, tools]) => [id, tools.length]));
console.log(JSON.stringify(counts));
