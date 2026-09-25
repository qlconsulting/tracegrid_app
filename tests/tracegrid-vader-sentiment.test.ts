import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { VADER_CITATION, scoreValidatedQuotation } from '../lib/tracegrid/vader/quotation';
import { polarityScores } from '../lib/tracegrid/vader/score';

const upstream: Array<[string, { neg: number; neu: number; pos: number; compound: number }]> = [
  ['VADER is smart, handsome, and funny.', { neg: 0, neu: 0.254, pos: 0.746, compound: 0.8316 }],
  ['VADER is smart, handsome, and funny!', { neg: 0, neu: 0.248, pos: 0.752, compound: 0.8439 }],
  ['VADER is VERY SMART, handsome, and FUNNY!!!', { neg: 0, neu: 0.233, pos: 0.767, compound: 0.9342 }],
  ['VADER is not smart, handsome, nor funny.', { neg: 0.646, neu: 0.354, pos: 0, compound: -0.7424 }],
  ["At least it isn't a horrible book.", { neg: 0, neu: 0.678, pos: 0.322, compound: 0.431 }],
  ['The book was only kind of good.', { neg: 0, neu: 0.697, pos: 0.303, compound: 0.3832 }],
  ['The plot was good, but the characters are uncompelling and the dialog is not great.', { neg: 0.327, neu: 0.579, pos: 0.094, compound: -0.7042 }],
  ['Today SUX!', { neg: 0.779, neu: 0.221, pos: 0, compound: -0.5461 }],
  ["Today only kinda sux! But I'll get by, lol", { neg: 0.127, neu: 0.556, pos: 0.317, compound: 0.5249 }],
  ['Make sure you :) or :D today!', { neg: 0, neu: 0.294, pos: 0.706, compound: 0.8633 }],
  ['Catch utf-8 emoji such as 💘 and 💋 and 😁', { neg: 0, neu: 0.583, pos: 0.417, compound: 0.875 }],
  ['Sentiment analysis has never been this good!', { neg: 0, neu: 0.621, pos: 0.379, compound: 0.5672 }],
  ['With VADER, sentiment analysis is the shit!', { neg: 0, neu: 0.583, pos: 0.417, compound: 0.6476 }],
  ['VADER is such a badass!', { neg: 0, neu: 0.598, pos: 0.402, compound: 0.4003 }],
  ['Roger Dodger is one of the least compelling variations on this theme.', { neg: 0.132, neu: 0.868, pos: 0, compound: -0.1695 }],
  ['Not such a badass after all.', { neg: 0.289, neu: 0.711, pos: 0, compound: -0.2584 }],
];

test('validated quotation scores match upstream VADER and stay four valence numbers', () => {
  for (const [quotation, expected] of upstream) {
    const scored = scoreValidatedQuotation(quotation);
    assert.equal(scored.scored, true);
    if (!scored.scored) continue;
    assert.deepEqual({ neg: scored.neg, neu: scored.neu, pos: scored.pos, compound: scored.compound }, expected);
    assert.deepEqual(polarityScores(quotation), expected);
    assert.equal('confidence' in scored, false);
    assert.equal('polarization' in scored, false);
    assert.equal('evidence' in scored, false);
  }
  assert.match(VADER_CITATION, /Hutto, C\.J\. & Gilbert, E\.E\. \(2014\)/);
  assert.match(readFileSync(new URL('../lib/tracegrid/vader/LICENSE.txt', import.meta.url), 'utf8'), /Copyright \(c\) 2016 C\.J\. Hutto/);
});

test('a blank quotation is not given a neutral score', () => {
  assert.deepEqual(scoreValidatedQuotation(''), { scored: false, reason: 'empty' });
  assert.deepEqual(scoreValidatedQuotation(' \n\t '), { scored: false, reason: 'empty' });
  const scored = scoreValidatedQuotation('hello');
  assert.equal(scored.scored, true);
  if (scored.scored) assert.deepEqual([scored.neg, scored.neu, scored.pos, scored.compound], [0, 1, 0, 0]);
});

test('mission execution does not call the scorer yet', () => {
  const paths = [
    'lib/tracegrid/conductor/interactive.ts',
    'lib/tracegrid/conductor/service.ts',
    'lib/tracegrid/agent-contracts.ts',
    'lib/tracegrid/provider-catalog.ts',
    'lib/tracegrid/governance/execution.ts',
    'lib/tracegrid/skills.ts',
  ];
  for (const path of paths) {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.equal(source.includes('scoreValidatedQuotation'), false, path);
    assert.equal(source.includes('tracegrid/vader'), false, path);
  }
});
