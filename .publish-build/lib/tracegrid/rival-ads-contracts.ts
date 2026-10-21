import type { ApiTool } from './provider-catalog';
import type { JsonObject } from './runtime/contracts';

// Keep schemas compatible with the bounded runtime validator. Record path IDs
// are checked again by the adapter; the worker validates IDs and region letters.
const id = { type: 'string', minLength: 1, maxLength: 200 };
const region = { type: 'string', minLength: 2, maxLength: 2 };
const regions = { type: 'array', minItems: 1, maxItems: 5, items: region };
const name100 = { type: 'string', minLength: 1, maxLength: 100 };
const name60 = { type: 'string', minLength: 1, maxLength: 60 };
const limit = { type: 'integer', minimum: 1, maximum: 100 };
const cursor = { type: 'string', minLength: 1, maxLength: 500 };
const shared = { regions, defaultRegion: region, projectId: id };
function read(remoteName: string, title: string, path: string, properties: JsonObject, required: string[], pathKeys: string[] = [], harmless = false): ApiTool {
  return { remoteName, title, inputSchema: { type: 'object', properties, required, additionalProperties: false }, effect: 'read', approvedForHarmlessTest: harmless, api: { method: 'GET', path, queryKeys: Object.keys(properties).filter(key => !pathKeys.includes(key)), sendJsonBody: false, ...(pathKeys.length ? { pathKeys } : {}) } };
}
function write(remoteName: string, title: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, properties: JsonObject, required: string[], pathKeys: string[] = []): ApiTool {
  return { remoteName, title, inputSchema: { type: 'object', properties, required, additionalProperties: false }, effect: 'write', approvedForHarmlessTest: false, api: { method, path, queryKeys: [], sendJsonBody: method !== 'DELETE', ...(pathKeys.length ? { pathKeys } : {}) } };
}
export function rivalAdsTools(): ApiTool[] {
  const monitor = { monitorId: id };
  return [
    read('workspace', 'Read the Rival Ads workspace', '/api/v1/workspace', {}, [], [], true),
    read('list-monitors', 'List monitors', '/api/v1/monitors', { cursor, limit }, []),
    { remoteName: 'create-monitor', title: 'Create a monitor', effect: 'write', approvedForHarmlessTest: false, inputSchema: { type: 'object', oneOf: [
      { type: 'object', properties: { ...shared, channel: { const: 'META' }, name: name100, facebookPageUrl: { type: 'string', minLength: 1, maxLength: 2000 }, metaRegion: region }, required: ['name', 'facebookPageUrl'], additionalProperties: false },
      { type: 'object', properties: { ...shared, channel: { const: 'GOOGLE' }, name: name100, googleDomain: { type: 'string', minLength: 1, maxLength: 253 }, googleRegion: region }, required: ['channel', 'name', 'googleDomain'], additionalProperties: false },
      { type: 'object', properties: { ...shared, channel: { const: 'TIKTOK' }, name: name100, tiktokAdvertiser: { type: 'string', minLength: 1, maxLength: 200 }, tiktokAdvertiserId: { type: 'string', minLength: 1, maxLength: 200 }, tiktokRegion: region }, required: ['channel', 'name', 'tiktokAdvertiser', 'tiktokAdvertiserId'], additionalProperties: false },
      { type: 'object', properties: { ...shared, channel: { const: 'LINKEDIN' }, name: name100, linkedinAdvertiser: { type: 'string', minLength: 1, maxLength: 200 }, linkedinCountry: region }, required: ['channel', 'name', 'linkedinAdvertiser'], additionalProperties: false },
    ] }, api: { method: 'POST', path: '/api/v1/monitors', queryKeys: [], sendJsonBody: true } },
    read('get-monitor', 'Read a monitor', '/api/v1/monitors/{monitorId}', monitor, ['monitorId'], ['monitorId']),
    write('update-monitor', 'Update a monitor', 'PATCH', '/api/v1/monitors/{monitorId}', { ...monitor, ...shared, name: name100, facebookPageUrl: { type: 'string', minLength: 1, maxLength: 2000 }, googleDomain: { type: 'string', minLength: 1, maxLength: 253 }, tiktokAdvertiser: { type: 'string', minLength: 1, maxLength: 200 }, linkedinAdvertiser: { type: 'string', minLength: 1, maxLength: 200 }, isActive: { type: 'boolean' }, alertsEnabled: { type: 'boolean' }, clearHistory: { type: 'boolean' } }, ['monitorId'], ['monitorId']),
    write('delete-monitor', 'Delete a monitor', 'DELETE', '/api/v1/monitors/{monitorId}', monitor, ['monitorId'], ['monitorId']),
    read('monitor-ads', 'Read ad movement', '/api/v1/monitors/{monitorId}/ads', { ...monitor, period: { type: 'string', enum: ['day', 'week', 'month'] }, region }, ['monitorId'], ['monitorId']),
    read('monitor-analyses', 'Read stored strategy analyses', '/api/v1/monitors/{monitorId}/analyses', { ...monitor, limit }, ['monitorId'], ['monitorId']),
    { ...write('request-sync', 'Enqueue a monitor sync', 'POST', '/api/v1/monitors/{monitorId}/sync', monitor, ['monitorId'], ['monitorId']), api: { method: 'POST', path: '/api/v1/monitors/{monitorId}/sync', queryKeys: [], sendJsonBody: false, pathKeys: ['monitorId'] } },
    read('get-sync', 'Read a monitor sync job', '/api/v1/monitors/{monitorId}/sync', { ...monitor, jobId: id }, ['monitorId', 'jobId'], ['monitorId']),
    read('list-projects', 'List projects', '/api/v1/projects', {}, []),
    write('create-project', 'Create a project', 'POST', '/api/v1/projects', { name: name60, locale: { type: 'string', minLength: 1, maxLength: 35 } }, ['name']),
    read('get-project', 'Read a project', '/api/v1/projects/{projectId}', { projectId: id }, ['projectId'], ['projectId']),
    write('update-project', 'Update a project', 'PATCH', '/api/v1/projects/{projectId}', { projectId: id, name: name60, locale: { type: 'string', minLength: 1, maxLength: 35 } }, ['projectId'], ['projectId']),
    write('delete-project', 'Delete a project', 'DELETE', '/api/v1/projects/{projectId}', { projectId: id }, ['projectId'], ['projectId']),
    read('list-folders', 'List swipe-file folders', '/api/v1/library/folders', {}, []),
    write('create-folder', 'Create a swipe-file folder', 'POST', '/api/v1/library/folders', { name: name60 }, ['name']),
    write('update-folder', 'Rename a swipe-file folder', 'PATCH', '/api/v1/library/folders/{folderId}', { folderId: id, name: name60 }, ['folderId', 'name'], ['folderId']),
    write('delete-folder', 'Delete a swipe-file folder', 'DELETE', '/api/v1/library/folders/{folderId}', { folderId: id }, ['folderId'], ['folderId']),
    read('list-saved-ads', 'List saved ads', '/api/v1/library/ads', { folderId: id, cursor, limit }, []),
    write('save-ad', 'Save an ad to the swipe file', 'PUT', '/api/v1/library/ads/{adId}', { adId: id, folderId: id, note: { type: 'string', maxLength: 1000 } }, ['adId'], ['adId']),
    write('unsave-ad', 'Remove a saved ad', 'DELETE', '/api/v1/library/ads/{adId}', { adId: id }, ['adId'], ['adId']),
    read('get-report-share', 'Read a public report link', '/api/v1/monitors/{monitorId}/report-share', monitor, ['monitorId'], ['monitorId']),
    write('update-report-share', 'Update a public report link', 'PATCH', '/api/v1/monitors/{monitorId}/report-share', { ...monitor, enabled: { type: 'boolean' }, rotate: { type: 'boolean' }, locale: { type: 'string', minLength: 1, maxLength: 35 } }, ['monitorId'], ['monitorId']),
  ];
}
