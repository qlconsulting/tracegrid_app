import assert from 'node:assert/strict';
import { test } from 'node:test';
import { imageMimeType, mediaSourceKind } from '../lib/tracegrid/source-retrieval/media-kind';
import { altgenDescription, altgenSourceText, condenseTranscript, reapJobStatus, reapSourceText, reapTranscriptUrls } from '../lib/tracegrid/source-retrieval/media-summary-text';

test('media links the system transcribes through Reap: video and podcast platforms and direct audio/video files; pages stay with the scraper', () => {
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
  assert.deepEqual(['a.jpg', 'B.JPEG', 'c.png', 'd.webp', 'e.gif', 'f.pdf', 'g'].map(imageMimeType), ['image/jpeg', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', null, null]);
});

test('a Reap project is read tolerantly: status and the plain-text transcript location', () => {
  assert.equal(reapJobStatus({ status: 'processing' }), 'pending');
  assert.equal(reapJobStatus({ data: { status: 'queued' } }), 'pending');
  assert.equal(reapJobStatus({ status: 'Completed' }), 'ready');
  assert.equal(reapJobStatus({ data: { status: 'failed' } }), 'error');
  assert.equal(reapJobStatus({ status: 'invalid' }), 'error');
  assert.equal(reapJobStatus({ status: 'expired' }), 'error');
  assert.equal(reapJobStatus({}), 'pending');
  assert.deepEqual(reapTranscriptUrls({ title: 'Port briefing', status: 'completed', urls: { transcription_txt: 'https://media.reap.video/t/abc.txt', transcription_srt: 'https://media.reap.video/t/abc.srt' } }), { title: 'Port briefing', txtUrl: 'https://media.reap.video/t/abc.txt' });
  assert.deepEqual(reapTranscriptUrls({ data: { title: 'Nested', urls: { transcription_txt: 'https://media.reap.video/t/n.txt' } } }), { title: 'Nested', txtUrl: 'https://media.reap.video/t/n.txt' });
  assert.equal(reapTranscriptUrls({ urls: {} }), null, 'no transcript url, no fields');
  assert.equal(reapTranscriptUrls({ title: 'T' }), null, 'no urls object, no fields');
});

test('a long transcript is condensed to a bounded, sentence-trimmed reading', () => {
  const sentence = 'The ferry maintenance report was published on Monday. ';
  const long = sentence.repeat(60);
  const condensed = condenseTranscript(long);
  assert.ok(condensed.length <= 1800);
  assert.ok(condensed.endsWith('.'));
  assert.equal(condenseTranscript('  Short   transcript.  '), 'Short transcript.');
});

test('the system labels its AI readings as readings, never as the source', () => {
  const text = reapSourceText({ title: 'Port briefing', transcript: 'The port reopened on Monday. Cranes were repaired.' }, 'https://youtu.be/abc', 'youtube');
  assert.match(text, /^SYSTEM-EMBEDDED READING — AI transcription by Reap of the youtube at https:\/\/youtu\.be\/abc\./);
  assert.match(text, /not the source itself/); assert.match(text, /Title: Port briefing\n\nThe port reopened on Monday\. Cranes were repaired\.$/);
  const image = altgenSourceText('A cargo crane lifts a container at a port under grey skies.', 'crane.jpg');
  assert.match(image, /^SYSTEM-EMBEDDED READING — AI description by AltGen of the uploaded image "crane\.jpg"\./); assert.match(image, /not the image itself/); assert.match(image, /A cargo crane lifts a container/);
  assert.equal(altgenDescription({ data: { alt_text: ' A crane. ' } }), 'A crane.');
  assert.equal(altgenDescription({ image: { alt_text: 'Nested' } }), 'Nested');
  assert.equal(altgenDescription({ description: 'Described' }), 'Described');
  assert.equal(altgenDescription({}), '');
});
