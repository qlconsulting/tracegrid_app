import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seedCommit } from './storage-fixtures';
import { administrator } from './runtime-fixtures';
import type { Completion } from '../lib/tracegrid/runtime/persistence-types';
import { gridLibrary } from '../lib/tracegrid/grid/library';
import { gridCommands, gridMediaKind, gridUrl, GRID_COMMANDS } from '../lib/tracegrid/grid/contracts';
import { parseGridFeed } from '../lib/tracegrid/grid/news';
import { gridAnalysisInput } from '../lib/tracegrid/grid/analysis-contract';
import { analyzeGridMedia } from '../lib/tracegrid/grid/analysis';

function fixture() {
  const state = seedCommit().state;
  state.missions[0].authorizedSubjects = [administrator.subject];
  const own = state.missions[0].id;
  state.missions.push({ ...state.missions[0], id: 'foreign', name: 'Foreign mission', authorizedSubjects: ['different-user'] });
  const completion = (missionId: string, data: unknown, extra: Partial<Completion['invocation']> = {}): Completion => {
    const at = '2026-10-01T12:00:00.000Z', identifiers = { missionId, taskId: 'task-1', agentId: 'agent-1', connectionId: state.connections[0].id, toolId: state.tools[0].id };
    return { invocation: { ...identifiers, id: `run-${missionId}`, status: 'succeeded', startedAt: at, finishedAt: at, durationMs: 10, externalRequestReference: null, error: null, ...extra }, evidence: [{ ...identifiers, id: `evidence-${missionId}`, invocationId: `run-${missionId}`, data, collectedAt: at, digest: 'fixture', validation: 'pending' }], handoff: { invocationId: `run-${missionId}`, missionId, taskId: 'task-1', stage: 'validation', outcome: 'collected', evidenceIds: [`evidence-${missionId}`], error: null } };
  };
  return { state, own, completion };
}
test('Grid groups all eleven commands and preserves unmatched sources', () => {
  assert.equal(GRID_COMMANDS.length, 11);
  assert.deepEqual(gridCommands('Taiwan satellite launch'), ['USINDOPACOM', 'USSPACECOM']);
  assert.deepEqual(gridCommands('USCYBERCOM and USEUCOM'), ['USEUCOM', 'USCYBERCOM']);
  assert.deepEqual(gridCommands('An unrelated product update'), []);
});
test('Grid URLs exclude credentials, executable protocols and internal destinations', () => {
  for (const value of ['http://news.com/a', 'javascript:alert(1)', 'https://localhost/a', 'https://127.0.0.1/a', 'https://user:password@news.com/a', 'https://news.com/a?api_key=secret', 'https://news.internal/a', 'https://news.com:8443/a', 'https://[::1]/a']) assert.equal(gridUrl(value), null, value);
  assert.equal(gridUrl('https://news.example.org/a'), 'https://news.example.org/a');
  assert.equal(gridMediaKind('https://media.example.org/clip.MP4'), 'video');
  assert.equal(gridMediaKind('recording', 'audio/wav'), 'audio');
  assert.equal(gridMediaKind('https://media.example.org/a.svg'), null);
});
test('news RSS parsing preserves source dates, filters bad links and rejects entity declarations', () => {
  const articles = parseGridFeed('<rss><channel><item><title>Public report &amp; analysis</title><link>https://news.example.org/report</link><pubDate>Wed, 30 Sep 2026 10:00:00 GMT</pubDate><source url="https://news.example.org">Original outlet</source></item><item><title>Invalid</title><link>javascript:alert(1)</link></item></channel></rss>', 'USEUCOM', '2026-10-01T12:00:00.000Z');
  assert.equal(articles.length, 1); assert.equal(articles[0].outlet, 'Original outlet'); assert.equal(articles[0].title, 'Public report & analysis'); assert.equal(articles[0].publishedAt, '2026-09-30T10:00:00.000Z'); assert.equal(articles[0].origin, 'live');
  assert.throws(() => parseGridFeed('<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss/>', 'USEUCOM'));
});
test('mission library is owner-bound even for administrators and exposes only source metadata', () => {
  const { state, own, completion } = fixture();
  const original = JSON.stringify(state);
  const result = gridLibrary(state, [completion(own, { results: [{ title: 'Taiwan report', url: 'https://news.example.org/report', imageUrl: 'https://media.example.org/image.jpg', description: 'Original source text', secret: 'private-secret', arguments: { token: 'private-token' } }] }), completion('foreign', { title: 'Foreign private report', url: 'https://news.example.org/private', imageUrl: 'https://media.example.org/private.jpg' })], administrator);
  assert.equal(result.assets.length, 1); assert.equal(result.articles.length, 1); assert.equal(result.missions.length, 1); assert.deepEqual(result.articles[0].commands, ['USINDOPACOM']); assert(!JSON.stringify(result).includes('private')); assert.equal(JSON.stringify(state), original);
});
test('mission library preserves image search URLs and ignores account tools and administrator-only results', () => {
  const { state, own, completion } = fixture();
  const image = { results: [{ title: 'Image result', url: 'https://news.example.org/article', properties: { url: 'https://media.example.org/original', width: 1280 }, thumbnail: { src: 'https://media.example.org/thumb.jpg' } }] };
  assert.equal(gridLibrary(state, [completion(own, image)], administrator).assets[0].url, 'https://media.example.org/original');
  assert.equal(gridLibrary(state, [completion(own, image, { administratorOnly: true })], administrator).assets.length, 0);
  state.tools[0].administratorOnly = true;
  assert.equal(gridLibrary(state, [completion(own, image)], administrator).assets.length, 0);
});
test('repeated evidence is deduplicated and mission context is not used as article geography', () => {
  const { state, own, completion } = fixture(); state.missions[0].name = 'Ukraine investigation';
  const row = completion(own, { title: 'Unrelated article', url: 'https://news.example.org/article', imageUrl: 'https://media.example.org/image.png' });
  const result = gridLibrary(state, [row, row], administrator);
  assert.equal(result.articles.length, 1); assert.equal(result.assets.length, 1); assert.deepEqual(result.articles[0].commands, []);
});
test('analysis requires actual supported media or a transcript and bounds the payload', () => {
  const base = { requestId: '123e4567-e89b-12d3-a456-426614174000', kind: 'audio', title: 'Recording', question: 'Summarize the transcript.', transcript: 'Actual transcript supplied by the reviewer.', frames: [] };
  assert(gridAnalysisInput.safeParse(base).success);
  assert(!gridAnalysisInput.safeParse({ ...base, transcript: '' }).success);
  assert(!gridAnalysisInput.safeParse({ ...base, question: '' }).success);
  assert(!gridAnalysisInput.safeParse({ ...base, transcript: 'x'.repeat(50001) }).success);
  assert(!gridAnalysisInput.safeParse({ ...base, kind: 'image', frames: [{ data: '<svg>malicious</svg>', at: null }] }).success);
  assert(!gridAnalysisInput.safeParse({ ...base, kind: 'image', frames: Array(7).fill({ data: '/9j/AAAA', at: null }) }).success);
});
test('Grid media analysis uses Gemini and keeps the key out of the request', async () => {
  const previous = process.env.GEMINI_API_KEY;
  const key = 'controlled-gemini-key';
  process.env.GEMINI_API_KEY = key;
  const original = globalThis.fetch;
  const calls: { url: string; headers: Headers; body: string }[] = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), headers: new Headers(init?.headers), body: String(init?.body) });
    return Response.json({ candidates: [{ content: { parts: [{ text: 'Summary\nObserved frame.' }] }, finishReason: 'STOP' }] });
  };
  try {
    const result = await analyzeGridMedia({ requestId: '123e4567-e89b-12d3-a456-426614174000', kind: 'image', title: 'Frame', question: 'What is visible?', transcript: '', frames: [{ data: '/9j/AAAA', at: null }] });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url.startsWith('https://generativelanguage.googleapis.com/'), true);
    assert.equal(calls[0].headers.get('x-goog-api-key'), key);
    assert.equal(calls[0].url.includes(key), false);
    assert.equal(calls[0].body.includes(key), false);
    assert.equal(calls[0].body.includes('/9j/AAAA'), true);
    assert.match(result.text, /Observed frame/);
    assert.equal(result.basis, 'Supplied image');
  } finally {
    globalThis.fetch = original;
    if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous;
  }
});
test('Grid media analysis sends nothing when Gemini is not configured', async () => {
  const previous = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const original = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; return Response.json({}); };
  try {
    await assert.rejects(() => analyzeGridMedia({ requestId: '123e4567-e89b-12d3-a456-426614174000', kind: 'audio', title: 'Clip', question: 'Summarize.', transcript: 'Spoken words.', frames: [] }), /Nothing was sent/);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = original;
    if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous;
  }
});
