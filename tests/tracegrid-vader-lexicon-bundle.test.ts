import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EMOJI_LEXICON, VADER_LEXICON } from '../lib/tracegrid/vader/lexicons';

test('the bundled lexicons match the upstream VADER tables byte for byte', () => {
  const regenerate = 'Run `pnpm vader:lexicons` after changing a lexicon file.';
  assert.equal(VADER_LEXICON, readFileSync('lib/tracegrid/vader/vader_lexicon.txt', 'utf8'), regenerate);
  assert.equal(EMOJI_LEXICON, readFileSync('lib/tracegrid/vader/emoji_utf8_lexicon.txt', 'utf8'), regenerate);
});

test('sentiment scoring reads nothing from disk, so it loads on Cloudflare Workers', () => {
  assert.doesNotMatch(readFileSync('lib/tracegrid/vader/score.ts', 'utf8'), /node:fs|readFileSync/);
});
