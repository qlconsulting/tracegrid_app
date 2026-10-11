import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { completeSpecificationSchema, fieldOptions, initialSpecification, specificationSteps } from '../lib/tracegrid/conductor/specification-contract';
import { specificationFromForge } from '../lib/tracegrid/axiom-forge-mission-lock';

function completedConfiguration(mission: string) {
  const state = initialSpecification(mission);
  for (const section of specificationSteps) for (const field of section.fields) {
    if ((!field.required && !['archetype', 'authorityLevel', 'riskProfile'].includes(field.key)) || field.key === 'purpose') continue;
    const options = fieldOptions(section.key, field, state);
    const value = options.map(item => typeof item === 'string' ? item : item.value).find(Boolean) ?? 'Assess the accepted mission and coordinate bounded source research.';
    (state[section.key] as Record<string, unknown>)[field.key] = field.kind === 'chips' ? [value] : value;
  }
  state.mission.deliverableSpecifics = 'Preserve original source links and distinguish uncertainty.';
  state.reasoning.depth = 'Deep (Thorough analysis)';
  state.collaboration.teamCommunicationStyle = 'Concise and direct';
  return completeSpecificationSchema.parse(state);
}

const read = (path: string) => readFileSync(path, 'utf8');
const mission = 'Assess the accepted public reporting and keep the original mission text intact.';

test('a locked mission keeps its accepted purpose when Axiom Forge selections are saved', () => {
  const state = completedConfiguration(mission);
  const forged = { ...state, mission: { ...state.mission, purpose: 'A different mission that must not replace the accepted one.' } };
  const locked = specificationFromForge(forged, mission);
  assert.equal(locked.mission.purpose, mission);
  assert.equal(locked.mission.primaryObjective, state.mission.primaryObjective);
  assert.deepEqual(locked.capabilities, state.capabilities);
});

test('the configure-yourself choice routes into Axiom Forge and the output screen can accept the specifications', () => {
  const choice = read('components/tracegrid/ConductorConfiguration.tsx');
  const output = read('vendor/axiom-forge/app/axiom/components/RightPanel.jsx');
  const studio = read('app/(analyst)/axiom-forge/studio/mission-lock.tsx');
  assert.match(choice, /Configure with Axiom Forge/);
  assert.match(choice, /\/axiom-forge\?run=/);
  assert.match(output, /Accept Agent Specifications/);
  assert.match(output, /generatePrompts\(state, 'agent'\)/);
  assert.match(studio, /accept-conductor/);
  assert.match(studio, /\/mission\?run=/);
  assert.doesNotMatch(read('lib/tracegrid/axiom-forge-mission-lock.ts'), /mission-optimize|runOrganicAxiom|generateAi/);
  assert.doesNotMatch(read('lib/tracegrid/intake/mission-optimize.ts'), /Accept Agent Specifications/);
});
