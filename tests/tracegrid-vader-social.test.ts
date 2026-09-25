import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { unauthorizedSources } from '../lib/tracegrid/agent-contracts';
import { scoreValidatedQuotation } from '../lib/tracegrid/vader/quotation';
import { scoreSocialQuotation, socialQuotationSources } from '../lib/tracegrid/vader/social';

test('a public social quotation keeps the VADER valence of that post', () => {
  const quotation = 'Today only kinda sux! But I\'ll get by, lol';
  const scored = scoreSocialQuotation('x', quotation);
  const base = scoreValidatedQuotation(quotation);
  assert.equal(scored.scored, true);
  assert.equal(base.scored, true);
  if (!scored.scored || !base.scored) return;
  assert.equal(scored.medium, 'social');
  assert.equal(scored.source, 'x');
  assert.deepEqual({ neg: scored.neg, neu: scored.neu, pos: scored.pos, compound: scored.compound }, { neg: base.neg, neu: base.neu, pos: base.pos, compound: base.compound });
  assert.equal('confidence' in scored, false);
  assert.equal('polarization' in scored, false);
  assert.equal('volume' in scored, false);
});

test('social scoring stays on the public platforms and skips a blank post', () => {
  assert.deepEqual(socialQuotationSources, ['facebook', 'instagram', 'x', 'threads', 'bluesky', 'tiktok', 'youtube', 'linkedin', 'reddit', 'snapchat', 'pinterest', 'twitch', 'mastodon', 'weibo', 'vk', 'line']);
  for (const source of unauthorizedSources) assert.equal(socialQuotationSources.includes(source), false, source);
  assert.deepEqual(scoreSocialQuotation('whatsapp', 'this is awful'), { scored: false, medium: 'social', source: 'whatsapp', reason: 'outside-social' });
  assert.deepEqual(scoreSocialQuotation('us-media', 'this is awful'), { scored: false, medium: 'social', source: 'us-media', reason: 'outside-social' });
  assert.deepEqual(scoreSocialQuotation('reddit', '  '), { scored: false, medium: 'social', source: 'reddit', reason: 'empty' });
});

test('mission execution does not call social scoring yet', () => {
  for (const path of ['lib/tracegrid/conductor/interactive.ts', 'lib/tracegrid/conductor/service.ts', 'lib/tracegrid/agent-contracts.ts', 'lib/tracegrid/provider-catalog.ts']) {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.equal(source.includes('scoreSocialQuotation'), false, path);
  }
});
