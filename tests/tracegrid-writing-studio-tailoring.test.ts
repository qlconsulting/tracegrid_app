import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareWritingAgent, writingAgentState, tailoredWritingSystem } from '../vendor/writing-studio/lib/expert';

// Owner direction (2026-10-18): Axiom Forge tailoring is mandatory for Writing Studio. The agent is tailored per request
// from the governing instruction + the writing task; it still writes on the assigned model (Claude). Local fallback when
// the generator does not complete, so a request is never blocked.

test('writingAgentState is built from the request inputs (task kind + governing instruction)', () => {
  const state = writingAgentState({ system: 'Write for a technical audience in a formal brief.', prompt: 'Summarize the Q3 results.', task: 'writing' });
  assert.match(state.identity.role, /Writing specialist/);
  assert.match(state.identity.additionalContext, /technical audience/);
  assert.match(state.mission.primaryObjective, /Summarize the Q3 results/);
  assert.equal(writingAgentState({ system: 's', prompt: 'p', task: 'reasoning' }).identity.role, 'Analytical writing specialist');
});

test('Axiom Forge tailors the writing agent and frames the governing instruction', async () => {
  const input = { system: 'Write for a technical audience in a formal brief.', prompt: 'Summarize the Q3 results.', task: 'writing' as const };
  const good = (async () => ({ data: { system: 'SYS '.repeat(15), doctrine: 'DOC '.repeat(15), spec: 'WRITING-SPEC-SUMMARY-OK' }, model: 'axiom-m' })) as never;
  const forged = await prepareWritingAgent(input, undefined, good);
  assert.equal(forged.generator, 'axiom-forge');
  assert.equal(forged.model, 'axiom-m');
  assert.match(forged.spec, /WRITING-SPEC-SUMMARY-OK/);
  // The tailored system frames the governing instruction so the writing still honors audience/format/style.
  const framed = tailoredWritingSystem(forged, input.system);
  assert.match(framed, /GOVERNING INSTRUCTION/);
  assert.match(framed, /Write for a technical audience/);
});

test('Writing Studio tailoring falls back to a deterministic local spec when the generator fails', async () => {
  const bad = (async () => { throw new Error('generator failed'); }) as never;
  const local = await prepareWritingAgent({ system: 'Reply briefly.', prompt: 'Help me reword this.', task: 'reasoning' }, undefined, bad);
  assert.equal(local.generator, 'tracegrid-local');
  assert.match(local.system, /Analytical writing specialist/);
  assert.match(local.notice, /did not complete/);
});
