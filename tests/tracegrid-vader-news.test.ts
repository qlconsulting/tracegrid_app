import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { scoreValidatedQuotation } from '../lib/tracegrid/vader/quotation';
import { newsQuotationSources, scoreNewsQuotation } from '../lib/tracegrid/vader/news';

test('a news quotation keeps the VADER valence of that passage', () => {
  const quotation = 'The plot was good, but the characters are uncompelling and the dialog is not great.';
  const scored = scoreNewsQuotation('foreign-media', quotation);
  const base = scoreValidatedQuotation(quotation);
  assert.equal(scored.scored, true);
  assert.equal(base.scored, true);
  if (!scored.scored || !base.scored) return;
  assert.equal(scored.medium, 'news');
  assert.equal(scored.source, 'foreign-media');
  assert.deepEqual({ neg: scored.neg, neu: scored.neu, pos: scored.pos, compound: scored.compound }, { neg: base.neg, neu: base.neu, pos: base.pos, compound: base.compound });
  assert.equal('confidence' in scored, false);
  assert.equal('polarization' in scored, false);
  assert.equal('consensus' in scored, false);
});

test('news scoring stays on the five media categories and skips a blank passage', () => {
  assert.deepEqual(newsQuotationSources, ['us-media', 'foreign-media', 'us-local', 'foreign-local', 'media-journals']);
  assert.deepEqual(scoreNewsQuotation('web', 'The report was excellent.'), { scored: false, medium: 'news', source: 'web', reason: 'outside-news' });
  assert.deepEqual(scoreNewsQuotation('x', 'The report was excellent.'), { scored: false, medium: 'news', source: 'x', reason: 'outside-news' });
  assert.deepEqual(scoreNewsQuotation('us-government', 'The report was excellent.'), { scored: false, medium: 'news', source: 'us-government', reason: 'outside-news' });
  assert.deepEqual(scoreNewsQuotation('us-local', ' \n '), { scored: false, medium: 'news', source: 'us-local', reason: 'empty' });
});

test('mission execution does not call news scoring yet', () => {
  for (const path of ['lib/tracegrid/conductor/interactive.ts', 'lib/tracegrid/conductor/service.ts', 'lib/tracegrid/agent-contracts.ts', 'lib/tracegrid/provider-catalog.ts']) {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.equal(source.includes('scoreNewsQuotation'), false, path);
  }
});
