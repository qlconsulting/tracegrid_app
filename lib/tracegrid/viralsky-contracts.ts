import type { ApiTool } from './provider-catalog';
import type { JsonObject } from './runtime/contracts';

const topic = { type: 'string', minLength: 1, maxLength: 2000 };
const language = { type: 'string', minLength: 2, maxLength: 12 };
const source: JsonObject = { type: 'object', properties: { kind: { type: 'string', enum: ['web', 'url', 'document', 'note'] }, title: { type: 'string', minLength: 1, maxLength: 200 }, url: { type: 'string', format: 'uri', maxLength: 2000 }, content: { type: 'string', minLength: 1, maxLength: 8000 } }, required: ['kind'], additionalProperties: false };
function post(remoteName: string, title: string, path: string, properties: JsonObject, required: string[]): ApiTool {
  return { remoteName, title, inputSchema: { type: 'object', properties, required, additionalProperties: false }, effect: 'unknown', approvedForHarmlessTest: false, api: { method: 'POST', path, queryKeys: [], sendJsonBody: true } };
}
export function viralSkyTools(): ApiTool[] {
  return [
    { remoteName: 'credits', title: 'Read ViralSky credits', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, effect: 'read', approvedForHarmlessTest: true, api: { method: 'GET', path: '/api/v1/credits', queryKeys: [], sendJsonBody: false } },
    post('generate-thread', 'Generate a thread · 2 credits', '/api/v1/generate/thread', { topic, outputFormat: { type: 'string', enum: ['twitter', 'linkedin', 'facebook', 'threads'] }, writingStyle: { type: 'string', enum: ['viral', 'educational', 'storytelling', 'list', 'default'] }, emojiLevel: { type: 'integer', minimum: 0, maximum: 5 }, aiProvider: { type: 'string', enum: ['openai', 'claude', 'gemini', 'xai'] }, language, cta: { type: 'object', properties: { type: { type: 'string', enum: ['course', 'video', 'product', 'link', 'custom'] }, text: { type: 'string', minLength: 1, maxLength: 200 }, url: { type: 'string', format: 'uri', maxLength: 2000 } }, required: ['type'], additionalProperties: false }, sources: { type: 'array', maxItems: 8, items: source } }, ['topic']),
    post('generate-ideas', 'Generate 10 ideas · 1 credit', '/api/v1/generate/ideas', { niche: { type: 'string', minLength: 1, maxLength: 500 }, language }, ['niche']),
    post('generate-news', 'Generate a news post · 2 credits', '/api/v1/generate/news', { topic, outputType: { type: 'string', minLength: 1, maxLength: 40 }, isCustomTopic: { type: 'boolean' } }, ['topic']),
    post('generate-image', 'Generate an image · 5 or 10 credits', '/api/v1/generate/image', { prompt: { type: 'string', minLength: 1, maxLength: 4000 }, model: { type: 'string', enum: ['nano-banana-2', 'nano-banana-pro'] }, size: { type: 'string', enum: ['square', 'portrait', 'landscape', 'social', 'photo'] } }, ['prompt', 'model']),
  ];
}
