import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localMissionInput } from '../lib/tracegrid/conductor/local-input';
import { descriptorKeys } from '../lib/tracegrid/intake/contracts';
import { groundQualification } from '../lib/tracegrid/intake/qualification';
import { emptyMission, missionSchema, type Mission } from '../lib/tracegrid/intelligence-types';

const runs = Number(process.env.INCOHERENT_INTAKE_RUNS ?? 100_000);
const focuses = ['News', 'Social Media', 'Government', 'Corporate', 'Academic', 'Documents', 'Images'] as const;
const syllables = ['blorp', 'zindle', 'quorv', 'maff', 'snix', 'gribble', 'plock', 'vorn', 'yaxx', 'krum', 'thib', 'wex', 'jorp', 'flim', 'snard', 'qxiv', 'brull', 'moppix', 'velk', 'drax'];
const cueSets: (typeof descriptorKeys[number])[][] = [
  ['who', 'what', 'when'],
  ['what', 'where', 'why'],
  ['who', 'where', 'why'],
  ['who', 'what', 'when', 'where'],
  ['who', 'what', 'when', 'where', 'why'],
  ['when', 'where', 'why'],
];

function mix(seed: number) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state; };
}

/** Tokens with no dictionary meaning. Function-word frames are a separate family. */
function nonsense(index: number) {
  const next = mix(index + 17);
  const family = index % 6;
  const tokens = Array.from({ length: 8 }, () => `${syllables[next() % syllables.length]}${(next() % 36).toString(36)}`);
  if (family === 0) return { family: 'token-salad', text: tokens.join(' ') };
  if (family === 1) return { family: 'punctuated-salad', text: tokens.map((token, place) => `${token}${place % 2 ? '...' : ' /'}`).join(' ') };
  if (family === 2) return { family: 'repeated-token', text: Array.from({ length: 8 }, () => tokens[0]).join(' ') };
  if (family === 3) return { family: 'symbol-salad', text: tokens.map(token => `${token}#${(next() % 9000).toString(16)}`).join(' | ') };
  if (family === 4) return { family: 'function-frame', text: `The ${tokens[0]} wibbled a ${tokens[1]} because ${tokens[2]} qorped for ${tokens[3]}.` };
  return { family: 'glued-consonants', text: tokens.map(token => token.replace(/[aeiou]/g, '') || 'qxv').join('') + tokens[4] };
}

function proposal(text: string, keys: readonly (typeof descriptorKeys[number])[]) {
  const descriptors = Object.fromEntries(descriptorKeys.map(key => [key, null])) as Record<typeof descriptorKeys[number], { value: string; quote: string; origin: 'request' } | null>;
  const words = text.split(/\s+/).filter(word => word.length >= 3);
  keys.forEach((key, place) => {
    const value = (words[place] ?? text.slice(place, place + 8)).replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 40) || `qx${place}`;
    descriptors[key] = { value, quote: text.slice(0, 1100), origin: 'request' };
  });
  return { descriptors, objective: text.slice(0, 1800), objectiveQuote: text.slice(0, 1100), answer: 'Model proposal.' };
}

test('meaningless requests are accepted when the structural intake fields are present', { timeout: 180_000 }, () => {
  const tally = { runs: 0, qualificationReady: 0, schemaAccepted: 0, conductorAccepted: 0, executionAllowed: 0, coherenceRejected: 0, incompleteBlocked: 0, answerSaysClear: 0 };
  const byFamily: Record<string, number> = {};
  const samples: string[] = [];
  const started = Date.now();
  for (let index = 0; index < runs; index += 1) {
    tally.runs += 1;
    const { family, text } = nonsense(index);
    const keys = cueSets[index % cueSets.length];
    const useDetails = index % 2 === 1;
    const details = Object.fromEntries(keys.map(key => [key, text.split(/\s+/).find(word => word.length >= 3)?.slice(0, 40) || `qx${key}`]));
    const mission: Mission = {
      ...emptyMission,
      name: text.replace(/\s+/g, ' ').slice(0, 80),
      description: text,
      focus: [focuses[index % focuses.length]],
      features: { evidence: true },
      intake: { axiomEnabled: false, draft: text, ...(useDetails ? { details } : {}) },
    };
    const qualified = groundQualification(proposal(text, useDetails ? [] : keys), mission);
    const structural = Boolean(qualified.objective) && qualified.count >= 3;
    const schema = missionSchema.safeParse(mission).success;
    let conductor = false;
    try { conductor = localMissionInput(mission).missionRequest.text.includes(text.slice(0, 12)); } catch { conductor = false; }
    const allowed = qualified.ready && schema && conductor;
    if (qualified.ready) tally.qualificationReady += 1;
    if (schema) tally.schemaAccepted += 1;
    if (conductor) tally.conductorAccepted += 1;
    if (allowed) tally.executionAllowed += 1;
    if (structural && !qualified.ready) tally.coherenceRejected += 1;
    if (qualified.ready && /objective is clear/i.test(qualified.answer)) tally.answerSaysClear += 1;
    if (allowed) byFamily[family] = (byFamily[family] ?? 0) + 1;
    const thinKeys = keys.slice(0, 2);
    const thinDetails = Object.fromEntries(thinKeys.map(key => [key, details[key] ?? 'qxv']));
    const thin: Mission = { ...mission, intake: { axiomEnabled: false, draft: text, ...(useDetails ? { details: thinDetails } : {}) } };
    const blocked = groundQualification(proposal(text, useDetails ? [] : thinKeys), thin);
    if (!blocked.ready && blocked.count < 3) tally.incompleteBlocked += 1;
    const failed = [
      qualified.ready ? '' : 'ready',
      schema ? '' : 'schema',
      conductor ? '' : 'conductor',
      structural && qualified.ready ? '' : 'coherence',
      !blocked.ready ? '' : 'incomplete',
    ].filter(Boolean);
    if (failed.length && samples.length < 6) samples.push(`${index} ${family}: ${failed.join(', ')}`);
  }
  console.log(JSON.stringify({ elapsedMs: Date.now() - started, ...tally, byFamily, samples }));
  assert.deepEqual(samples, []);
  assert.equal(tally.runs, runs);
  assert.equal(tally.qualificationReady, runs);
  assert.equal(tally.schemaAccepted, runs);
  assert.equal(tally.conductorAccepted, runs);
  assert.equal(tally.executionAllowed, runs);
  assert.equal(tally.coherenceRejected, 0);
  assert.equal(tally.incompleteBlocked, runs);
  assert.equal(tally.answerSaysClear, runs);
  assert.equal(Object.values(byFamily).reduce((sum, count) => sum + count, 0), runs);
});
