import assert from 'node:assert/strict';
import { test } from 'node:test';
import { imageMimeType, mediaSourceKind, tubeonSummaryType } from '../lib/tracegrid/source-retrieval/media-kind';
import { altgenDescription, altgenSourceText, tubeonJobStatus, tubeonSourceText, tubeonSummaryFields } from '../lib/tracegrid/source-retrieval/media-summary-text';

test('media links the system summarizes through TubeOnAI: video and podcast platforms and direct audio/video files; pages stay with the scraper', () => {
  assert.equal(mediaSourceKind('https://www.youtube.com/watch?v=abc123'), 'youtube');
  assert.equal(mediaSourceKind('https://youtu.be/abc123'), 'youtube');
  assert.equal(mediaSourceKind('https://www.youtube.com/shorts/abc123'), 'youtube');
  assert.equal(mediaSourceKind('https://www.youtube.com/'), null, 'the home page is not a video');
  assert.equal(mediaSourceKind('https://www.youtube.com/@channel'), null, 'a channel page is not a video');
  assert.equal(mediaSourceKind('https://rumble.com/v4abcde-title.html'), 'rumble');
  assert.equal(mediaSourceKind('https://rumble.com/'), null);
  assert.equal(mediaSourceKind('https://podcasts.apple.com/us/podcast/show/id123?i=456'), 'podcast');
  assert.equal(mediaSourceKind('https://open.spotify.com/episode/abc'), 'podcast');
  assert.equal(mediaSourceKind('https://cdn.example.org/briefing.mp3'), 'audio');
  assert.equal(mediaSourceKind('https://cdn.example.org/clip.MP4'), 'video');
  for (const page of ['https://news.example.org/story', 'https://x.com/someone/status/1', 'https://example.org/report.pdf', 'ftp://example.org/a.mp3', 'not a url']) assert.equal(mediaSourceKind(page), null, page);
  assert.deepEqual(['youtube', 'rumble', 'podcast', 'audio', 'video'].map(kind => tubeonSummaryType(kind as never)), ['youtube', 'rumble', 'article', 'article', 'article']);
  assert.deepEqual(['a.jpg', 'B.JPEG', 'c.png', 'd.webp', 'e.gif', 'f.pdf', 'g'].map(imageMimeType), ['image/jpeg', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', null, null]);
});

test('a TubeOnAI job is read tolerantly: status, envelope, title, summary and key points', () => {
  assert.equal(tubeonJobStatus({ data: { status: 'processing' } }), 'pending');
  assert.equal(tubeonJobStatus({ status: 'Completed', summary: 'x' }), 'ready');
  assert.equal(tubeonJobStatus({ data: { status: 'failed' } }), 'error');
  assert.equal(tubeonJobStatus({ summary: 'A finished summary with no status field.' }), 'ready');
  assert.equal(tubeonJobStatus({}), 'pending');
  assert.deepEqual(tubeonSummaryFields({ data: { status: 'completed', title: 'Port briefing', summary: 'The port reopened.', key_points: ['Cranes repaired', { text: 'Backlog cleared' }], duration: 620 } }), { title: 'Port briefing', summary: 'The port reopened.', keyPoints: ['Cranes repaired', 'Backlog cleared'], duration: '620s' });
  assert.deepEqual(tubeonSummaryFields({ title: 'T', summary: 'S', keyPoints: ['k'] }), { title: 'T', summary: 'S', keyPoints: ['k'] });
  assert.equal(tubeonSummaryFields({ data: { status: 'completed' } }), null, 'no summary text, no fields');
});

test('the system labels its AI readings as readings, never as the source', () => {
  const text = tubeonSourceText({ title: 'Port briefing', summary: 'The port reopened on Monday.', keyPoints: ['Cranes repaired'], duration: '10m' }, 'https://youtu.be/abc', 'youtube');
  assert.match(text, /^SYSTEM-EMBEDDED READING — AI summary by TubeOnAI of the youtube at https:\/\/youtu\.be\/abc\./);
  assert.match(text, /not the source itself/); assert.match(text, /Title: Port briefing\nDuration: 10m\n\nThe port reopened on Monday\.\n\nKey points:\n- Cranes repaired$/);
  const image = altgenSourceText('A cargo crane lifts a container at a port under grey skies.', 'crane.jpg');
  assert.match(image, /^SYSTEM-EMBEDDED READING — AI description by AltGen of the uploaded image "crane\.jpg"\./); assert.match(image, /not the image itself/); assert.match(image, /A cargo crane lifts a container/);
  assert.equal(altgenDescription({ data: { alt_text: ' A crane. ' } }), 'A crane.');
  assert.equal(altgenDescription({ image: { alt_text: 'Nested' } }), 'Nested');
  assert.equal(altgenDescription({ description: 'Described' }), 'Described');
  assert.equal(altgenDescription({}), '');
});
