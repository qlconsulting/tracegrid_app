import type { ApiTool } from './provider-catalog';
import type { ApiBinding, JsonObject } from './runtime/contracts';
// Reviewed against @kumokodo/sitebeacon-mcp 0.3.3 and sitebeacon.ai/developers.
const text = (maxLength = 200): JsonObject => ({ type: 'string', minLength: 1, maxLength });
const boolean = { type: 'boolean' };
const teamId = text();
const status = { type: 'string', enum: ['New Lead', 'Contacted', 'Responded', 'Meeting Scheduled', 'Proposal Sent', 'Closed - Won', 'Closed - Lost'] };
/** The website audit runs for about three minutes, longer than a TraceGrid request allows, so it stays disabled. */
export const SITEBEACON_AUDIT_PATH = '/api/ai/website-audit';
function tool(remoteName: string, title: string, method: ApiBinding['method'], path: string, properties: JsonObject, required: string[], effect: ApiTool['effect'], pathKeys?: string[]): ApiTool {
  return { remoteName, title, inputSchema: { type: 'object', properties, required, additionalProperties: false }, effect, approvedForHarmlessTest: remoteName === 'account',
    api: { method, path, queryKeys: method === 'GET' ? Object.keys(properties).filter(key => !pathKeys?.includes(key)) : [], sendJsonBody: method !== 'GET', ...(pathKeys ? { pathKeys } : {}) } };
}
export function siteBeaconTools(): ApiTool[] {
  return [
    tool('account', 'SiteBeacon account and credit pools · free', 'GET', '/api/agent/me', {}, [], 'read'),
    tool('search-leads', 'Search leads · 2 credits, refunded on failure', 'POST', '/api/agent/search', { keyword: text(500), location: text(500), searchMode: { type: 'string', enum: ['website', 'reputation', 'gmb'] }, radiusMeters: { type: 'number', minimum: 100, maximum: 50000 }, maxRating: text(10), country: { type: 'string', minLength: 2, maxLength: 2 }, teamId }, ['keyword', 'location'], 'unknown'),
    tool('list-searches', 'List stored searches · free', 'GET', '/api/agent/searches', { limit: { type: 'integer', minimum: 1, maximum: 100 } }, [], 'read'),
    tool('get-search', 'Read stored search results · free', 'GET', '/api/agent/searches/{searchId}', { searchId: text() }, ['searchId'], 'read', ['searchId']),
    tool('get-lead', 'Read a lead without email enrichment · free', 'GET', '/api/agent/lead', { placeId: text(), searchId: text(), findEmail: { type: 'boolean', const: false } }, ['placeId', 'findEmail'], 'read'),
    tool('enrich-lead', 'Enrich a lead email · 1 credit only if found', 'GET', '/api/agent/lead', { placeId: text(), searchId: text(), findEmail: { type: 'boolean', const: true }, teamId }, ['placeId', 'findEmail'], 'unknown'),
    tool('analyze-lead', 'Analyze a lead and draft outreach · 1 credit', 'POST', '/api/agent/analyze', { placeId: text(), searchId: text(), teamId }, ['placeId'], 'unknown'),
    tool('list-crm-leads', 'List CRM leads and suppression flags · free', 'GET', '/api/agent/leads', { teamId, status, suppressed: boolean, outreachStatus: { type: 'string', enum: ['sent', 'replied', 'suppressed'] }, limit: { type: 'integer', minimum: 1, maximum: 200 } }, [], 'read'),
    tool('save-lead', 'Save a lead from a recorded search · free', 'POST', '/api/agent/leads', { placeId: text(), searchId: text(), category: text(500), city: text(500), teamId }, ['placeId'], 'write'),
    tool('get-crm-lead', 'Read CRM lead and outreach state · free', 'GET', '/api/agent/leads/{leadId}', { leadId: text() }, ['leadId'], 'read', ['leadId']),
    tool('update-lead', 'Update CRM status, notes or email · free', 'PATCH', '/api/agent/leads/{leadId}', { leadId: text(), status, notes: { type: 'string', maxLength: 5000 }, contactEmail: { type: 'string', maxLength: 320 } }, ['leadId'], 'write', ['leadId']),
    tool('find-contact', 'Find contact and draft outreach · 1–2 credits', 'POST', '/api/outreach/find-contact', { leadId: text(), category: text(500), city: text(500), teamId, force: boolean }, ['leadId'], 'unknown'),
    tool('set-lead-status', 'Record outreach status or permanent suppression · free', 'POST', '/api/outreach/status', { leadId: text(), action: { type: 'string', enum: ['sent', 'replied', 'no-thanks', 'clear'] } }, ['leadId', 'action'], 'write'),
    tool('ai-visibility', 'AI visibility · 3 credits per category, city and language', 'POST', '/api/outreach/aivis', { category: text(500), city: text(500), language: text(100), teamId }, ['category', 'city'], 'unknown'),
    { ...tool('website-audit', 'Website audit · unavailable: runs longer than a TraceGrid request allows', 'POST', SITEBEACON_AUDIT_PATH, { websiteUrl: { type: 'string', format: 'uri', maxLength: 2000 }, businessName: text(500), selectedContextId: text() }, ['websiteUrl', 'businessName', 'selectedContextId'], 'unknown'), available: false },
  ];
}
